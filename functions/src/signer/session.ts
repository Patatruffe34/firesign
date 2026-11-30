import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { FieldValue as FsFieldValue, type DocumentReference } from "firebase-admin/firestore";
import { MAX_DECLINE_REASON } from "../shared/config.js";
import type { DocRecord } from "../shared/types.js";
import { GMAIL_APP_PASSWORD, OWNER_EMAIL } from "../params.js";
import { db, docRef, readFile } from "../lib/docs.js";
import { hashToken, safeEqual } from "../lib/crypto.js";
import { clientInfo } from "../lib/clientInfo.js";
import { stampFields } from "../lib/pdf/stamp.js";
import { fieldsOf, withDates } from "../lib/values.js";
import { getMailer } from "../lib/mail/mailer.js";
import { declinedEmail } from "../lib/mail/templates.js";
import { expirePending } from "../lib/expiry.js";
import { limitPublicSigningRequests, limitSigningDocument } from "../lib/rateLimit.js";

export const invalidLink = () => new HttpsError("not-found", "Ce lien n'est plus valide.");

/** True when the doc is pending and the token matches. Never says why it is not. */
export function tokenMatches(doc: DocRecord | undefined, token: string): doc is DocRecord {
  return !!doc && doc.status === "pending" && !!doc.tokenHash && safeEqual(hashToken(token), doc.tokenHash);
}

/** Also checked inside write transactions, after PDF processing or any other delay. */
export function signingAllowed(doc: DocRecord | undefined, token: string, now = Date.now()): doc is DocRecord {
  return tokenMatches(doc, token) && !!doc.expiresAt && Date.parse(doc.expiresAt) > now;
}

export async function resolveSigner(docId: unknown, token: unknown): Promise<{ ref: DocumentReference; doc: DocRecord }> {
  if (typeof docId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(docId) || typeof token !== "string" || token.length > 100) throw invalidLink();
  const ref = docRef(docId);
  const doc = (await ref.get()).data() as DocRecord | undefined;
  if (!tokenMatches(doc, token)) throw invalidLink();
  if (!signingAllowed(doc, token)) {
    await expirePending(ref, new Date());
    throw invalidLink();
  }
  return { ref, doc };
}

export const getSigningSession = onCall({ invoker: "public" }, async (req) => {
  const { docId, token } = (req.data ?? {}) as { docId?: unknown; token?: unknown };
  await limitPublicSigningRequests();
  const { ref, doc } = await resolveSigner(docId, token);
  await limitSigningDocument(ref.id, "preview");

  if (!doc.signers[1].openedAt) {
    const openedAt = new Date().toISOString();
    await db().runTransaction(async (tx) => {
      const cur = (await tx.get(ref)).data() as DocRecord | undefined;
      if (!signingAllowed(cur, token as string)) throw invalidLink();
      if (cur.signers[1].openedAt) return;
      tx.update(ref, { signers: [cur.signers[0], { ...cur.signers[1], openedAt }] });
      tx.set(ref.collection("events").doc(), { type: "opened", at: openedAt, ...clientInfo(req) });
    });
  }

  const values = withDates(doc.fields, doc.values ?? {}, doc.signers);
  const preview = await stampFields(await readFile(doc.originalPath), fieldsOf(doc.fields, ["owner"], values), values);
  return {
    title: doc.title,
    ownerName: doc.signers[0].name,
    signerName: doc.signers[1].name,
    fields: doc.fields.filter((f) => f.role === "signer"),
    pdfBase64: Buffer.from(preview).toString("base64"),
  };
});

export const declineDocument = onCall({ secrets: [GMAIL_APP_PASSWORD], invoker: "public" }, async (req) => {
  const { docId, token, reason } = (req.data ?? {}) as { docId?: unknown; token?: unknown; reason?: unknown };
  if (reason !== undefined && reason !== null && (typeof reason !== "string" || reason.length > MAX_DECLINE_REASON)) {
    throw new HttpsError("invalid-argument", `Motif trop long (${MAX_DECLINE_REASON} caractères max).`);
  }
  await limitPublicSigningRequests();
  const { ref, doc } = await resolveSigner(docId, token);
  await limitSigningDocument(ref.id, "decline");
  const declineReason = typeof reason === "string" ? reason.trim() : "";

  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as DocRecord | undefined;
    if (!signingAllowed(cur, token as string)) throw invalidLink();
    tx.update(ref, { status: "declined", declineReason, tokenHash: FsFieldValue.delete() });
    tx.set(ref.collection("events").doc(), { type: "declined", at: new Date().toISOString(), ...clientInfo(req) });
  });
  try {
    await getMailer().send({
      to: [OWNER_EMAIL.value()], fromName: doc.signers[0].name,
      ...declinedEmail({ signerName: doc.signers[1].name, title: doc.title, reason: declineReason || undefined }),
    });
  } catch (e) {
    logger.error("decline notification failed", { docId: ref.id, error: String(e) });
  }
  return { ok: true };
});
