import { useEffect, useState } from "react";
import {
  cancelRequest,
  fetchMyCards,
  fetchMyRequests,
  OPEN_REQUEST_LIMIT,
  type PurchaseRequest,
  type PurchasedGiftcard,
} from "../../APIs/PurchaseRequestFirestore";
import Tour, { TourButton, useFirstVisitTour, type TourStep } from "../Tour";
import NewOrderModal from "./NewOrderModal";
import OrderCard from "./OrderCard";

const TOUR_STEPS: TourStep[] = [
  {
    title: "Gift card orders",
    body: "Want a gift card at a discount without hunting for it? Order it and we'll buy it for you.",
  },
  {
    target: "new-order",
    title: "Place an order",
    body: "Pick a brand, the card value, the discount you want and how many cards.",
  },
  {
    target: "order-filter",
    title: "Active and completed",
    body: "Orders waiting to be filled are under Active. Fulfilled and declined ones move to Completed.",
  },
  {
    target: "order-status",
    title: "Track it",
    body: "The badge shows where an order stands. You can cancel it while it's still open, which removes it.",
    skipIfMissing: true,
  },
  {
    target: "order-cards",
    title: "Your cards",
    body: "Each row is one card. Once we've bought them, the card number and PIN appear here. Click the eye to see the full number.",
    skipIfMissing: true,
  },
  {
    target: "help",
    title: "That's it!",
    body: "Click ? any time to see this tour again.",
  },
];

type Filter = "active" | "completed";

const EmptyState = ({ filter }: { filter: Filter }) => (
  <div className="d-flex flex-column align-items-center justify-content-center text-center" style={{ padding: "4rem 2rem", color: "#6c757d" }}>
    <div style={{ width: 56, height: 56, borderRadius: 12, background: "#f1f3f5", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "1rem" }}>
      <i className="bi bi-bag" style={{ fontSize: 24, color: "#adb5bd" }} aria-hidden="true" />
    </div>
    {filter === "active" ? (
      <>
        <h5 style={{ fontWeight: 600, color: "#343a40", marginBottom: 6 }}>No open orders</h5>
        <p style={{ fontSize: 14, maxWidth: 300 }}>Order gift cards and we'll buy them for you at the discount you want.</p>
      </>
    ) : (
      <>
        <h5 style={{ fontWeight: 600, color: "#343a40", marginBottom: 6 }}>Nothing here yet</h5>
        <p style={{ fontSize: 14, maxWidth: 300 }}>Fulfilled and declined orders show up here.</p>
      </>
    )}
  </div>
);

const OrdersTab = () => {
  const [orders, setOrders] = useState<PurchaseRequest[]>([]);
  const [cards, setCards] = useState<PurchasedGiftcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [filter, setFilter] = useState<Filter>("active");
  const [tourOpen, setTourOpen] = useFirstVisitTour("orders", !loading);

  const load = async () => {
    try {
      setError(null);
      const [o, c] = await Promise.all([fetchMyRequests(), fetchMyCards()]);
      setOrders(o);
      setCards(c);
    } catch (err: any) {
      setError(err.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCount = orders.filter((o) => o.status === "open").length;
  const limitReached = openCount >= OPEN_REQUEST_LIMIT;
  const shown = orders.filter((o) => (filter === "active") === (o.status === "open"));

  const handleCancel = async (order: PurchaseRequest) => {
    if (!window.confirm(`Cancel your ${order.brand} order? It will be removed.`)) return;
    const previous = orders;
    setOrders(previous.filter((o) => o.id !== order.id));
    try {
      await cancelRequest(order.id);
    } catch (err: any) {
      setOrders(previous);
      setError(err.message || "Failed to cancel order.");
    }
  };

  const filterButton = (id: Filter, label: string) => (
    <button
      type="button"
      className={`btn btn-sm ${filter === id ? "btn-secondary" : "btn-outline-secondary"}`}
      onClick={() => setFilter(id)}
    >
      {label}
    </button>
  );

  return (
    <div className="flex-grow-1 d-flex flex-column" style={{ minHeight: 0 }}>
      <div className="d-flex justify-content-between align-items-center px-3 pt-3">
        <div className="btn-group" role="group" aria-label="Filter orders" data-tour="order-filter">
          {filterButton("active", "Active")}
          {filterButton("completed", "Completed")}
        </div>
        <div className="d-flex align-items-center gap-2">
          <span className={limitReached ? "text-danger" : "text-muted"} style={{ fontSize: 13 }}>
            {openCount}/{OPEN_REQUEST_LIMIT} open
          </span>
          <TourButton onClick={() => setTourOpen(true)} />
          <button className="btn btn-primary btn-sm" data-tour="new-order" onClick={() => setShowModal(true)} disabled={limitReached}>
            + New order
          </button>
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
          <EmptyState filter={filter} />
        ) : (
          shown.map((order, i) => (
            <OrderCard
              key={order.id}
              order={order}
              cards={cards.filter((c) => c.requestId === order.id)}
              onCancel={handleCancel}
              tourTargets={i === 0}
            />
          ))
        )}
      </div>

      {showModal && <NewOrderModal onAddSuccess={load} onClose={() => setShowModal(false)} />}

      <Tour steps={TOUR_STEPS} open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
};

export default OrdersTab;
