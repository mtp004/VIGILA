import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { type GiftCardAlert } from "../APIs/GiftcardFirestore";
import CreateGiftcardAlertModal from "./createGiftcardAlert/CreateGiftcardAlertModal";
import GiftcardAlertCard from "./GiftcardAlertCard";
import { type DashboardOutletContext } from "./Dashboard";
import NextCheckTimer from "./NextCheckTimer";
import Tour, { TourButton, useFirstVisitTour, type TourStep } from "./Tour";

const tourSteps = (alertLimit: number): TourStep[] => [
  {
    title: "Welcome to gift card alerts",
    body: "Vigila checks GCX, CardCash and CardDepot for you and emails you when a brand's gift cards hit the discount you want.",
  },
  {
    target: "new-alert",
    title: "Create an alert",
    body: "Pick a brand, the card values and discount you want, and which sites to watch.",
  },
  {
    target: "alert-count",
    title: "Your alert limit",
    body: `You can have up to ${alertLimit} alerts. Delete one to make room for another.`,
  },
  {
    target: "card-toggle",
    title: "Pause or resume",
    body: "Turn an alert off to stop emails without losing its settings. Turn it back on any time.",
    skipIfMissing: true,
  },
  {
    target: "card-actions",
    title: "Edit or delete",
    body: "Use the pencil to change an alert's criteria, or the trash can to remove it.",
    skipIfMissing: true,
  },
  {
    target: "card-criteria",
    title: "What you're waiting for",
    body: "The card value range and minimum discount this alert looks for, plus when it was last checked.",
    skipIfMissing: true,
  },
  {
    target: "card-platforms",
    title: "Sites being watched",
    body: "Each badge is a site. Green with a check means a matching deal is live there now; grey means that site is off for this alert. Click a badge to open the site.",
    skipIfMissing: true,
  },
  {
    target: "next-check",
    title: "Next check",
    body: "When Vigila next checks the sites for your alerts. Emails go out a few minutes after a check starts.",
    skipIfMissing: true,
  },
  {
    target: "help",
    title: "That's it!",
    body: "Click ? any time to see this tour again.",
  },
];


const EmptyState = ({ onAdd }: { onAdd: () => void }) => (
  <div className="d-flex flex-column align-items-center justify-content-center text-center" style={{ padding: "4rem 2rem", color: "#6c757d" }}>
    <div style={{ width: 56, height: 56, borderRadius: 12, background: "#f1f3f5", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "1rem" }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="5" width="18" height="14" rx="2" stroke="#adb5bd" strokeWidth="1.5" />
        <path d="M7 9h10M7 13h6" stroke="#adb5bd" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="19" cy="19" r="4" fill="#f8f9fa" stroke="#adb5bd" strokeWidth="1.5" />
        <path d="M19 17v4M17 19h4" stroke="#adb5bd" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
    <h5 style={{ fontWeight: 600, color: "#343a40", marginBottom: 6 }}>No gift card alerts yet</h5>
    <p style={{ fontSize: 14, maxWidth: 300, marginBottom: "1.5rem" }}>Create an alert to get notified when a gift card meets your discount criteria.</p>
    <button className="btn btn-primary btn-sm" onClick={onAdd}>+ New alert</button>
  </div>
);

const GiftcardAlertPage = () => {
  const {
    alerts,
    alertsLoading,
    alertsError,
    loadAlerts,
    handleToggle,
    handleDelete,
    alertLimit,
    alertLimitReached,
    giftcardPatience
  } = useOutletContext<DashboardOutletContext>();

  const steps = useMemo(() => tourSteps(alertLimit), [alertLimit]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingAlert, setEditingAlert] = useState<GiftCardAlert | null>(null);
  const [tourOpen, setTourOpen] = useFirstVisitTour("giftcards", !alertsLoading);

  const handleEdit = (alert: GiftCardAlert) => {
    setEditingAlert(alert);
    setShowCreateModal(true);
  };

  return (
    <div className="vh-100 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-center p-3 pb-0">
        <div className="d-flex align-items-center flex-wrap gap-2">
          <h3 className="mb-0">
            Giftcard alerts{" "}
            <span className={alertLimitReached ? "text-danger" : "text-muted"} style={{ fontSize: "0.8em", fontWeight: 500 }} data-tour="alert-count">
              ({alerts.length}/{alertLimit} created)
            </span>
          </h3>
          {alerts.length > 0 && <NextCheckTimer />}
        </div>
        <div className="d-flex align-items-center gap-2">
          <TourButton onClick={() => setTourOpen(true)} />
          <button className="btn btn-primary btn-sm" data-tour="new-alert"
            onClick={() => setShowCreateModal(true)}
            disabled={alertLimitReached}
          >+ New alert</button>
        </div>
      </div>

      {alertsError && (
        <div className="alert alert-danger mx-3 mt-2 mb-0 py-2" role="alert">
          <small>{alertsError}</small>
        </div>
      )}

      <div className="flex-grow-1 overflow-auto px-3 pb-3 pt-2">
        {alertsLoading ? (
          <div className="d-flex justify-content-center align-items-center" style={{ height: "200px" }}>
            <div className="spinner-border spinner-border-sm text-secondary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        ) : alerts.length === 0 ? (
          <EmptyState onAdd={() => setShowCreateModal(true)} />
        ) : (
          alerts.map((alert, i) => (
            <GiftcardAlertCard
              tourTargets={i === 0}
              key={alert.id}
              alert={alert}
              patience={giftcardPatience}
              onToggle={handleToggle}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>

      {showCreateModal && (
        <CreateGiftcardAlertModal
          onAddSuccess={loadAlerts}
          editingAlert={editingAlert}
          onClose={() => { setShowCreateModal(false); setEditingAlert(null); }}
        />
      )}

      <Tour steps={steps} open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
};

export default GiftcardAlertPage;