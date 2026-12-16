import { db } from "../../firestore";
import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { Cron } from "croner";

// The gift card check schedule as a cron string. A Cloud Function copies it
// to the Cloud Scheduler job whenever it changes (functions/src/scheduleSync.ts).
export type GiftcardSchedule = {
  cron: string;
  timeZone: string;
  syncStatus?: "ok" | "error";
  syncError?: string;
  syncedAt?: Timestamp;
};

const scheduleRef = () => doc(db, "system", "giftcard_schedule");

export async function fetchGiftcardSchedule(): Promise<GiftcardSchedule | null> {
  const snap = await getDoc(scheduleRef());
  return snap.exists() ? (snap.data() as GiftcardSchedule) : null;
}

export async function saveGiftcardSchedule(cron: string, timeZone: string) {
  await setDoc(scheduleRef(), { cron: cron.trim().replace(/\s+/g, " "), timeZone }, { merge: true });
}

// The next n run times, or null if the cron string isn't valid.
// Cloud Scheduler takes the standard 5 fields (minute hour day month weekday).
export function nextRuns(cron: string, timeZone: string, n: number, from = new Date()): Date[] | null {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  try {
    return new Cron(cron.trim(), { timezone: timeZone, paused: true }).nextRuns(n, from);
  } catch {
    return null;
  }
}

export function msUntilNextCheck(schedule: GiftcardSchedule, now = new Date()): number | null {
  const next = schedule.cron ? nextRuns(schedule.cron, schedule.timeZone, 1, now) : null;
  return next?.length ? next[0].getTime() - now.getTime() : null;
}
