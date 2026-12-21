import functions_framework
from firebase_admin import auth, initialize_app
from flask import jsonify
import numpy as np
from scipy.stats import norm
from scipy.optimize import brentq
import yfinance as yf
from datetime import datetime, timedelta, timezone
from margin_rate import get_annualized_margin_rate

initialize_app()


def get_vol_and_drift(ticker: str, lookback_days: int = 252):
    """
    Measure a ticker's yearly volatility and drift from its daily prices.

    Args:
        ticker: The symbol to look up.
        lookback_days: Trading days of history to use.

    Returns:
        (volatility of log returns, arithmetic drift, last price), both rates annualized.

    Raises:
        ValueError: If there are fewer than 30 days of prices.
    """
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=int(lookback_days * 1.6))  # buffer for weekends/holidays

    df = yf.download(ticker, start=start, end=end, interval="1d",
                      progress=False, auto_adjust=True)
    if df.empty or len(df) < 30:
        raise ValueError(f"Not enough price history for ticker '{ticker}'")

    close = df["Close"].dropna().squeeze()
    log_returns = np.log(close / close.shift(1)).dropna()

    sigma_annual = float(log_returns.std() * np.sqrt(252))
    simple_returns = close.pct_change().dropna()
    mu_arith_annual = float(simple_returns.mean() * 252)
    last_price = float(close.iloc[-1])

    return sigma_annual, mu_arith_annual, last_price



def breach_prob_gbm(S0, B, T, mu_log, sigma):
    """
    Chance that a GBM price ever touches a lower barrier, via the reflection principle.

    Args:
        S0: Starting price.
        B: Barrier price.
        T: Time in years.
        mu_log: Drift of log price.
        sigma: Volatility.

    Returns:
        The probability, 1.0 if the price already starts at or below the barrier.
    """
    if B >= S0:
        return 1.0  # already at/past barrier
    d1 = (np.log(B / S0) - mu_log * T) / (sigma * np.sqrt(T))
    d2 = (np.log(B / S0) + mu_log * T) / (sigma * np.sqrt(T))
    term1 = norm.cdf(d1)
    term2 = (B / S0) ** (2 * mu_log / sigma ** 2) * norm.cdf(d2)
    return term1 + term2


# Borrow once, never rebalance: the underlying keeps its own GBM, and leverage only moves
# the price level where the equity drawdown barrier is hit (unlike a leveraged ETF).

def _breach_position_value(cash, drawdown_dollars, leverage):
    """
    Find the position value at which the drawdown limit is hit.

    Args:
        cash: The investor's own money.
        drawdown_dollars: The most they're willing to lose.
        leverage: Position size as a multiple of cash.

    Returns:
        (initial position value, breach position value). The breach value is <= 0 at
        low leverage, where the limit can't be reached; the leverage search avoids that.
    """
    target_equity = cash - drawdown_dollars
    initial_position_value = cash * leverage
    fixed_debt = initial_position_value - cash
    breach_position_value = target_equity + fixed_debt
    return initial_position_value, breach_position_value


def _min_leverage_for_breach_possible(cash, drawdown_dollars):
    """
    Find the lowest leverage at which the drawdown limit can be reached.

    Args:
        cash: The investor's own money.
        drawdown_dollars: The most they're willing to lose.

    Returns:
        That leverage plus a small epsilon, so log() stays valid.
    """
    return drawdown_dollars / cash + 1e-6


def solve_max_leverage(cash, drawdown_dollars, alpha, sigma, mu_arith, T=1.0):
    """
    Find the highest leverage whose chance of hitting the drawdown limit is alpha.

    Args:
        cash: The investor's own money.
        drawdown_dollars: The most they're willing to lose.
        alpha: Accepted chance of hitting the limit, e.g. 0.05.
        sigma: Annual volatility.
        mu_arith: Annual arithmetic drift.
        T: Time in years.

    Returns:
        (leverage, breach probability). Leverage is 0 if none is safe enough, and 50 at most.

    Raises:
        ValueError: If the drawdown is not less than cash.
    """
    target_equity = cash - drawdown_dollars
    if target_equity <= 0:
        raise ValueError("Drawdown tolerance must be less than cash amount")

    # Leverage only moves the barrier; the asset's drift and vol stay unleveraged
    asset_mu_log = mu_arith - 0.5 * sigma ** 2

    def f(leverage):
        initial_position_value, breach_position_value = _breach_position_value(
            cash, drawdown_dollars, leverage
        )
        return breach_prob_gbm(
            initial_position_value, breach_position_value, T, asset_mu_log, sigma
        ) - alpha

    lo = max(1e-4, _min_leverage_for_breach_possible(cash, drawdown_dollars))
    hi = 50.0

    if f(lo) > 0:
        # even near-zero leverage already exceeds alpha -> no leverage is safe enough
        return 0.0, f(lo) + alpha

    if f(hi) < 0:
        # even 50x doesn't reach alpha -> cap at hi
        return hi, f(hi) + alpha

    max_leverage = brentq(f, lo, hi, xtol=1e-4)
    achieved_breach_prob = f(max_leverage) + alpha
    return max_leverage, achieved_breach_prob

def expected_profit(cash, mu_arith, leverage, T, margin_rate):
    fixed_debt = cash * (leverage - 1)
    interest_cost = fixed_debt * margin_rate * T
    return cash * leverage * (np.exp(mu_arith * T) - 1) - interest_cost


def risk_reward_objective(leverage, cash, drawdown_dollars, sigma, mu_arith, T, margin_rate):
    """
    Score a leverage: expected profit minus drawdown * leverage^2 * P(breach).

    Args:
        leverage: Position size as a multiple of cash.
        cash: The investor's own money.
        drawdown_dollars: The most they're willing to lose.
        sigma: Annual volatility.
        mu_arith: Annual arithmetic drift.
        T: Time in years.
        margin_rate: Yearly interest on the borrowed amount.

    Returns:
        The score. Higher is better.
    """
    asset_mu_log = mu_arith - 0.5 * sigma ** 2
    initial_position_value, breach_position_value = _breach_position_value(
        cash, drawdown_dollars, leverage
    )
    p_breach = breach_prob_gbm(
        initial_position_value, breach_position_value, T, asset_mu_log, sigma
    )
    profit = expected_profit(cash, mu_arith, leverage, T, margin_rate)

    # Grows with leverage^2, so it eventually outweighs the profit
    penalty = drawdown_dollars * (leverage ** 2) * p_breach
    return profit - penalty


def solve_optimal_leverage(cash, drawdown_dollars, sigma, mu_arith, margin_rate, T=1.0):
    """
    Find the leverage with the best risk_reward_objective score.

    Args:
        cash: The investor's own money.
        drawdown_dollars: The most they're willing to lose.
        sigma: Annual volatility.
        mu_arith: Annual arithmetic drift.
        margin_rate: Yearly interest on the borrowed amount.
        T: Time in years.

    Returns:
        (leverage, score, breach probability at that leverage).
    """
    from scipy.optimize import minimize_scalar

    def neg_objective(leverage):
        return -risk_reward_objective(leverage, cash, drawdown_dollars, sigma, mu_arith, T, margin_rate)

    lo = max(1e-4, _min_leverage_for_breach_possible(cash, drawdown_dollars))
    result = minimize_scalar(neg_objective, bounds=(lo, 50.0), method="bounded")
    optimal_leverage = float(result.x)
    optimal_value = float(-result.fun)

    asset_mu_log = mu_arith - 0.5 * sigma ** 2
    initial_position_value, breach_position_value = _breach_position_value(
        cash, drawdown_dollars, optimal_leverage
    )
    p_breach_at_optimum = breach_prob_gbm(
        initial_position_value, breach_position_value, T, asset_mu_log, sigma
    )

    return optimal_leverage, optimal_value, float(p_breach_at_optimum)



ALLOWED_ORIGIN = "https://vigilasolutions.web.app"


@functions_framework.http
def position_sizing(request):
    # CORS preflight
    if request.method == "OPTIONS":
        headers = {
            "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
            "Access-Control-Allow-Methods": "POST",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "Access-Control-Max-Age": "3600",
        }
        return ("", 204, headers)

    cors_headers = {"Access-Control-Allow-Origin": ALLOWED_ORIGIN}

    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return jsonify({"error": "Missing or malformed Authorization header"}), 401, cors_headers

    id_token = auth_header.split("Bearer ")[1]
    try:
        decoded_token = auth.verify_id_token(id_token)
        uid = decoded_token["uid"]
    except Exception as e:
        print(f"TOKEN VERIFICATION FAILED: {type(e).__name__}: {e}")
        return jsonify({"error": "Invalid or expired token"}), 401, cors_headers

    data = request.get_json(silent=True) or {}
    cash = data.get("cash")
    drawdown_dollars = data.get("drawdownTolerance")
    confidence_pct = data.get("confidenceLevel")  # e.g. 1-5, meaning 1%-5%
    ticker = data.get("indexTicker", "SPY")
    holding_period_years = float(data.get("holdingPeriodYears", 1.0))
    drift_lookback_years = float(data.get("driftLookbackYears", 1.0))

    if cash is None or drawdown_dollars is None or confidence_pct is None:
        return jsonify({"error": "Missing required fields: cash, drawdownTolerance, confidenceLevel"}), 400, cors_headers

    try:
        cash = float(cash)
        drawdown_dollars = float(drawdown_dollars)
        alpha = float(confidence_pct) / 100.0
    except (TypeError, ValueError):
        return jsonify({"error": "cash, drawdownTolerance, confidenceLevel must be numeric"}), 400, cors_headers

    if cash <= 0 or drawdown_dollars <= 0 or drawdown_dollars >= cash:
        return jsonify({"error": "Invalid cash/drawdown values"}), 400, cors_headers
    if not (0 < alpha < 1):
        return jsonify({"error": "confidenceLevel must be between 0 and 100 (as a percent)"}), 400, cors_headers

    try:
        lookback_days = int(round(drift_lookback_years * 252))
        sigma, mu_arith, current_price = get_vol_and_drift(ticker, lookback_days=lookback_days)
    except Exception as e:
        return jsonify({"error": f"Could not fetch data for ticker '{ticker}': {str(e)}"}), 400, cors_headers

    try:
        max_leverage, achieved_prob = solve_max_leverage(
            cash, drawdown_dollars, alpha, sigma, mu_arith, T=holding_period_years
        )
    except ValueError as e:
        return jsonify({"error": str(e)}), 400, cors_headers

    position_size = max_leverage * cash
    margin_rate = get_annualized_margin_rate() + 0.01

    # Second recommendation: the best risk-reward leverage
    optimal_leverage, optimal_expected_value, optimal_breach_prob = solve_optimal_leverage(
        cash, drawdown_dollars, sigma, mu_arith, margin_rate, T=holding_period_years
    )
    optimal_position_size = optimal_leverage * cash

    response = {
        "ticker": ticker,
        "cash": cash,
        "drawdownToleranceDollars": drawdown_dollars,
        "confidenceLevelPct": confidence_pct,
        "holdingPeriodYears": holding_period_years,
        "driftLookbackYears": drift_lookback_years,
        "estimatedAnnualVolatility": round(sigma, 4),
        "estimatedAnnualDrift": round(mu_arith, 4),
        "currentPrice": round(current_price, 2),
        "maxLeverage": round(max_leverage, 3),
        "recommendedPositionSize": round(position_size, 2),
        "achievedBreachProbability": round(achieved_prob, 4),
        "riskRewardOptimal": {
            "leverage": round(optimal_leverage, 3),
            "positionSize": round(optimal_position_size, 2),
            "breachProbability": round(optimal_breach_prob, 4),
            "expectedValue": round(optimal_expected_value, 2),
            "marginRatePct": round(margin_rate * 100, 3),
        },
    }
    return jsonify(response), 200, cors_headers