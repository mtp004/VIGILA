import { Timestamp } from "firebase/firestore";
import { PATIENCE_OPTIONS, type GiftCardAlert, type GiftcardPatience } from "../APIs/GiftcardFirestore";

export function getBrandInitials(brand: string): string {
  return brand
    .split(/[\s\-]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function formatTimestamp(ts: Timestamp | null): string {
  if (!ts) return "—";
  const date = ts.toDate();
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatCreatedAt(ts: Timestamp): string {
  return ts.toDate().toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const PLATFORM_LABELS: Record<string, string> = {
  gcx: "GCX",
  cardcash: "CardCash",
  carddepot: "CardDepot",
  cardcenter: "CardCenter",
};

interface PlatformBadgeProps {
  platformId: string;
  enabled: boolean;
  satisfied: boolean;
  highestDiscount?: number;
  url: string
}

const PlatformBadge = ({ platformId, enabled, satisfied, highestDiscount, url}: PlatformBadgeProps) => {
  const label = PLATFORM_LABELS[platformId] ?? platformId;
  const discountLabel = highestDiscount != null ? ` · ${highestDiscount.toFixed(1)}% off` : "";

  const labelNode = (
    <>
      <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit"}}>
        {label}
      </a>
      {discountLabel}
    </>
  );

  if (!enabled) {
    return (
      <span
        className="badge rounded-pill"
        style={{
          background: "#f1f3f5",
          color: "#adb5bd",
          fontWeight: 500,
          fontSize: "12px",
          padding: "5px 10px",
          border: "1px solid #e9ecef",
        }}
      >
        {labelNode}
      </span>
    );
  }

  if (satisfied) {
    return (
      <span
        className="badge rounded-pill d-flex align-items-center gap-1"
        style={{
          background: "#d1fae5",
          color: "#065f46",
          fontWeight: 600,
          fontSize: "12px",
          padding: "5px 10px",
          border: "1px solid #a7f3d0",
        }}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M2 5l2 2 4-4" stroke="#065f46" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {labelNode}
      </span>
    );
  }

  return (
    <span
      className="badge rounded-pill"
      style={{
        background: "#fff",
        color: "#495057",
        fontWeight: 500,
        fontSize: "12px",
        padding: "5px 10px",
        border: "1px solid #dee2e6",
      }}
    >
      {labelNode}
    </span>
  );
};

function autoTriggerStatus(alert: GiftCardAlert, patience: GiftcardPatience): string {
  const manual = `using your ${alert.minDiscountPercent}% trigger`;
  switch (alert.autoStatus) {
    case "active": {
      const n = alert.episodes ?? 0;
      return `Optimized to ${alert.computedTrigger}%: reached ${n} time${n === 1 ? "" : "s"} in the last ${alert.historyDays} days`;
    }
    case "collecting": {
      const needed = PATIENCE_OPTIONS.find((o) => o.value === patience)?.historyDays;
      return `Collecting history (${alert.historyDays ?? 0} of ${needed} days), ${manual} for now`;
    }
    case "insufficient_data":
      return `Not enough deals in this range to auto-set, ${manual}`;
    case "unmapped":
      return `This brand isn't supported by Alert Optimization yet, ${manual}`;
    default:
      return `Optimizing at the next check, ${manual} for now`;
  }
}

interface AlertCardProps {
  alert: GiftCardAlert;
  patience: GiftcardPatience;
  onToggle: (alertId: string, newValue: boolean) => void;
  onEdit: (alert: GiftCardAlert) => void;
  onDelete: (alertId: string) => void;
  tourTargets?: boolean; // mark this card's controls for the page tour
}

const GiftcardAlertCard = ({ alert, patience, onToggle, onEdit, onDelete, tourTargets }: AlertCardProps) => {
  const tour = (name: string) => (tourTargets ? name : undefined);
  const initials = getBrandInitials(alert.brand);
  const satisfiedSet = new Set(alert.satisfied_by);
  const satisfiedCount = alert.satisfied_by.length;
  const isAuto = patience !== "manual";
  const autoActive = isAuto && alert.autoStatus === "active";
  const enabledPlatforms = Object.entries(alert.platforms).sort(([a], [b]) => a.localeCompare(b)).filter(([, v]) => v.active)

  return (
    <div
      className="card mb-3"
      style={{
        border: "1px solid #e9ecef",
        borderRadius: "12px",
        boxShadow: "none",
        opacity: alert.isActive ? 1 : 0.65,
        transition: "opacity 0.2s",
      }}
    >
      <div className="card-body" style={{ padding: "1rem 1.25rem" }}>
        <div className="d-flex justify-content-between align-items-start mb-3">
          <div className="d-flex align-items-center gap-2">
            <div
              className="d-flex align-items-center justify-content-center flex-shrink-0"
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                background: "#f1f3f5",
                fontSize: 13,
                fontWeight: 600,
                color: "#495057",
                letterSpacing: "0.02em",
              }}
            >
              {initials}
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15, textTransform: "capitalize" }}>
                {alert.brand}
              </div>
              <div style={{ fontSize: 12, color: "#6c757d" }}>
                Created {formatCreatedAt(alert.createdAt)}
              </div>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2" data-tour={tour("card-actions")}>
            <div className="form-check form-switch mb-0" data-tour={tour("card-toggle")}>
              <input
                className="form-check-input"
                type="checkbox"
                role="switch"
                id={`toggle-${alert.id}`}
                checked={alert.isActive}
                onChange={() => onToggle(alert.id, !alert.isActive)}
                style={{ cursor: "pointer" }}
              />
            </div>
            <button
              className="btn btn-sm btn-light"
              style={{ padding: "4px 8px", border: "1px solid #dee2e6" }}
              onClick={() => onEdit(alert)}
              title="Edit alert"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path
                  d="M9.5 1.5l3 3L4 13H1v-3L9.5 1.5z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              className="btn btn-sm btn-light"
              style={{ padding: "4px 8px", border: "1px solid #dee2e6", color: "#dc3545" }}
              onClick={() => onDelete(alert.id)}
              title="Delete alert"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path
                  d="M2 3.5h10M5 3.5V2.5h4v1M5.5 6v4M8.5 6v4M3 3.5l.75 8h6.5l.75-8"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>

        <div className="row g-2 mb-3" data-tour={tour("card-criteria")}>
          <div className="col-4">
            <div style={{ background: "#f8f9fa", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "#6c757d", marginBottom: 2 }}>Card value</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>
                ${alert.minCardValue} – ${alert.maxCardValue}
              </div>
            </div>
          </div>
          <div className="col-4">
            <div style={{ background: "#f8f9fa", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "#6c757d", marginBottom: 2 }}>
                {autoActive ? "Optimized discount" : "Min discount"}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>
                {autoActive ? alert.computedTrigger : alert.minDiscountPercent}% off
              </div>
            </div>
          </div>
          <div className="col-4">
            <div style={{ background: "#f8f9fa", borderRadius: 8, padding: "8px 12px" }}>
              <div style={{ fontSize: 11, color: "#6c757d", marginBottom: 2 }}>Last checked</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{formatTimestamp(alert.lastCheckedAt)}</div>
            </div>
          </div>
        </div>

        {isAuto && (
          <div
            className="mb-3"
            style={{
              fontSize: 12,
              color: autoActive ? "#065f46" : "#6c757d",
              background: autoActive ? "#ecfdf5" : "#f8f9fa",
              borderRadius: 8,
              padding: "6px 12px",
            }}
          >
            {autoTriggerStatus(alert, patience)}
          </div>
        )}

        <hr style={{ margin: "0 0 12px", borderColor: "#f1f3f5" }} />

        <div className="d-flex align-items-center flex-wrap gap-2" data-tour={tour("card-platforms")}>
          {Object.entries(alert.platforms).sort(([a], [b]) => a.localeCompare(b)).map(([platformId, val]) => (
            <PlatformBadge
              key={platformId}
              platformId={platformId}
              enabled={val.active}
              satisfied={satisfiedSet.has(platformId)}
              highestDiscount={val.highest_discount}
              url={alert.urls[platformId as keyof typeof alert.urls] ?? ""}
            />
          ))}

          <span className="ms-auto d-flex align-items-center gap-1" style={{ fontSize: 12, color: "#6c757d" }}>
            {!alert.isActive ? (
              <>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#adb5bd", display: "inline-block" }} />
                Paused
              </>
            ) : satisfiedCount > 0 ? (
              <>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10b981", display: "inline-block" }} />
                Match found on{" "}
                {satisfiedCount === enabledPlatforms.length
                  ? "all platforms"
                  : `${satisfiedCount} platform${satisfiedCount > 1 ? "s" : ""}`}
              </>
            ) : (
              <>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#dee2e6", display: "inline-block" }} />
                No match yet
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
};

export default GiftcardAlertCard;