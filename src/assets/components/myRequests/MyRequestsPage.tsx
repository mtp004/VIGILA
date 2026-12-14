import { useSearchParams } from "react-router-dom";
import OrdersTab from "./OrdersTab";

// Subtabs of My Requests. Add an entry here (e.g. customer service "Requests") to add a tab.
const TABS = [
  { id: "orders", label: "Orders" },
] as const;

type TabId = (typeof TABS)[number]["id"];

// The tab is in the URL (?tab=orders) so it survives a reload and can be linked to
const MyRequestsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabId = TABS.find((t) => t.id === searchParams.get("tab"))?.id ?? TABS[0].id;

  return (
    <div className="vh-100 d-flex flex-column">
      <div className="px-3 pt-3">
        <h3 className="mb-3">My Requests</h3>
        <ul className="nav nav-tabs">
          {TABS.map((t) => (
            <li className="nav-item" key={t.id}>
              <button
                type="button"
                className={`nav-link ${tab === t.id ? "active" : "text-muted"}`}
                onClick={() => setSearchParams(t.id === TABS[0].id ? {} : { tab: t.id }, { replace: true })}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {tab === "orders" && <OrdersTab />}
    </div>
  );
};

export default MyRequestsPage;
