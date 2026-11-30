import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError } from "firebase-functions/v2/https";
import type { DocRecord, EventType } from "../shared/types.js";

export const db = () => getFirestore();
export const bucket = () => getStorage().bucket();
export const docRef = (docId: string) => db().collection("documents").doc(docId);

export function assertDocId(docId: unknown): asserts docId is string {
  if (typeof docId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(docId)) throw new HttpsError("invalid-argument", "Identifiant invalide.");
}

/** Owner-side read: a missing document is a plain not-found. */
export async function getDoc(docId: string): Promise<DocRecord> {
  const snap = await docRef(docId).get();
  if (!snap.exists) throw new HttpsError("not-found", "Document introuvable.");
  return snap.data() as DocRecord;
}

export async function readFile(path: string): Promise<Uint8Array> {
  const [buf] = await bucket().file(path).download();
  return new Uint8Array(buf);
}

export async function writeFile(path: string, bytes: Uint8Array): Promise<void> {
  await bucket().file(path).save(Buffer.from(bytes), { contentType: "application/pdf", resumable: false });
}

export async function addEvent(docId: string, type: EventType, extra: object = {}): Promise<void> {
  await docRef(docId).collection("events").add({ type, at: new Date().toISOString(), ...extra });
}
