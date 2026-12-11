import { useCallback, useEffect, useLayoutEffect, useState } from "react";

// A step highlights the element marked data-tour="<target>". With no target,
// or when the element isn't on screen, the tile is shown centered instead
// (or the step is dropped, if skipIfMissing is set).
export interface TourStep {
  target?: string;
  title: string;
  body: string;
  skipIfMissing?: boolean;
}

interface TourProps {
  steps: TourStep[];
  open: boolean;
  onClose: () => void;
}

const PAD = 6;     // space between the target and its highlight ring
const GAP = 12;    // space between the highlight and the tile
const TILE_W = 320;
const MOBILE = 576;

const findTarget = (step?: TourStep) =>
  step?.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;

const Tour = ({ steps, open, onClose }: TourProps) => {
  const [active, setActive] = useState<TourStep[]>([]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Pick the steps to play each time the tour opens.
  useEffect(() => {
    if (!open) return;
    setActive(steps.filter((s) => !s.skipIfMissing || findTarget(s)));
    setIndex(0);
  }, [open, steps]);

  const step = open ? active[index] : undefined;

  const measure = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    setRect(findTarget(step)?.getBoundingClientRect() ?? null);
  }, [step]);

  // Bring the target into view, then follow it on scroll and resize.
  useLayoutEffect(() => {
    if (!step) return;
    findTarget(step)?.scrollIntoView({ block: "center", inline: "nearest" });
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, measure]);

  const isLast = index === active.length - 1;
  const next = useCallback(() => (isLast ? onClose() : setIndex((i) => i + 1)), [isLast, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!step) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, next, back, onClose]);

  if (!step) return null;

  const mobile = viewport.w < MOBILE;
  const tileW = Math.min(TILE_W, viewport.w - 24);

  // Tile placement: below the target if it fits, else above; centered when
  // there's no target. On phones the tile docks to the bottom (or top, if the
  // target sits low) so it never covers the highlighted control.
  let tileStyle: React.CSSProperties;
  if (!rect) {
    tileStyle = { top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: tileW };
  } else if (mobile) {
    const targetLow = rect.top + rect.height / 2 > viewport.h / 2;
    tileStyle = { left: 12, right: 12, ...(targetLow ? { top: 12 } : { bottom: 12 }) };
  } else {
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - tileW / 2), viewport.w - tileW - 12);
    const below = rect.bottom + PAD + GAP;
    tileStyle = viewport.h - below > 200
      ? { top: below, left, width: tileW }
      : { bottom: viewport.h - rect.top + PAD + GAP, left, width: tileW };
  }

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1080 }} role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* Click-catcher so the page underneath can't be used mid-tour */}
      <div style={{ position: "absolute", inset: 0, background: rect ? "transparent" : "rgba(0,0,0,.5)" }} onClick={onClose} />

      {rect && (
        <div
          style={{
            position: "absolute",
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            borderRadius: 8,
            boxShadow: "0 0 0 9999px rgba(0,0,0,.5), 0 0 0 3px var(--bs-primary)",
            transition: "all .2s ease",
            pointerEvents: "none",
          }}
        />
      )}

      <div
        className="card shadow"
        style={{ position: "absolute", padding: 0, maxWidth: "calc(100vw - 24px)", ...tileStyle }}
      >
        <div className="card-body p-3">
          <div className="d-flex justify-content-between align-items-start mb-2">
            <h6 id="tour-title" className="mb-0 fw-semibold">{step.title}</h6>
            <button type="button" className="btn-close btn-sm ms-2" aria-label="Close tour" onClick={onClose} />
          </div>
          <p className="mb-3 small text-body-secondary">{step.body}</p>
          <div className="d-flex align-items-center gap-2">
            <span className="small text-body-secondary me-auto">{index + 1} / {active.length}</span>
            {index > 0 && (
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={back}>Back</button>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={next} autoFocus>
              {isLast ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Opens a page's tour by itself the first time this browser visits the page.
// Pass ready=false while the page is still loading, so steps aren't skipped
// for content that hasn't arrived yet. The "seen" flag is saved when the tour
// opens, so leaving mid-tour doesn't make it pop up again.
export function useFirstVisitTour(page: string, ready = true) {
  const key = `vigila.tour.${page}.seen`;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ready) return;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      return; // storage blocked: never auto-open, the ? button still works
    }
    const timer = setTimeout(() => {
      setOpen(true);
      try { localStorage.setItem(key, "1"); } catch { /* ignore */ }
    }, 800);
    return () => clearTimeout(timer);
  }, [key, ready]);

  return [open, setOpen] as const;
}

// The round "?" button that starts a page's tour.
export const TourButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    className="btn btn-outline-secondary btn-sm rounded-circle d-inline-flex align-items-center justify-content-center p-0"
    style={{ width: 30, height: 30 }}
    onClick={onClick}
    title="Show me around"
    aria-label="Show page tour"
    data-tour="help"
  >
    <i className="bi bi-question-lg" aria-hidden="true" />
  </button>
);

export default Tour;
