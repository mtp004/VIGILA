import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

// Only the basics that should stay true as the app changes: who can see and change whose data.
// Run with: npm run test:rules

const ORDER = "purchase_requests/aliceOrder";
const ALERT = "users/alice/giftcard_alerts/alert1";
const GCX_LOGIN = "app_config/gcx_session";
const CATALOG = "giftcard_catalog/starbucks";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-vigila",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, ORDER), { uid: "alice", status: "open" });
    await setDoc(doc(db, ALERT), { brand: "Starbucks" });
    await setDoc(doc(db, GCX_LOGIN), { state: "secret" });
    await setDoc(doc(db, CATALOG), { urls: {} });
  });
});

afterAll(() => env?.cleanup());

const as = (uid: string, claims = {}) =>
  env.authenticatedContext(uid, { email_verified: true, ...claims }).firestore();
const alice = () => as("alice");
const bob = () => as("bob");
const admin = () => as("boss", { admin: true });
const unverifiedAlice = () => as("alice", { email_verified: false });
const signedOut = () => env.unauthenticatedContext().firestore();

describe("a user's own data", () => {
  test("alice can read and change her alert", async () => {
    await assertSucceeds(getDoc(doc(alice(), ALERT)));
    await assertSucceeds(updateDoc(doc(alice(), ALERT), { brand: "Apple" }));
  });

  test("bob can't read, change or delete alice's alert", async () => {
    await assertFails(getDoc(doc(bob(), ALERT)));
    await assertFails(updateDoc(doc(bob(), ALERT), { brand: "Apple" }));
    await assertFails(deleteDoc(doc(bob(), ALERT)));
  });

  test("signed-out and unverified users can't read alice's data", async () => {
    for (const db of [signedOut(), unverifiedAlice()]) {
      await assertFails(getDoc(doc(db, ALERT)));
      await assertFails(getDoc(doc(db, ORDER)));
    }
  });
});

describe("gift card orders", () => {
  test("alice can read her order, and list only her own", async () => {
    const orders = collection(alice(), "purchase_requests");
    await assertSucceeds(getDoc(doc(alice(), ORDER)));
    await assertSucceeds(getDocs(query(orders, where("uid", "==", "alice"))));
    await assertFails(getDocs(orders));
  });

  test("bob can't read, change or delete alice's order", async () => {
    await assertFails(getDoc(doc(bob(), ORDER)));
    await assertFails(updateDoc(doc(bob(), ORDER), { status: "declined" }));
    await assertFails(deleteDoc(doc(bob(), ORDER)));
  });

  test("alice can't fulfill her own order", async () => {
    await assertFails(updateDoc(doc(alice(), ORDER), { status: "fulfilled" }));
  });

  test("the admin can read every order and fulfill one", async () => {
    await assertSucceeds(getDocs(collection(admin(), "purchase_requests")));
    await assertSucceeds(updateDoc(doc(admin(), ORDER), { status: "fulfilled" }));
  });
});

describe("app-wide data", () => {
  test("users can't read or replace the saved GCX login", async () => {
    await assertFails(getDoc(doc(alice(), GCX_LOGIN)));
    await assertFails(setDoc(doc(alice(), GCX_LOGIN), { state: "mine" }));
  });

  test("users can't change the catalog or the schedule", async () => {
    await assertFails(updateDoc(doc(alice(), CATALOG), { urls: { gcx: "https://example.com" } }));
    await assertFails(setDoc(doc(alice(), "system/giftcard_schedule"), { cron: "* * * * *", timeZone: "UTC" }));
  });
});
