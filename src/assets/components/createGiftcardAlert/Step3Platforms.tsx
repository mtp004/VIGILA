import { type FormData, PLATFORM_META, isPlatformUrl } from "./formTypes";

interface Step3Props {
  platforms: FormData["platforms"];
  urls: FormData["urls"];
  onTogglePlatform: (id: keyof FormData["platforms"]) => void;
  onUrlChange: (id: keyof FormData["urls"], value: string) => void;
}

const Step3Platforms = ({
  platforms,
  urls,
  onTogglePlatform,
  onUrlChange,
}: Step3Props) => (
  <div>
    <p className="text-muted mb-3" style={{ fontSize: 14 }}>
      Choose which sites to monitor and paste the exact listing URL for this
      brand on each site.
    </p>

    <div className="d-flex flex-column gap-3">
      {PLATFORM_META.map((p) => {
        const isSelected = platforms[p.id];
        return (
          <div
            key={p.id}
            style={{
              border: isSelected ? "1px solid #b6d4fe" : "1px solid #dee2e6",
              borderRadius: 10,
              padding: "12px 14px",
              background: isSelected ? "#f0f6ff" : "#fff",
              transition: "all 0.15s",
            }}
          >
            {/* Toggle row */}
            <div className="d-flex justify-content-between align-items-center">
              <span style={{ fontSize: 14, fontWeight: 500 }}>{p.label}</span>
              <div className="form-check form-switch mb-0">
                <input
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  checked={isSelected}
                  onChange={() => onTogglePlatform(p.id)}
                  style={{ cursor: "pointer" }}
                />
              </div>
            </div>

            {/* URL input — shown only when platform is selected */}
            {isSelected && (
              <div className="mt-2">
                <input
                  type="url"
                  className="form-control form-control-sm"
                  placeholder={p.placeholder}
                  value={urls[p.id]}
                  onChange={(e) => onUrlChange(p.id, e.target.value)}
                  style={{ fontSize: 12, color: "#495057" }}
                />
                {urls[p.id] && !isPlatformUrl(p.id, urls[p.id]) && (
                  <div className="text-danger mt-1" style={{ fontSize: 11 }}>
                    Must be a {p.label} listing link starting with {p.prefix}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>

    {!Object.values(platforms).some(Boolean) && (
      <div className="text-danger mt-2" style={{ fontSize: 12 }}>
        Select at least one platform.
      </div>
    )}
  </div>
);

export default Step3Platforms;