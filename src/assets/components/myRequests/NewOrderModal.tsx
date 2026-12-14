import { useState } from "react";
import { type BrandMap } from "../../APIs/GiftcardFirestore";
import { createRequest, maxCardPrice, MAX_REQUEST_QUANTITY } from "../../APIs/PurchaseRequestFirestore";
import { useBrandSearch } from "../../../hooks/useBrandSearch";
import Step1Brand from "../createGiftcardAlert/Step1Brand";

interface NewOrderModalProps {
  onAddSuccess: () => void;
  onClose: () => void;
}

const labelStyle = { fontSize: 13, fontWeight: 500 };

const NewOrderModal = ({ onAddSuccess, onClose }: NewOrderModalProps) => {
  const { query, setQuery, suggestions, loading, error, isFocused, setIsFocused } = useBrandSearch();

  const [brand, setBrand] = useState<BrandMap | null>(null);
  const [faceValue, setFaceValue] = useState(100);
  const [discountPercent, setDiscountPercent] = useState(8.5);
  const [quantity, setQuantity] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isValid =
    brand !== null &&
    faceValue > 0 &&
    discountPercent >= 0 && discountPercent < 100 &&
    Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_REQUEST_QUANTITY;

  const handleSelectBrand = (b: BrandMap) => {
    setBrand(b);
    setQuery(b.displayName);
    setIsFocused(false);
  };

  // Typing after a selection drops it, so the user has to pick again
  const handleQueryChange = (q: string) => {
    setQuery(q);
    setIsFocused(true);
    setBrand(null);
  };

  const handleSubmit = async () => {
    if (!brand) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await createRequest({ brand: brand.displayName, brandId: brand.id, faceValue, discountPercent, quantity });
      onAddSuccess();
      onClose();
    } catch (err: any) {
      setSaveError(err.message || "Failed to place order. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const unitPrice = maxCardPrice(faceValue, discountPercent);

  return (
    <>
      <div className="modal-backdrop show" onClick={onClose} />

      <div className="modal d-block" tabIndex={-1}>
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content" style={{ borderRadius: 12, border: "1px solid #e9ecef" }}>

            <div className="modal-header" style={{ borderBottom: "1px solid #f1f3f5", padding: "1rem 1.25rem" }}>
              <div>
                <h5 className="modal-title mb-0" style={{ fontSize: 16, fontWeight: 600 }}>New gift card order</h5>
                <small className="text-muted">We'll buy the cards for you and add them here.</small>
              </div>
              <button type="button" className="btn-close" onClick={onClose} disabled={isSaving} />
            </div>

            <div className="modal-body" style={{ padding: "1.25rem" }}>
              <Step1Brand
                brand={brand?.displayName ?? ""}
                query={query}
                setQuery={handleQueryChange}
                suggestions={suggestions}
                loading={loading}
                error={error}
                isFocused={isFocused}
                setIsFocused={setIsFocused}
                onSelectBrand={handleSelectBrand}
              />

              <div className="row g-2">
                <div className="col-4">
                  <label className="form-label" style={labelStyle} htmlFor="req-value">Card value</label>
                  <div className="input-group">
                    <span className="input-group-text">$</span>
                    <input id="req-value" type="number" className="form-control" min={1} step={1}
                      value={faceValue} onChange={(e) => setFaceValue(Number(e.target.value))} />
                  </div>
                </div>
                <div className="col-4">
                  <label className="form-label" style={labelStyle} htmlFor="req-discount">Min discount</label>
                  <div className="input-group">
                    <input id="req-discount" type="number" className="form-control" min={0} max={99} step={0.5}
                      value={discountPercent} onChange={(e) => setDiscountPercent(Number(e.target.value))} />
                    <span className="input-group-text">%</span>
                  </div>
                </div>
                <div className="col-4">
                  <label className="form-label" style={labelStyle} htmlFor="req-quantity">Quantity</label>
                  <input id="req-quantity" type="number" className="form-control" min={1} max={MAX_REQUEST_QUANTITY} step={1}
                    value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
                </div>
              </div>

              {isValid && (
                <div className="mt-3" style={{ fontSize: 12, color: "#6c757d", background: "#f8f9fa", borderRadius: 8, padding: "6px 12px" }}>
                  Up to ${unitPrice.toFixed(2)} per card, ${(unitPrice * quantity).toFixed(2)} total
                </div>
              )}

              {saveError && (
                <div className="alert alert-danger mt-3 mb-0 py-2" role="alert">
                  <small>{saveError}</small>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ borderTop: "1px solid #f1f3f5", padding: "0.875rem 1.25rem", gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm ms-auto" onClick={handleSubmit} disabled={!isValid || isSaving}>
                {isSaving && <span className="spinner-border spinner-border-sm me-2" role="status" />}
                Place order
              </button>
            </div>

          </div>
        </div>
      </div>
    </>
  );
};

export default NewOrderModal;
