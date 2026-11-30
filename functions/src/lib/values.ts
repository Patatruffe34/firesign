import { HttpsError } from "firebase-functions/v2/https";
import { PDFDocument } from "pdf-lib";
import { MAX_PNG_BYTES, MAX_PNG_PIXELS, MAX_TEXT_LENGTH } from "../shared/config.js";
import type { Field, FieldValue, Role, SignerInfo } from "../shared/types.js";
import { frDate } from "./mail/templates.js";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const bad = (msg: string) => new HttpsError("invalid-argument", msg);

/**
 * Checks that `values` provides exactly one valid value for every non-date field of `role`.
 * Returns only those values (anything else the client sent is dropped).
 */
export function validateValues(fields: Field[], role: Role, values: unknown): Record<string, FieldValue> {
  if (!values || typeof values !== "object") throw bad("Valeurs manquantes.");
  const input = values as Record<string, unknown>;
  const out: Record<string, FieldValue> = {};
  for (const f of fields.filter((f) => f.role === role && f.type !== "date")) {
    const v = input[f.id] as FieldValue | undefined;
    if (!v) throw bad("Tous les champs doivent être remplis.");
    if (f.type === "signature") {
      if (v.kind !== "image" || typeof v.pngBase64 !== "string") throw bad("Signature invalide.");
      const buf = Buffer.from(v.pngBase64, "base64");
      if (buf.length > MAX_PNG_BYTES || !buf.subarray(0, 8).equals(PNG_MAGIC)) throw bad("Signature invalide.");
      out[f.id] = { kind: "image", pngBase64: v.pngBase64 };
    } else {
      if (v.kind !== "text" || typeof v.text !== "string") throw bad("Texte invalide.");
      const text = v.text.trim();
      if (!text || text.length > MAX_TEXT_LENGTH) throw bad(`Texte vide ou trop long (${MAX_TEXT_LENGTH} caractères max).`);
      out[f.id] = { kind: "text", text };
    }
  }
  return out;
}

/**
 * Fully decodes every image value (as finalization will) so a corrupt or oversized PNG is
 * rejected before anything is committed. Dimensions are checked from the IHDR first so a tiny
 * file declaring a huge canvas is never decoded.
 */
export async function checkImages(values: Record<string, FieldValue>): Promise<void> {
  for (const v of Object.values(values)) {
    if (v.kind !== "image") continue;
    const buf = Buffer.from(v.pngBase64, "base64");
    if (buf.length < 24) throw bad("Signature invalide.");
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    if (!w || !h || w * h > MAX_PNG_PIXELS) throw bad("Signature invalide.");
    try { await (await PDFDocument.create()).embedPng(buf); }
    catch { throw bad("Signature invalide."); }
  }
}

/** Adds the date fields' values from each role's signing date. Roles that have not signed yet get nothing. */
export function withDates(fields: Field[], values: Record<string, FieldValue>, signers: SignerInfo[]): Record<string, FieldValue> {
  const out = { ...values };
  for (const f of fields.filter((f) => f.type === "date")) {
    const signedAt = signers.find((s) => s.role === f.role)?.signedAt;
    if (signedAt) out[f.id] = { kind: "text", text: frDate(signedAt) };
  }
  return out;
}

export const fieldsOf = (fields: Field[], roles: Role[], values: Record<string, FieldValue>) =>
  fields.filter((f) => roles.includes(f.role) && values[f.id]);
