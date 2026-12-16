import { useEffect, useState } from "react";
import { fetchGiftcardSchedule, msUntilNextCheck, type GiftcardSchedule } from "../APIs/ScheduleFirestore";

function formatWait(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// "Next check in 1h 23m (3:00 PM)", from the schedule in system/giftcard_schedule
const NextCheckTimer = () => {
  const [schedule, setSchedule] = useState<GiftcardSchedule | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    fetchGiftcardSchedule().then(setSchedule).catch(() => setSchedule(null));
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  const ms = schedule ? msUntilNextCheck(schedule, now) : null;
  if (ms === null) return null;
  const at = new Date(now.getTime() + ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <span
      className="border border-success-subtle rounded px-2 py-1 bg-success-subtle text-success-emphasis text-nowrap"
      style={{ fontSize: 13 }}
      data-tour="next-check"
    >
      <i className="bi bi-clock me-1" aria-hidden="true" />
      Next check in {formatWait(ms)} ({at})
    </span>
  );
};

export default NextCheckTimer;
