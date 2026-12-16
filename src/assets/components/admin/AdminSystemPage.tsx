import { useEffect, useState } from "react";
import {
  fetchGiftcardSchedule,
  saveGiftcardSchedule,
  nextRuns,
  type GiftcardSchedule,
} from "../../APIs/ScheduleFirestore";

const DEFAULT_TZ = "America/New_York";

const AdminSystemPage = () => {
  const [schedule, setSchedule] = useState<GiftcardSchedule | null>(null);
  const [cron, setCron] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setError(null);
      const s = await fetchGiftcardSchedule();
      setSchedule(s);
      setCron(s?.cron ?? "");
    } catch (err: any) {
      setError(err.message || "Failed to load the schedule.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const timeZone = schedule?.timeZone ?? DEFAULT_TZ;
  const upcoming = nextRuns(cron, timeZone, 5);
  const changed = cron.trim().replace(/\s+/g, " ") !== (schedule?.cron ?? "");

  const save = async () => {
    setSaving(true);
    try {
      setError(null);
      await saveGiftcardSchedule(cron, timeZone);
      // Give the sync function a moment, then show its result
      await new Promise((r) => setTimeout(r, 4000));
      await load();
    } catch (err: any) {
      setError(err.message || "Failed to save the schedule.");
    } finally {
      setSaving(false);
    }
  };

  const fmt = new Intl.DateTimeFormat([], {
    timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });

  return (
    <div className="vh-100 d-flex flex-column">
      <div className="p-3 pb-0">
        <h3 className="mb-0">System</h3>
      </div>

      <div className="flex-grow-1 overflow-auto p-3">
        {error && (
          <div className="alert alert-danger py-2" role="alert">
            <small>{error}</small>
          </div>
        )}

        <div className="card" style={{ maxWidth: 640 }}>
          <div className="card-body">
            <h5 className="card-title mb-1">Gift card check schedule</h5>
            <p className="text-muted mb-3" style={{ fontSize: 14 }}>
              Cron schedule (minute hour day month weekday) in {timeZone}. Saving updates the Cloud Scheduler job.
            </p>

            {loading ? (
              <div className="spinner-border spinner-border-sm text-secondary" role="status">
                <span className="visually-hidden">Loading...</span>
              </div>
            ) : (
              <>
                <div className="d-flex gap-2 mb-2">
                  <input
                    className={`form-control form-control-sm font-monospace ${cron && !upcoming ? "is-invalid" : ""}`}
                    value={cron}
                    onChange={(e) => setCron(e.target.value)}
                    placeholder="0 7,9,11,13,15,17,19,21 * * *"
                    disabled={saving}
                    spellCheck={false}
                  />
                  <button
                    className="btn btn-primary btn-sm text-nowrap"
                    onClick={save}
                    disabled={!changed || !upcoming || saving}
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                </div>

                {cron && !upcoming ? (
                  <small className="text-danger">Not a valid 5-field cron schedule.</small>
                ) : upcoming && (
                  <div style={{ fontSize: 13 }}>
                    <div className="text-muted mb-1">Next runs:</div>
                    <ul className="mb-0 ps-3">
                      {upcoming.map((d) => <li key={d.getTime()}>{fmt.format(d)}</li>)}
                    </ul>
                  </div>
                )}

                {schedule?.syncStatus === "error" && (
                  <div className="alert alert-warning py-2 mt-3 mb-0">
                    <small>Cloud Scheduler wasn't updated: {schedule.syncError}</small>
                  </div>
                )}
                {schedule?.syncStatus === "ok" && schedule.syncedAt && !changed && (
                  <small className="text-success d-block mt-3">
                    <i className="bi bi-check-circle me-1" aria-hidden="true" />
                    Cloud Scheduler updated {schedule.syncedAt.toDate().toLocaleString()}
                  </small>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminSystemPage;
