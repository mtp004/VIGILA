import { Timestamp } from "firebase/firestore";
import { type PurchaseRequest, type PurchasedGiftcard, type RequestStatus } from "../../APIs/PurchaseRequestFirestore";
import { getBrandInitials } from "../GiftcardAlertCard";
import { PLATFORM_META } from "../createGiftcardAlert/formTypes";
import OrderCardRows from "./OrderCardRows";

function formatDate(ts?: Timestamp | null): string {
  if (!ts) return "just now";
  return ts.toDate().toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export const STATUS_META: Record<RequestStatus, { label: string; background: string; color: string; border: string }> = {
  open: { label: "Open", background: "#e7f1ff", color: "#0a58ca", border: "#cfe2ff" },
  fulfilled: { label: "Fulfilled", background: "#d1fae5", color: "#065f46", border: "#a7f3d0" },
  declined: { label: "Declined", background: "#fde8e8", color: "#9b1c1c", border: "#f8b4b4" },
};

export const StatusBadge = ({ status }: { status: RequestStatus }) => {
  const meta = STATUS_META[status];
  return (
    <span
      className="badge rounded-pill"
      style={{ background: meta.background, color: meta.color, border: `1px solid ${meta.border}`, fontWeight: 600, fontSize: 12, padding: "5px 10px" }}
    >
      {meta.label}
    </span>
  );
};

interface OrderCardProps {
  order: PurchaseRequest;
  cards: PurchasedGiftcard[];
  onCancel: (order: PurchaseRequest) => void;
  tourTargets?: boolean;
}

export const platformLabel = (id?: string) => PLATFORM_META.find((p) => p.id === id)?.label ?? "—";

const Field = ({ label, value }: { label: string; value: string }) => (
  <div className="col-6 col-md-3">
    <div style={{ background: "#f8f9fa", borderRadius: 8, padding: "8px 12px" }}>
      <div style={{ fontSize: 11, color: "#6c757d", marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{value}</div>
    </div>
  </div>
);

const OrderCard = ({ order, cards, onCancel, tourTargets }: OrderCardProps) => {
  const tour = (name: string) => (tourTargets ? name : undefined);
  const declined = order.status === "declined";

  return (
    <div className="card mb-3" style={{ border: "1px solid #e9ecef", borderRadius: 12 }}>
      <div className="card-body" style={{ padding: "1rem 1.25rem" }}>
        <div className="d-flex justify-content-between align-items-start mb-3">
          <div className="d-flex align-items-center gap-2">
            <div
              className="d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 40, height: 40, borderRadius: 8, background: "#f1f3f5", fontSize: 13, fontWeight: 600, color: "#495057" }}
            >
              {getBrandInitials(order.brand)}
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15, textTransform: "capitalize" }}>{order.brand}</div>
              <div style={{ fontSize: 12, color: "#6c757d" }}>Ordered {formatDate(order.createdAt)}</div>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2" data-tour={tour("order-status")}>
            {order.resolvedAt && (
              <span style={{ fontSize: 12, color: "#6c757d" }}>{formatDate(order.resolvedAt)}</span>
            )}
            <StatusBadge status={order.status} />
            {order.status === "open" && (
              <button
                className="btn btn-sm btn-light"
                style={{ padding: "4px 8px", border: "1px solid #dee2e6", color: "#dc3545", fontSize: 12 }}
                onClick={() => onCancel(order)}
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        <div className="row g-2 mb-3">
          <Field label="Card value" value={`$${order.faceValue}`} />
          <Field label="Quantity" value={String(order.quantity)} />
          <Field label="Min discount" value={`${order.discountPercent}% off`} />
          <Field label="Platform" value={platformLabel(order.platform)} />
        </div>

        {order.adminNote && (
          <div
            className="mb-3"
            style={{
              fontSize: 12,
              borderRadius: 8,
              padding: "6px 12px",
              color: declined ? "#9b1c1c" : "#495057",
              background: declined ? "#fdf2f2" : "#f8f9fa",
            }}
          >
            {order.adminNote}
          </div>
        )}

        {!declined && (
          <div data-tour={tour("order-cards")}>
            <OrderCardRows faceValue={order.faceValue} quantity={order.quantity} cards={cards} />
          </div>
        )}
      </div>
    </div>
  );
};

export default OrderCard;
