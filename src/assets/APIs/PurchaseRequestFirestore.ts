import { auth } from "../../firebase";
import { db } from "../../firestore";
import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";

// A user asks the admin to buy gift cards for them. The admin fulfills it by pasting in
// the bought cards, which land in users/{uid}/purchased_giftcards, or declines it.

export const OPEN_REQUEST_LIMIT = 5;
export const MAX_REQUEST_QUANTITY = 10;

// A cancelled request is deleted, not kept
export type RequestStatus = "open" | "fulfilled" | "declined";

// The site the user wants the cards bought on
export type OrderPlatform = "gcx" | "cardcash" | "carddepot";

export interface PurchaseRequest {
  id: string;
  uid: string;
  userEmail: string;
  brand: string;
  brandId: string; // giftcard_catalog doc id; requests are catalog brands only
  faceValue: number;
  discountPercent: number; // the minimum discount the user wants
  quantity: number;
  platform: OrderPlatform;
  status: RequestStatus;
  adminNote?: string; // only set when the admin declines
  cardIds?: string[];
  createdAt: Timestamp;
  resolvedAt?: Timestamp | null;
}

export interface RequestFormData {
  brand: string;
  brandId: string;
  faceValue: number;
  discountPercent: number;
  quantity: number;
  platform: OrderPlatform;
}

export interface PurchasedGiftcard {
  id: string;
  requestId: string;
  brand: string;
  faceValue: number;
  pricePaid: number;
  platform: OrderPlatform;
  code: string;
  pin: string;
  purchasedAt: Timestamp;
}

export type NewCard = Pick<PurchasedGiftcard, "code" | "pin" | "pricePaid">;

// The most a card can cost and still meet the order's discount
export const maxCardPrice = (faceValue: number, discountPercent: number) =>
  faceValue * (1 - discountPercent / 100);

function requestsRef() {
  return collection(db, "purchase_requests");
}

function cardsRef(userId: string) {
  return collection(db, "users", userId, "purchased_giftcards");
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");
  return user;
}

const byNewest = (a: PurchaseRequest, b: PurchaseRequest) =>
  (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now());

// ─── User ─────────────────────────────────────────────────────────────────────

export const createRequest = async (data: RequestFormData): Promise<string> => {
  const user = requireUser();
  const ref = await addDoc(requestsRef(), {
    ...data,
    uid: user.uid,
    userEmail: user.email ?? "",
    status: "open",
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

// Sorted here rather than in the query so no composite index is needed
export const fetchMyRequests = async (): Promise<PurchaseRequest[]> => {
  const user = requireUser();
  const snap = await getDocs(query(requestsRef(), where("uid", "==", user.uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as PurchaseRequest)).sort(byNewest);
};

export const cancelRequest = async (requestId: string): Promise<void> => {
  requireUser();
  await deleteDoc(doc(db, "purchase_requests", requestId));
};

export const fetchMyCards = async (): Promise<PurchasedGiftcard[]> => {
  const user = requireUser();
  const snap = await getDocs(cardsRef(user.uid));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as PurchasedGiftcard));
};

// ─── Admin ────────────────────────────────────────────────────────────────────

export const fetchAllRequests = async (): Promise<PurchaseRequest[]> => {
  const snap = await getDocs(query(requestsRef(), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as PurchaseRequest));
};

export const declineRequest = async (requestId: string, adminNote: string): Promise<void> => {
  const admin = requireUser();
  await updateDoc(doc(db, "purchase_requests", requestId), {
    status: "declined",
    adminNote,
    resolvedAt: serverTimestamp(),
    resolvedBy: admin.uid,
  });
};

// Writes the cards to the user's collection and closes the request in one batch
export const fulfillRequest = async (
  request: PurchaseRequest,
  cards: NewCard[]
): Promise<void> => {
  const admin = requireUser();
  const batch = writeBatch(db);
  const cardIds = cards.map((card) => {
    const ref = doc(cardsRef(request.uid));
    batch.set(ref, {
      ...card,
      requestId: request.id,
      brand: request.brand,
      faceValue: request.faceValue,
      platform: request.platform,
      purchasedAt: serverTimestamp(),
    });
    return ref.id;
  });
  batch.update(doc(db, "purchase_requests", request.id), {
    status: "fulfilled",
    cardIds,
    resolvedAt: serverTimestamp(),
    resolvedBy: admin.uid,
  });
  await batch.commit();
};
