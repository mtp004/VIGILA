import { auth } from '../../firebase'
import { signOut } from 'firebase/auth'
import { useState, useEffect, Suspense } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { fetchUserVolumeSymbols, removeVolumeSymbol, type VolumeAlert } from '../APIs/StockFirestore'
import { fetchUserVolumeProfileSymbols, removeVolumeProfileSymbol, type VolumeProfileAlert } from '../APIs/VolumeProfileFirestore'
import { fetchAlerts, fetchGiftcardAlertLimit, DEFAULT_GIFTCARD_ALERT_LIMIT, deleteAlert, toggleAlert, fetchGiftcardPatience, saveGiftcardPatience, PENDING_AUTO_TRIGGER, type GiftCardAlert, type GiftcardPatience } from '../APIs/GiftcardFirestore'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css';


export interface DashboardOutletContext {
  // stocks - volume
  userSymbols: VolumeAlert[];
  symbolsError: string | null;
  fetchSymbols: () => Promise<void>;
  handleRemoveSymbol: (symbolObj: VolumeAlert) => Promise<void>;

  // stocks - volume profile
  userProfileSymbols: VolumeProfileAlert[];
  profileSymbolsError: string | null;
  fetchProfileSymbols: () => Promise<void>;
  handleRemoveProfileSymbol: (symbolObj: VolumeProfileAlert) => Promise<void>;

  // giftcards
  alerts: GiftCardAlert[];
  alertsLoading: boolean;
  alertsError: string | null;
  setAlertsError: (err: string | null) => void;
  loadAlerts: () => Promise<void>;
  handleToggle: (alertId: string, newValue: boolean) => Promise<void>;
  handleDelete: (alertId: string) => Promise<void>;
  alertLimit: number;
  alertLimitReached: boolean;
  giftcardPatience: GiftcardPatience;
  handleChangePatience: (patience: GiftcardPatience) => Promise<void>;
}

const Dashboard = () => {
  const user = auth.currentUser

  // STOCKS - VOLUME
  const [userSymbols, setUserSymbols] = useState<VolumeAlert[]>([]);
  const [symbolsError, setSymbolsError] = useState<string | null>(null);

  const fetchSymbols = async () => {
    try {
      const symbols = await fetchUserVolumeSymbols();
      setUserSymbols(symbols);
    } catch (err: any) {
      setSymbolsError(err.message);
    }
  };

  const handleRemoveSymbol = async (symbolObj: VolumeAlert) => {
    setUserSymbols((prev) => prev.filter((s) => s.symbol !== symbolObj.symbol));
    try {
      await removeVolumeSymbol(symbolObj);
    } catch (err: any) {
      setUserSymbols((prev) => [...prev, symbolObj]);
      setSymbolsError(err.message);
    }
  };
  // STOCKS - VOLUME


  // STOCKS - VOLUME PROFILE
  const [userProfileSymbols, setUserProfileSymbols] = useState<VolumeProfileAlert[]>([]);
  const [profileSymbolsError, setProfileSymbolsError] = useState<string | null>(null);

  const fetchProfileSymbols = async () => {
    try {
      const symbols = await fetchUserVolumeProfileSymbols();
      setUserProfileSymbols(symbols);
    } catch (err: any) {
      setProfileSymbolsError(err.message);
    }
  };

  const handleRemoveProfileSymbol = async (symbolObj: VolumeProfileAlert) => {
    setUserProfileSymbols((prev) => prev.filter((s) => s.symbol !== symbolObj.symbol));
    try {
      await removeVolumeProfileSymbol(symbolObj);
    } catch (err: any) {
      setUserProfileSymbols((prev) => [...prev, symbolObj]);
      setProfileSymbolsError(err.message);
    }
  };
  // STOCKS - VOLUME PROFILE


  // GIFTCARDS
  const [alerts, setAlerts] = useState<GiftCardAlert[]>([]);
  const [alertLimit, setAlertLimit] = useState<number>(DEFAULT_GIFTCARD_ALERT_LIMIT);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const loadAlerts = async () => {
    try {
      setAlertsLoading(true);
      setAlertsError(null);
      const data = await fetchAlerts();
      setAlerts(data);
    } catch (err: any) {
      setAlertsError(err.message || "Failed to load alerts.");
    } finally {
      setAlertsLoading(false);
    }
  };

  const handleToggle = async (alertId: string, newValue: boolean) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, isActive: newValue } : a))
    );
    try {
      await toggleAlert(alertId, newValue);
    } catch (err: any) {
      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, isActive: !newValue } : a))
      );
      setAlertsError(err.message || "Failed to update alert.");
    }
  };

  const [giftcardPatience, setGiftcardPatience] = useState<GiftcardPatience>("manual");

  const loadPatience = async () => {
    try {
      setGiftcardPatience(await fetchGiftcardPatience());
    } catch (err: any) {
      setAlertsError(err.message || "Failed to load gift card settings.");
    }
  };

  const handleChangePatience = async (patience: GiftcardPatience) => {
    const previous = giftcardPatience;
    setGiftcardPatience(patience);
    try {
      await saveGiftcardPatience(patience, alerts.map((a) => a.id));
      if (patience !== "manual") setAlerts((prev) => prev.map((a) => ({ ...a, ...PENDING_AUTO_TRIGGER })));
    } catch (err) {
      setGiftcardPatience(previous);
      throw err;
    }
  };

  const handleDelete = async (alertId: string) => {
    const removed = alerts.find((a) => a.id === alertId);
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    try {
      await deleteAlert(alertId);
    } catch (err: any) {
      if (removed) setAlerts((prev) => [...prev, removed]);
      setAlertsError(err.message || "Failed to delete alert.");
    }
  };
  // GIFTCARDS


  useEffect(() => {
    fetchSymbols();
    fetchProfileSymbols();
    loadAlerts();
    loadPatience();
    fetchGiftcardAlertLimit().then(setAlertLimit).catch(() => {});
  }, []);

  return (
    <div className="d-flex vh-100">
      <div
        className="bg-dark text-white vh-100 p-3 d-flex flex-column flex-shrink-0"
        style={{ width: "175px" }}
      >
        {/* Brand */}
        <div className="d-flex align-items-center gap-2 mb-3 px-1">
          <img src="/vigila.svg" alt="" width={28} height={28} />
          <span className="fw-bold" style={{ fontSize: 18, letterSpacing: 0.5 }}>VIGILA</span>
        </div>

        <hr className="bg-light my-2" />

        {/* Navigation */}
        <ul className="mb-4 nav flex-column">
          <li className="nav-item">
            <NavLink to="stocks"
              className={({ isActive }) =>
                `nav-link p-1 mb-1 rounded ${isActive ? 'bg-white text-dark' : 'text-white'}`
              }>
              <i className="bi bi-bar-chart-line me-1" aria-hidden="true" />
              Stocks
            </NavLink>
          </li>
          <li className="nav-item">
            <NavLink to="giftcards"
              className={({ isActive }) =>
                `nav-link p-1 mb-1 rounded ${isActive ? 'bg-white text-dark' : 'text-white'}`
              }>
              <i className="bi bi-percent me-1" aria-hidden="true" />
              Giftcard Alert
            </NavLink>
          </li>
          <li className="nav-item">
            <NavLink to="requests"
              className={({ isActive }) =>
                `nav-link p-1 mb-1 rounded ${isActive ? 'bg-white text-dark' : 'text-white'}`
              }>
              <i className="bi bi-bag me-1" aria-hidden="true" />
              My Requests
            </NavLink>
          </li>
          <li className="nav-item">
            <NavLink to="settings"
              className={({ isActive }) =>
                `nav-link p-1 mb-1 rounded ${isActive ? 'bg-white text-dark' : 'text-white'}`
              }>
              <i className="bi bi-gear me-1" aria-hidden="true" />
              Settings
            </NavLink>
          </li>
        </ul>

        {/* Account */}
        <div>
          <hr className="bg-light my-2" />
          <div className="d-flex align-items-center gap-2 mb-2 px-1">
            <i className="bi bi-person-circle flex-shrink-0" style={{ fontSize: 24 }} aria-hidden="true" />
            <div className="text-break" style={{ fontSize: 13, minWidth: 0 }}>
              {user?.email}
            </div>
          </div>
          <button
            className="btn btn-outline-light btn-sm w-100"
            onClick={() => signOut(auth)}
          >
            <i className="bi bi-box-arrow-left me-2" aria-hidden="true" />
            Sign out
          </button>
        </div>

        {/* Version — mt-auto pushes it to the bottom */}
        <div className="mt-auto pt-3 text-center text-secondary" style={{ fontSize: 11 }}>
          v{__APP_VERSION__}
        </div>
      </div>

      <div className="flex-grow-1 overflow-auto" style={{ minWidth: 0 }}>
        {/* Pages load on first visit; the sidebar stays put meanwhile */}
        <Suspense fallback={null}>
          <Outlet context={{
            userSymbols, symbolsError, fetchSymbols, handleRemoveSymbol,
            userProfileSymbols, profileSymbolsError, fetchProfileSymbols, handleRemoveProfileSymbol,
            alerts, alertsLoading, alertsError, setAlertsError, loadAlerts, handleToggle, handleDelete, alertLimit, alertLimitReached: alerts.length >= alertLimit,
            giftcardPatience, handleChangePatience
          } satisfies DashboardOutletContext} />
        </Suspense>
      </div>
    </div>
  )
}

export default Dashboard