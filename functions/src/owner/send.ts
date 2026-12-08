import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { FieldValue as FsFieldValue } from "firebase-admin/firestore";
import { MAX_PDF_BYTES, TOKEN_TTL_DAYS } from "../shared/config.js";
import type { DocRecord, Field } from "../shared/types.js";
import { APP_URL, GMAIL_APP_PASSWORD, OWNER_EMAIL } from "../params.js";
import { assertOwner } from "../lib/auth.js";
import { addEvent, assertDocId, db, docRef, getDoc, readFile } from "../lib/docs.js";
import { clientInfo } from "../lib/clientInfo.js";
import { generateToken, hashToken, sha256Hex } from "../lib/crypto.js";
import { loadPdfStrict, InvalidPdfError } from "../lib/pdf/stamp.js";
import { checkImages, validateValues } from "../lib/values.js";
import { getMailer } from "../lib/mail/mailer.js";
import { inviteEmail } from "../lib/mail/templates.js";

const bad = (msg: string) => new HttpsError("invalid-argument", msg);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateDraft(doc: DocRecord, pageCount: number) {
  const [owner, signer] = doc.signers ?? [];
  if (!owner?.name?.trim() || !signer?.name?.trim()) throw bad("Nom du signataire manquant.");
  if (!EMAIL_RE.test(signer.email ?? "")) throw bad("Email du signataire invalide.");
  if (signer.email.trim().toLowerCase() === OWNER_EMAIL.value().trim().toLowerCase()) throw bad("Le signataire doit être une autre personne que vous.");
  if (!doc.title?.trim()) throw bad("Titre manquant.");
  const fields: Field[] = doc.fields ?? [];
  for (const role of ["owner", "signer"] as const) {
    if (!fields.some((f) => f.role === role && f.type === "signature")) throw bad("Chaque signataire doit avoir au moins une zone de signature.");
  }
  const ids = new Set<string>();
  for (const f of fields) {
    if (ids.has(f.id)) throw bad("Zones en double.");
    ids.add(f.id);
    if (!Number.isInteger(f.page) || f.page < 1 || f.page > pageCount) throw bad("Une zone est placée sur une page inexistante.");
    if (!(f.width > 0 && f.height > 0) || ![f.x, f.y].every(Number.isFinite)) throw bad("Zone invalide.");
  }
}

function mailInvitation(docId: string, doc: DocRecord, token: string, expiresAt: string) {
  const link = `${APP_URL.value()}/s/${docId}#t=${token}`;
  return getMailer().send({
    to: [doc.signers[1].email], fromName: doc.signers[0].name,
    ...inviteEmail({ ownerName: doc.signers[0].name, signerName: doc.signers[1].name, title: doc.title, link, expiresAt }),
  });
}

export const sendDocument = onCall({ secrets: [GMAIL_APP_PASSWORD] }, async (req) => {
  assertOwner(req);
  const { docId, ownerValues } = (req.data ?? {}) as { docId?: unknown; ownerValues?: unknown };
  assertDocId(docId);

  const doc = await getDoc(docId);
  if (doc.status !== "draft") throw new HttpsError("failed-precondition", "Ce document a déjà été envoyé.");

  const pdf = await readFile(doc.originalPath);
  if (pdf.length > MAX_PDF_BYTES) throw bad("Fichier trop volumineux (10 Mo max).");
  let pageCount: number;
  try { pageCount = (await loadPdfStrict(pdf)).getPageCount(); }
  catch (e) { if (e instanceof InvalidPdfError) throw bad(e.message); throw e; }

  validateDraft(doc, pageCount);
  const values = validateValues(doc.fields, "owner", ownerValues);
  await checkImages(values);

  const token = generateToken();
  const now = new Date();
  const sentAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_DAYS * 24 * 3600 * 1000).toISOString();
  const { ip, userAgent } = clientInfo(req);
  const ref = docRef(docId);

  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as DocRecord | undefined;
    if (cur?.status !== "draft") throw new HttpsError("failed-precondition", "Ce document a déjà été envoyé.");
    tx.update(ref, {
      status: "pending", originalSha256: sha256Hex(pdf), values, tokenHash: hashToken(token), sentAt, expiresAt,
      // Rebuilt from name/email only: audit fields are server-written and roles are fixed.
      signers: [
        { role: "owner", name: cur.signers[0].name, email: cur.signers[0].email, signedAt: sentAt, ip, userAgent },
        { role: "signer", name: cur.signers[1].name, email: cur.signers[1].email },
      ],
    });
  });

  try {
    await mailInvitation(docId, doc, token, expiresAt);
  } catch (e) {
    logger.error("invitation email failed", { docId, error: String(e) });
    await ref.update({
      status: "draft", signers: doc.signers,
      ...Object.fromEntries(["values", "tokenHash", "originalSha256", "sentAt", "expiresAt"].map((k) => [k, FsFieldValue.delete()])),
    });
    throw new HttpsError("unavailable", "L'email d'invitation n'a pas pu être envoyé. Réessayez.");
  }
  await addEvent(docId, "sent", { ip, userAgent });
  return { ok: true };
});

/**
 * Emails a fresh signing link for a pending document (e.g. the first one went to spam).
 * Only the token hash is stored, so the old link cannot be resent: it is replaced and stops working.
 * The deadline is unchanged.
 */
export const resendInvitation = onCall({ secrets: [GMAIL_APP_PASSWORD] }, async (req) => {
  assertOwner(req);
  const { docId } = (req.data ?? {}) as { docId?: unknown };
  assertDocId(docId);
  const ref = docRef(docId);
  const token = generateToken();
  const tokenHash = hashToken(token);

  const { doc, previousHash } = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as DocRecord | undefined;
    if (!cur) throw new HttpsError("not-found", "Document introuvable.");
    if (cur.status !== "pending" || !cur.tokenHash) throw new HttpsError("failed-precondition", "Seul un document en attente peut être renvoyé.");
    if (!cur.expiresAt || Date.parse(cur.expiresAt) <= Date.now()) throw new HttpsError("failed-precondition", "Ce document a expiré.");
    tx.update(ref, { tokenHash });
    return { doc: cur, previousHash: cur.tokenHash };
  });

  try {
    await mailInvitation(docId, doc, token, doc.expiresAt!);
  } catch (e) {
    logger.error("invitation resend failed", { docId, error: String(e) });
    // Restore the previous link, unless something else changed the document meanwhile.
    await db().runTransaction(async (tx) => {
      const cur = (await tx.get(ref)).data() as DocRecord | undefined;
      if (cur?.status === "pending" && cur.tokenHash === tokenHash) tx.update(ref, { tokenHash: previousHash });
    });
    throw new HttpsError("unavailable", "L'email n'a pas pu être renvoyé. L'ancien lien reste valable. Réessayez.");
  }
  await addEvent(docId, "resent", clientInfo(req));
  return { ok: true };
});
