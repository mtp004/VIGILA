import {onDocumentWritten} from "firebase-functions/v2/firestore";
import {CloudSchedulerClient} from "@google-cloud/scheduler";
import {FieldValue} from "firebase-admin/firestore";

// The Cloud Scheduler job that starts each gift card check
const JOB_NAME =
  "projects/vigila-d6c82/locations/us-central1/jobs/Giftcard-Alert";

const scheduler = new CloudSchedulerClient();

/**
 * Copies system/giftcard_schedule (edited on the admin System page) to the
 * Giftcard-Alert job and writes the result back as syncStatus/syncError.
 */
export const syncGiftcardSchedule = onDocumentWritten(
  "system/giftcard_schedule",
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after) return;

    // Our own status write-back fires this again; only act on real edits
    if (before && before.cron === after.cron &&
      before.timeZone === after.timeZone) {
      return;
    }

    const ref = event.data!.after.ref;
    const {cron, timeZone} = after;
    if (typeof cron !== "string" || !cron.trim() ||
      typeof timeZone !== "string" || !timeZone) {
      await ref.update({
        syncStatus: "error",
        syncError: "A cron schedule and a time zone are needed",
        syncedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    try {
      await scheduler.updateJob({
        job: {name: JOB_NAME, schedule: cron.trim(), timeZone},
        updateMask: {paths: ["schedule", "time_zone"]},
      });
      await ref.update({
        syncStatus: "ok",
        syncError: FieldValue.delete(),
        syncedAt: FieldValue.serverTimestamp(),
      });
    } catch (e) {
      await ref.update({
        syncStatus: "error",
        syncError: e instanceof Error ? e.message : String(e),
        syncedAt: FieldValue.serverTimestamp(),
      });
    }
  }
);
