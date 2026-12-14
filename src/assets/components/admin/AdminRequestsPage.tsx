import { useEffect, useState } from "react";
import { Timestamp } from "firebase/firestore";
import { fetchAllRequests, type PurchaseRequest, type RequestStatus } from "../../APIs/PurchaseRequestFirestore";
import { StatusBadge } from "../myRequests/OrderCard";
import { platformLabel } from "../myRequests/OrderCard";
import ResolveRequestModal from "./ResolveRequestModal";

type Filter = RequestStatus | "all";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "fulfilled", label: "Fulfilled" },
  { id: "declined", label: "Declined" },
  { id: "all", label: "All" },
];

function age(ts?: Timestamp | null): string {
  if (!ts) return "—";
  const hours = (Date.now() - ts.toMillis()) / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m ago`;
  if (hours < 48) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

const AdminRequestsPage = () => {
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const [resolving, setResolving] = useState<PurchaseRequest | null>(null);

  const load = async () => {
    try {
      setError(null);
      setRequests(await fetchAllRequests());
    } catch (err: any) {
      setError(err.message || "Failed to load requests.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const count = (f: Filter) => (f === "all" ? requests.length : requests.filter((r) => r.status === f).length);
  const shown = filter === "all" ? requests : requests.filter((r) => r.status === filter);

  const openCount = count("open");

  return (
    <div className="vh-100 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-center p-3 pb-0">
        <h3 className="mb-0">
          Orders{" "}
          <span className="text-muted" style={{ fontSize: "0.8em", fontWeight: 500 }}>
            ({openCount} open)
          </span>
        </h3>
        <button className="btn btn-light btn-sm" style={{ border: "1px solid #dee2e6" }} onClick={load}>
          <i className="bi bi-arrow-clockwise me-1" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="px-3 pt-3">
        <div className="btn-group" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`btn btn-sm ${filter === f.id ? "btn-secondary" : "btn-outline-secondary"}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label} <span className="opacity-75">({count(f.id)})</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="alert alert-danger mx-3 mt-2 mb-0 py-2" role="alert">
          <small>{error}</small>
        </div>
      )}

      <div className="flex-grow-1 overflow-auto px-3 pb-3 pt-2">
        {loading ? (
          <div className="d-flex justify-content-center align-items-center" style={{ height: "200px" }}>
            <div className="spinner-border spinner-border-sm text-secondary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        ) : shown.length === 0 ? (
          <div className="d-flex flex-column align-items-center justify-content-center text-center" style={{ padding: "4rem 2rem", color: "#6c757d" }}>
            <div style={{ width: 56, height: 56, borderRadius: 12, background: "#f1f3f5", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "1rem" }}>
              <i className="bi bi-bag" style={{ fontSize: 24, color: "#adb5bd" }} aria-hidden="true" />
            </div>
            <h5 style={{ fontWeight: 600, color: "#343a40", marginBottom: 6 }}>
              No {filter === "all" ? "" : `${filter} `}orders
            </h5>
          </div>
        ) : (
          <div className="card" style={{ border: "1px solid #e9ecef", borderRadius: 12, overflow: "hidden" }}>
            <div className="table-responsive">
            <table className="table table-hover align-middle mb-0" style={{ fontSize: 14 }}>
              <thead>
                <tr style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  <th className="ps-3">User</th>
                  <th>Brand</th>
                  <th>Order</th>
                  <th>Platform</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td className="ps-3" style={{ maxWidth: 180 }}>
                      <div className="text-truncate" title={r.userEmail}>{r.userEmail}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{age(r.createdAt)}</div>
                    </td>
                    <td style={{ textTransform: "capitalize", fontWeight: 600 }}>{r.brand}</td>
                    <td>{r.quantity} × ${r.faceValue} <span className="text-muted">at ≥{r.discountPercent}%</span></td>
                    <td>{platformLabel(r.platform)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="text-end pe-3">
                      {r.status === "open" && (
                        <button className="btn btn-primary btn-sm" onClick={() => setResolving(r)}>Resolve</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>

      {resolving && (
        <ResolveRequestModal request={resolving} onResolved={load} onClose={() => setResolving(null)} />
      )}
    </div>
  );
};

export default AdminRequestsPage;
