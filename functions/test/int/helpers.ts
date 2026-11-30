import { initializeApp as adminInit, getApps as adminApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getAuth as adminAuth } from "firebase-admin/auth";
import { initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";
import type { DocRecord, Field, FieldValue } from "../../src/shared/types.js";
import { makePdf, PNG_B64 } from "../fixtures/pdfs.js";

export const PROJECT = "demo-firesign";
export const BUCKET = `${PROJECT}.appspot.com`;
export const OWNER_EMAIL = "owner@example.test";
export const SIGNER_EMAIL = "signer@example.test";

if (!adminApps().length) adminInit({ projectId: PROJECT, storageBucket: BUCKET });
export const db = getFirestore();
export const bucket = getStorage().bucket(BUCKET);

let n = 0;
function clientApp(): FirebaseApp {
  const app = initializeApp({ projectId: PROJECT, apiKey: "fake-key", authDomain: `${PROJECT}.firebaseapp.com` }, `c${n++}`);
  connectAuthEmulator(getAuth(app), "http://127.0.0.1:9099", { disableWarnings: true });
  connectFunctionsEmulator(getFunctions(app, "europe-west1"), "127.0.0.1", 5001);
  return app;
}

export type Caller = <T = unknown>(name: string, data: unknown) => Promise<T>;
const callerFor = (app: FirebaseApp): Caller => async (name, data) =>
  (await httpsCallable(getFunctions(app, "europe-west1"), name)(data)).data as never;

async function signedIn(email: string, claims: object | null): Promise<Caller> {
  const auth = adminAuth();
  let uid: string;
  try { uid = (await auth.getUserByEmail(email)).uid; }
  catch { uid = (await auth.createUser({ email, password: "password123", emailVerified: true })).uid; }
  await auth.setCustomUserClaims(uid, claims);
  const app = clientApp();
  await signInWithEmailAndPassword(getAuth(app), email, "password123");
  return callerFor(app);
}
export const ownerCaller = () => signedIn(OWNER_EMAIL, { owner: true });
export const strangerCaller = () => signedIn("stranger@example.test", null);
export const anonCaller = (): Caller => callerFor(clientApp());

export async function resetEmulators() {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await bucket.deleteFiles({ force: true }).catch(() => undefined);
}

export const sigField = (id: string, role: Field["role"], page = 1): Field => ({ id, page, x: 100, y: 100 + (role === "owner" ? 0 : 200), width: 200, height: 60, type: "signature", role });
export const png = (): FieldValue => ({ kind: "image", pngBase64: PNG_B64 });

export async function seedDraft(id = "d1", over: Partial<DocRecord> = {}, pdf?: Uint8Array) {
  const bytes = pdf ?? (await makePdf({ pages: 2 }));
  const data: DocRecord = {
    title: "Contrat", status: "draft", createdAt: new Date().toISOString(), originalPath: `documents/${id}/original.pdf`,
    signers: [{ role: "owner", name: "Owner Name", email: OWNER_EMAIL }, { role: "signer", name: "Bob Signer", email: SIGNER_EMAIL }],
    fields: [sigField("o1", "owner"), sigField("s1", "signer"), { id: "sd", page: 2, x: 100, y: 100, width: 120, height: 20, type: "date", role: "signer" }],
    ...over,
  };
  await db.doc(`documents/${id}`).set(data);
  await bucket.file(`documents/${id}/original.pdf`).save(Buffer.from(bytes), { contentType: "application/pdf" });
  return { data, bytes };
}

export async function outbox() {
  const snap = await db.collection("_outbox").get();
  return snap.docs.map((d) => d.data() as { to: string[]; subject: string; text: string; html: string; attachments: { filename: string; size: number }[] });
}

export const getDocData = async (id = "d1") => (await db.doc(`documents/${id}`).get()).data() as DocRecord;
export const events = async (id = "d1") => (await db.collection(`documents/${id}/events`).get()).docs.map((d) => d.data().type as string);

/** Sends d1 as owner and returns the signer token read from the invitation email. */
export async function sendAndGetToken(owner: Caller, id = "d1"): Promise<string> {
  await owner("sendDocument", { docId: id, ownerValues: { o1: png() } });
  const mail = (await outbox()).find((m) => m.to.includes(SIGNER_EMAIL))!;
  return /#t=([A-Za-z0-9_-]{43})/.exec(mail.text)![1];
}
