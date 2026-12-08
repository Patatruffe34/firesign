import { httpsCallable } from "firebase/functions";
import type { Field, FieldValue } from "@shared/types";
import { functions } from "./firebase";

const call = <Req, Res>(name: string) => async (data: Req) => (await httpsCallable<Req, Res>(functions, name)(data)).data;

export interface SigningSession { title: string; ownerName: string; signerName: string; fields: Field[]; pdfBase64: string }

export const api = {
  sendDocument: call<{ docId: string; ownerValues: Record<string, FieldValue> }, { ok: true }>("sendDocument"),
  resendInvitation: call<{ docId: string }, { ok: true }>("resendInvitation"),
  cancelDocument: call<{ docId: string }, { ok: true }>("cancelDocument"),
  duplicateDocument: call<{ docId: string }, { docId: string }>("duplicateDocument"),
  deleteDocument: call<{ docId: string }, { ok: true }>("deleteDocument"),
  getSigningSession: call<{ docId: string; token: string }, SigningSession>("getSigningSession"),
  submitSignature: call<{ docId: string; token: string; values: Record<string, FieldValue>; consent: true }, { ok: true }>("submitSignature"),
  declineDocument: call<{ docId: string; token: string; reason?: string }, { ok: true }>("declineDocument"),
};

/** Human message for a callable error. */
export function errorMessage(e: unknown): string {
  const err = e as { code?: string; message?: string };
  if (err?.code === "functions/internal" && err.message === "internal") return "Une erreur est survenue. Réessayez.";
  return err?.message || "Une erreur est survenue.";
}
