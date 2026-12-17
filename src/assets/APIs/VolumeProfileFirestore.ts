import { auth } from "../../firebase";
import { db } from "../../firestore";
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { type IndexSuggestion } from "./StockFirestore";

export interface VolumeProfileAlert extends IndexSuggestion {}

function volumeProfileAlertsRef(userId: string) {
  return collection(db, "users", userId, "volume_profile_alerts");
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");
  return user;
}

// Adds one volume_profile_alerts doc per symbol for the current user
export const addVolumeProfileSymbols = async (symbols: IndexSuggestion[]) => {
  const user = requireUser();

  await Promise.all(
    symbols.map((s) =>
      addDoc(volumeProfileAlertsRef(user.uid), {
        ...s,
        createdAt: serverTimestamp(),
      })
    )
  );
};

// Deletes the user's alert for this symbol; a Cloud Function clears the shared cache
// if nobody else follows it
export const removeVolumeProfileSymbol = async (symbolObj: IndexSuggestion) => {
  const user = requireUser();

  const q = query(volumeProfileAlertsRef(user.uid), where("symbol", "==", symbolObj.symbol));
  const snap = await getDocs(q);

  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
};

export const fetchUserVolumeProfileSymbols = async (): Promise<VolumeProfileAlert[]> => {
  const user = auth.currentUser;
  if (!user) return [];

  try {
    const snap = await getDocs(volumeProfileAlertsRef(user.uid));
    const alerts: VolumeProfileAlert[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        symbol: data.symbol,
        name: data.name,
        currency: data.currency,
        exchange: data.exchange,
        exchangeFullName: data.exchangeFullName,
      };
    });

    return alerts.sort((a, b) => a.symbol.localeCompare(b.symbol));
  } catch (err: any) {
    throw new Error(err.message);
  }
};