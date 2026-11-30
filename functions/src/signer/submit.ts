import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { FieldValue as FsFieldValue } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";
import { finalPath } from "../shared/config.js";
import type { DocRecord, SignerInfo } from "../shared/types.js";
import { GMAIL_APP_PASSWORD } from "../params.js";
import { bucket, db, writeFile } from "../lib/docs.js";
import { clientInfo } from "../lib/clientInfo.js";
import { checkImages, validateValues } from "../lib/values.js";
import { buildFinal, readVerifiedOriginal } from "../finalize.js";
import { getMailer } from "../lib/mail/mailer.js";
import { completedEmail } from "../lib/mail/templates.js";
import { invalidLink, resolveSigner, signingAllowed } from "./session.js";
import { limitPublicSigningRequests, limitSigningDocument } from "../lib/rateLimit.js";

/**
 * Everything that can fail (validation, PNG decoding, original integrity, PDF generation, upload)
 * happens before the transaction that marks the document signed, so a failure leaves it pending
 * and the link still usable. Only the email is sent after the commit.
 */
export const submitSignature = onCall({ secrets: [GMAIL_APP_PASSWORD], memory: "1GiB", timeoutSeconds: 120, invoker: "public" }, async (req) => {
  const { docId, token, values, consent } = (req.data ?? {}) as { docId?: unknown; token?: unknown; values?: unknown; consent?: unknown };
  if (consent !== true) throw new HttpsError("invalid-argument", "Vous devez accepter de signer le document.");
  await limitPublicSigningRequests();
  const { ref, doc } = await resolveSigner(docId, token);
  await limitSigningDocument(ref.id, "submit");
  const signerValues = validateValues(doc.fields, "signer", values);
  await checkImages(signerValues);
  const original = await readVerifiedOriginal(ref.id, doc);

  const completedAt = new Date().toISOString();
  const { ip, userAgent } = clientInfo(req);
  const allValues = { ...(doc.values ?? {}), ...signerValues };
  const signers: [SignerInfo, SignerInfo] = [doc.signers[0], { ...doc.signers[1], signedAt: completedAt, ip, userAgent }];
  const final = await buildFinal(ref.id, doc, original, allValues, signers, completedAt);
  const path = finalPath(ref.id, randomBytes(6).toString("hex"));
  await writeFile(path, final.pdf);

  try {
    await db().runTransaction(async (tx) => {
      const cur = (await tx.get(ref)).data() as DocRecord | undefined;
      if (!signingAllowed(cur, token as string)) throw invalidLink();
      tx.update(ref, {
        status: "signed", values: allValues, signers, tokenHash: FsFieldValue.delete(),
        finalPath: path, finalSha256: final.sha256, completedAt,
      });
      tx.set(ref.collection("events").doc(), { type: "signed", at: completedAt, ip, userAgent });
      tx.set(ref.collection("events").doc(), { type: "finalized", at: completedAt, finalSha256: final.sha256 });
    });
  } catch (e) {
    await bucket().file(path).delete().catch(() => undefined); // lost a race or failed: drop our file
    throw e;
  }
  try {
    await getMailer().send({
      to: [doc.signers[0].email, doc.signers[1].email], fromName: doc.signers[0].name,
      ...completedEmail({ title: doc.title, finalSha256: final.sha256, pdf: Buffer.from(final.pdf) }),
    });
  } catch (e) {
    // The signed PDF is stored and downloadable from the dashboard; don't fail the signer's request.
    logger.error("completion email failed", { docId: ref.id, error: String(e) });
  }
  return { ok: true };
});
