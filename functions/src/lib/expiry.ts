import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import type { DocRecord } from "../shared/types.js";
import { db } from "./docs.js";

/** Re-read the status under a lock: an old query result must never undo a signature. */
export async function expirePending(ref: DocumentReference, now: Date): Promise<boolean> {
  return db().runTransaction(async (tx) => {
    const doc = (await tx.get(ref)).data() as DocRecord | undefined;
    if (doc?.status !== "pending" || !doc.expiresAt || Date.parse(doc.expiresAt) > now.getTime()) return false;
    if (!Number.isFinite(Date.parse(doc.expiresAt))) return false;
    tx.update(ref, { status: "expired", tokenHash: FieldValue.delete() });
    tx.set(ref.collection("events").doc(), { type: "expired", at: now.toISOString() });
    return true;
  });
}
