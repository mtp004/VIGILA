import { type BrandMap } from "../../APIs/GiftcardFirestore";

interface Step1Props {
  brand: string;
  query: string;
  setQuery: (q: string) => void;
  suggestions: BrandMap[];
  loading: boolean;
  error: string | null;
  isFocused: boolean;
  setIsFocused: (focused: boolean) => void;
  onSelectBrand: (brand: BrandMap) => void;
  onSelectCustom?: (name: string) => void; // leave out to allow catalog brands only
}

const Step1Brand = ({
  brand, query, setQuery, suggestions, loading, error,
  isFocused, setIsFocused, onSelectBrand, onSelectCustom,
}: Step1Props) => {
  const trimmed = query.trim();
  const allowCustom = !!onSelectCustom;

  return (
    <div>
      <p className="text-muted mb-3" style={{ fontSize: 14 }}>
        {allowCustom
          ? "Search for a brand, or use a custom name and paste the URLs yourself."
          : "Search for a brand from the supported list."}
      </p>

      <div className="mb-3 position-relative">
        <label className="form-label" style={{ fontSize: 13, fontWeight: 500 }}>
          Brand name
        </label>

        {loading ? (
          <div className="d-flex align-items-center gap-2 text-muted" style={{ fontSize: 14 }}>
            <span className="spinner-border spinner-border-sm" role="status" />
            Loading brands…
          </div>
        ) : (
          <>
            <div className="position-relative">
              <input
                type="text"
                className="form-control"
                placeholder="e.g. Nike, Amazon, Starbucks…"
                value={query}
                autoFocus
                autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                style={brand ? { paddingRight: "2.25rem" } : undefined}
                aria-describedby={brand ? "brand-selected-check" : undefined}
              />
              {brand && (
                <i
                  id="brand-selected-check"
                  className="bi bi-check-lg text-success position-absolute top-50 translate-middle-y"
                  style={{ right: 12, fontSize: 18, pointerEvents: "none" }}
                  role="img"
                  aria-label="Brand selected"
                />
              )}
            </div>

            {error && (
              <div className="text-danger mt-1" style={{ fontSize: 12 }}>
                Couldn't load the brand list ({error}).{allowCustom && " You can still enter a custom brand."}
              </div>
            )}

            {isFocused && trimmed && !brand && (
              <div
                className="list-group position-absolute w-100 mt-1"
                style={{ zIndex: 1000, maxHeight: 170, overflowY: "auto" }}
              >
                {allowCustom ? (
                  <button
                    type="button"
                    className="list-group-item list-group-item-action"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectCustom(trimmed);
                    }}
                  >
                    + Use "<strong>{trimmed}</strong>" <small className="text-muted">(custom)</small>
                  </button>
                ) : suggestions.length === 0 && (
                  <div className="list-group-item text-muted" style={{ fontSize: 14 }}>
                    No supported brand matches "{trimmed}"
                  </div>
                )}

                {suggestions.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="list-group-item list-group-item-action"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectBrand(b);
                    }}
                  >
                    {b.displayName}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Step1Brand;