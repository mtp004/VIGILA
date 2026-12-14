import { useEffect, useState } from "react";
import { createAlert, updateAlert, type AlertFormData, type BrandMap, type GiftCardAlert } from "../../APIs/GiftcardFirestore";
import { useBrandSearch } from "../../../hooks/useBrandSearch";
import { type FormData, DEFAULT_FORM } from "./formTypes";
import Step1Brand from "./Step1Brand";
import Step2Criteria from "./Step2Criteria";
import Step3Platforms from "./Step3Platforms";

// ─── Types ────────────────────────────────────────────────────────────────────

interface CreateAlertModalProps {
  onAddSuccess: () => void;
  onClose: () => void;
  editingAlert?: GiftCardAlert | null;
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

const StepIndicator = ({ current, total }: { current: number; total: number }) => (
  <div className="d-flex align-items-center gap-2 mb-3">
    {Array.from({ length: total }).map((_, i) => (
      <div
        key={i}
        style={{
          height: 4,
          borderRadius: 2,
          background: i <= current ? "#0d6efd" : "#dee2e6",
          flex: 1,
          transition: "background 0.2s",
        }}
      />
    ))}
  </div>
);

// ─── Main Modal ───────────────────────────────────────────────────────────────

// Changing any of these makes an optimized trigger stale
function autoTriggerInputsChanged(alert: GiftCardAlert, payload: AlertFormData): boolean {
  return (
    alert.brand !== payload.brand ||
    alert.minCardValue !== payload.minCardValue ||
    alert.maxCardValue !== payload.maxCardValue ||
    (Object.keys(payload.platforms) as (keyof AlertFormData["platforms"])[]).some(
      (p) => alert.platforms[p].active !== payload.platforms[p] || alert.urls[p] !== payload.urls[p]
    )
  );
}

const CreateGiftcardAlertModal = ({ onAddSuccess, onClose, editingAlert }: CreateAlertModalProps) => {
  const { query, setQuery, suggestions, loading, error, isFocused, setIsFocused } =
    useBrandSearch();

  // When editing, start with the saved brand in the input, already selected
  useEffect(() => {
    if (editingAlert) setQuery(editingAlert.brand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormData>(
    editingAlert
      ? {
          brand: editingAlert.brand,
          minCardValue: editingAlert.minCardValue,
          maxCardValue: editingAlert.maxCardValue,
          minDiscountPercent: editingAlert.minDiscountPercent,
          platforms: {
            gcx: editingAlert.platforms.gcx.active,
            cardcash: editingAlert.platforms.cardcash.active,
            carddepot: editingAlert.platforms.carddepot.active,
          },
          urls: editingAlert.urls,
        }
      : DEFAULT_FORM
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const STEP_TITLES = ["Brand", "Criteria", "Platforms & URLs"];

  // ── Validation ──────────────────────────────────────────────────────────────

  const isStep0Valid = form.brand.trim().length > 0;

  const isStep1Valid =
    form.minCardValue >= 0 &&
    form.maxCardValue > form.minCardValue &&
    form.minDiscountPercent > 0;

  const isStep2Valid =
    Object.values(form.platforms).some(Boolean) &&
    Object.entries(form.platforms)
      .filter(([, isEnabled]) => isEnabled)
      .every(
        ([id]) =>
          form.urls[id as keyof typeof form.urls]?.trim().length > 0 &&
          form.urls[id as keyof typeof form.urls].startsWith("http")
      );

  const canProceed = [isStep0Valid, isStep1Valid, isStep2Valid][step];

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleSelectBrand = (b: BrandMap) => {
    setForm((prev) => ({
      ...prev,
      brand: b.displayName,
      urls: {
        gcx: b.urls.gcx ?? "",
        cardcash: b.urls.cardcash ?? "",
        carddepot: b.urls.carddepot ?? "",
      },
      platforms: {
        gcx: !!b.urls.gcx,
        cardcash: !!b.urls.cardcash,
        carddepot: !!b.urls.carddepot,
      },
    }));
    setQuery(b.displayName);
    setIsFocused(false);
  };

  const handleSelectCustom = (name: string) => {
    setForm((prev) => ({
      ...prev,
      brand: name,
      urls: DEFAULT_FORM.urls,
      platforms: DEFAULT_FORM.platforms,
    }));
    setQuery(name);
    setIsFocused(false);
  };

  // Typing after a selection drops it, so the user has to pick again
  const handleQueryChange = (q: string) => {
    setQuery(q);
    setIsFocused(true); // reopen the suggestions, which a pick closed
    setForm((prev) => (prev.brand ? { ...prev, brand: "" } : prev));
  };

  const handleCriteriaChange = (field: string, value: number) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleTogglePlatform = (id: keyof FormData["platforms"]) => {
    setForm((prev) => ({
      ...prev,
      platforms: { ...prev.platforms, [id]: !prev.platforms[id] },
    }));
  };

  const handleUrlChange = (id: keyof FormData["urls"], value: string) => {
    setForm((prev) => ({
      ...prev,
      urls: { ...prev.urls, [id]: value },
    }));
  };

  const handleNext = () => {
    if (step < 2) {
      setStep((s) => s + 1);
    }
  };

  const handleBack = () => {
    setSaveError(null);
    setStep((s) => s - 1);
  };

  const handleSubmit = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload: AlertFormData = {
        brand: form.brand.trim().toLowerCase(),
        minCardValue: form.minCardValue,
        maxCardValue: form.maxCardValue,
        minDiscountPercent: form.minDiscountPercent,
        platforms: form.platforms,
        urls: form.urls,
      };
      if (editingAlert) {
        await updateAlert(editingAlert.id, payload, autoTriggerInputsChanged(editingAlert, payload));
      } else {
        await createAlert(payload);
      }
      onAddSuccess();
      onClose();
    } catch (err: any) {
      setSaveError(err.message || "Failed to save alert. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Backdrop */}
      <div className="modal-backdrop show" onClick={onClose} />

      {/* Modal */}
      <div className="modal d-block" tabIndex={-1}>
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content" style={{ borderRadius: 12, border: "1px solid #e9ecef" }}>

            {/* Header */}
            <div className="modal-header" style={{ borderBottom: "1px solid #f1f3f5", padding: "1rem 1.25rem" }}>
              <div>
                <h5 className="modal-title mb-0" style={{ fontSize: 16, fontWeight: 600 }}>
                  {editingAlert ? "Edit gift card alert" : "New gift card alert"}
                </h5>
                <small className="text-muted">
                  Step {step + 1} of 3 — {STEP_TITLES[step]}
                </small>
              </div>
              <button type="button" className="btn-close" onClick={onClose} disabled={isSaving} />
            </div>

            {/* Body */}
            <div className="modal-body" style={{ padding: "1.25rem" }}>
              <StepIndicator current={step} total={3} />

              {step === 0 && (
                <Step1Brand
                  brand={form.brand}
                  query={query}
                  setQuery={handleQueryChange}
                  suggestions={suggestions}
                  loading={loading}
                  error={error}
                  isFocused={isFocused}
                  setIsFocused={setIsFocused}
                  onSelectBrand={handleSelectBrand}
                  onSelectCustom={handleSelectCustom}
                />
              )}
              {step === 1 && (
                <Step2Criteria
                  minCardValue={form.minCardValue}
                  maxCardValue={form.maxCardValue}
                  minDiscountPercent={form.minDiscountPercent}
                  onChange={handleCriteriaChange}
                />
              )}
              {step === 2 && (
                <Step3Platforms
                  platforms={form.platforms}
                  urls={form.urls}
                  onTogglePlatform={handleTogglePlatform}
                  onUrlChange={handleUrlChange}
                />
              )}

              {saveError && (
                <div className="alert alert-danger mt-3 mb-0 py-2" role="alert">
                  <small>{saveError}</small>
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              className="modal-footer"
              style={{ borderTop: "1px solid #f1f3f5", padding: "0.875rem 1.25rem", gap: 8 }}
            >
              {step > 0 && (
                <button
                  type="button"
                  className="btn btn-light btn-sm"
                  onClick={handleBack}
                  disabled={isSaving}
                  style={{ border: "1px solid #dee2e6" }}
                >
                  Back
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm ms-auto"
                onClick={step === 2 ? handleSubmit : handleNext}
                disabled={!canProceed || isSaving}
              >
                {isSaving && <span className="spinner-border spinner-border-sm me-2" role="status" />}
                {step === 2 ? (editingAlert ? "Save changes" : "Create alert") : "Next →"}
              </button>
            </div>

          </div>
        </div>
      </div>
    </>
  );
};

export default CreateGiftcardAlertModal;