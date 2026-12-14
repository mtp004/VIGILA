import { useState } from "react";
import {
  declineRequest,
  fulfillRequest,
  maxCardPrice,
  type CardPlatform,
  type NewCard,
  type PurchaseRequest,
} from "../../APIs/PurchaseRequestFirestore";

const PLATFORM_LABELS: Record<CardPlatform, string> = {
  gcx: "GCX",
  cardcash: "CardCash",
  carddepot: "CardDepot",
  other: "Other",
};

interface ResolveRequestModalProps {
  request: PurchaseRequest;
  onResolved: () => void;
  onClose: () => void;
}

const labelStyle = { fontSize: 12, fontWeight: 500 };

// The admin either pastes in the cards they bought (one row per card) or declines.
// The note is only for declining: it tells the user why, in the app and in the email.
const ResolveRequestModal = ({ request, onResolved, onClose }: ResolveRequestModalProps) => {
  const maxPrice = +maxCardPrice(request.faceValue, request.discountPercent).toFixed(2);
  const [cards, setCards] = useState<NewCard[]>(
    Array.from({ length: request.quantity }, () => ({ code: "", pin: "", pricePaid: maxPrice, platform: "gcx" as CardPlatform }))
  );
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<"fulfill" | "decline" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const updateCard = (i: number, patch: Partial<NewCard>) =>
    setCards((prev) => prev.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const canFulfill = cards.every((c) => c.code.trim() && c.pricePaid > 0);

  const run = async (action: "fulfill" | "decline") => {
    setSaving(action);
    setSaveError(null);
    try {
      if (action === "fulfill") {
        await fulfillRequest(
          request,
          cards.map((c) => ({ ...c, code: c.code.trim(), pin: c.pin.trim() }))
        );
      } else {
        await declineRequest(request.id, note.trim());
      }
      onResolved();
      onClose();
    } catch (err: any) {
      setSaveError(err.message || "Failed to save. Please try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <div className="modal-backdrop show" onClick={onClose} />

      <div className="modal d-block" tabIndex={-1}>
        <div className="modal-dialog modal-dialog-centered modal-lg">
          <div className="modal-content" style={{ borderRadius: 12, border: "1px solid #e9ecef" }}>

            <div className="modal-header" style={{ borderBottom: "1px solid #f1f3f5", padding: "1rem 1.25rem" }}>
              <div>
                <h5 className="modal-title mb-0" style={{ fontSize: 16, fontWeight: 600, textTransform: "capitalize" }}>
                  Resolve {request.brand} order
                </h5>
                <small className="text-muted">
                  {request.userEmail} · {request.quantity} × ${request.faceValue} at ≥{request.discountPercent}% off
                  (up to ${maxPrice.toFixed(2)} each)
                </small>
              </div>
              <button type="button" className="btn-close" onClick={onClose} disabled={!!saving} />
            </div>

            <div className="modal-body" style={{ padding: "1.25rem" }}>
              {cards.map((card, i) => (
                <div key={i} className="row g-2 align-items-end mb-2">
                  <div className="col-auto pb-2 text-muted" style={{ fontSize: 13, width: 32 }}>#{i + 1}</div>
                  <div className="col">
                    {i === 0 && <label className="form-label" style={labelStyle}>Code / card number</label>}
                    <input className="form-control form-control-sm" autoComplete="off" value={card.code}
                      onChange={(e) => updateCard(i, { code: e.target.value })} />
                  </div>
                  <div className="col-2">
                    {i === 0 && <label className="form-label" style={labelStyle}>PIN</label>}
                    <input className="form-control form-control-sm" autoComplete="off" value={card.pin}
                      onChange={(e) => updateCard(i, { pin: e.target.value })} />
                  </div>
                  <div className="col-2">
                    {i === 0 && <label className="form-label" style={labelStyle}>Price paid</label>}
                    <input type="number" className="form-control form-control-sm" min={0} step={0.01} value={card.pricePaid}
                      onChange={(e) => updateCard(i, { pricePaid: Number(e.target.value) })} />
                  </div>
                  <div className="col-2">
                    {i === 0 && <label className="form-label" style={labelStyle}>Bought on</label>}
                    <select className="form-select form-select-sm" value={card.platform}
                      onChange={(e) => updateCard(i, { platform: e.target.value as CardPlatform })}>
                      {Object.entries(PLATFORM_LABELS).map(([id, label]) => (
                        <option key={id} value={id}>{label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}

              <label className="form-label mt-2" style={labelStyle} htmlFor="resolve-note">Reason for declining (only sent if you decline)</label>
              <textarea id="resolve-note" className="form-control form-control-sm" rows={2} value={note}
                placeholder="e.g. Couldn't find this discount, try 6% instead"
                onChange={(e) => setNote(e.target.value)} />

              {saveError && (
                <div className="alert alert-danger mt-3 mb-0 py-2" role="alert">
                  <small>{saveError}</small>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ borderTop: "1px solid #f1f3f5", padding: "0.875rem 1.25rem", gap: 8 }}>
              <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => run("decline")} disabled={!!saving}>
                {saving === "decline" && <span className="spinner-border spinner-border-sm me-2" role="status" />}
                Decline
              </button>
              <button type="button" className="btn btn-primary btn-sm ms-auto" onClick={() => run("fulfill")} disabled={!canFulfill || !!saving}>
                {saving === "fulfill" && <span className="spinner-border spinner-border-sm me-2" role="status" />}
                Fulfill and send cards
              </button>
            </div>

          </div>
        </div>
      </div>
    </>
  );
};

export default ResolveRequestModal;
