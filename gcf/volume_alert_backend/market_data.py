import pytz
import datetime
import yfinance as yf
import pandas_market_calendars as mcal

ny_tz = pytz.timezone('America/New_York')
nyse = mcal.get_calendar('NYSE')

def get_market_session_today():
    """
    Get today's date if the market is open today.

    Returns:
        Today as "YYYY-MM-DD", or None if the market is closed.
    """
    today = datetime.datetime.now(ny_tz).date()
    schedule = nyse.schedule(start_date=today, end_date=today)
    
    if schedule.empty:
        return None

    return today.strftime("%Y-%m-%d")

def get_last_market_session():
    """
    Get the last trading day before today.

    Returns:
        That day as "YYYY-MM-DD", or None if there was none in the last 15 days.
    """
    today = datetime.datetime.now(ny_tz).date()
    end_date = today - datetime.timedelta(days=1)
    start_lookback = today - datetime.timedelta(days=15)
    
    schedule = nyse.schedule(start_date=start_lookback, end_date=end_date)
    open_days = schedule.index.date
    
    if len(open_days) == 0:
        return None

    return open_days[-1].strftime("%Y-%m-%d")

def get_volume_and_price_data_for_date(symbols, target_date):
    """
    Get each symbol's volume and price data for one past trading day.

    Like get_volume_and_price_data, but finds the bar by date, since today's bar may exist.

    Args:
        symbols: Symbols to download.
        target_date: The trading day to read.

    Returns:
        {symbol: volume and price data}. Symbols with no bar that day, or fewer than
        5 earlier bars, are left out. {} if the download fails.
    """
    try:
        data = yf.download(symbols, period="15d", group_by='ticker', threads=True)
        stock_data = {}

        for symbol in symbols:
            try:
                vol_data = data[symbol]['Volume']
                close_data = data[symbol]['Close']
                bar_dates = vol_data.index.date

                idx = None
                for i, d in enumerate(bar_dates):
                    if d == target_date:
                        idx = i
                        break

                if idx is None:
                    print(f"[{symbol}] WARNING: no bar found for {target_date} in yfinance download (data gap or delay)")
                    continue

                if idx < 5:
                    print(f"[{symbol}] Skipping {target_date}: only {idx} prior bars available (need 5 for MA)")
                    continue

                volumes = [
                    int(vol_data.iloc[idx]),
                    int(vol_data.iloc[idx - 1]),
                ]

                prices = [
                    float(close_data.iloc[idx]),
                    float(close_data.iloc[idx - 1]),
                ]

                ma5_yesterday = float(vol_data.iloc[idx - 5:idx].mean())

                price_change_today = prices[0] - prices[1]
                price_change_pct_today = (price_change_today / prices[1]) * 100

                stock_data[symbol] = {
                    'volumes': volumes,
                    'ma5_yesterday': ma5_yesterday,
                    'prices': prices,
                    'price_change_today': price_change_today,
                    'price_change_pct_today': price_change_pct_today
                }
            except Exception as e:
                print(f"Failed to process {symbol}: {e}")
                continue

        return stock_data
    except Exception as e:
        print(f"Failed to download stock data: {e}")
        return {}