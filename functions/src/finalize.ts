import { HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import type { DocRecord, FieldValue, SignerInfo } from "./shared/types.js";
import { readFile } from "./lib/docs.js";
import { sha256Hex } from "./lib/crypto.js";
import { stampFields } from "./lib/pdf/stamp.js";
import { appendCertificate } from "./lib/pdf/certificate.js";
import { withDates } from "./lib/values.js";

/** Reads the original and checks it is the one that was sent; throws `internal` otherwise. */
export async function readVerifiedOriginal(docId: string, doc: DocRecord): Promise<Uint8Array> {
  const pdf = await readFile(doc.originalPath);
  if (!doc.originalSha256 || sha256Hex(pdf) !== doc.originalSha256) {
    logger.error("original PDF hash mismatch", { docId });
    throw new HttpsError("internal", "Le document d'origine a été modifié. Signature impossible.");
  }
  return pdf;
}

/** Builds the final signed PDF (stamped fields + certificate page) entirely in memory. */
export async function buildFinal(docId: string, doc: DocRecord, original: Uint8Array, values: Record<string, FieldValue>, signers: SignerInfo[], completedAt: string) {
  const all = withDates(doc.fields, values, signers);
  const stamped = await stampFields(original, doc.fields, all);
  const pdf = await appendCertificate(stamped, {
    docId, title: doc.title, originalSha256: doc.originalSha256!, sentAt: doc.sentAt!, completedAt, signers,
  });
  return { pdf, sha256: sha256Hex(pdf) };
}
