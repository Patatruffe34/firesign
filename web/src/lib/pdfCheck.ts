import { PDFDocument } from "pdf-lib";
import { MAX_PDF_BYTES } from "@shared/config";

export type PdfCheck = { ok: true; pageCount: number } | { ok: false; reason: string };

export async function checkPdf(file: File): Promise<PdfCheck> {
  if (file.size > MAX_PDF_BYTES) return { ok: false, reason: "Fichier trop volumineux (10 Mo max)" };
  try {
    const doc = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { ignoreEncryption: false, updateMetadata: false });
    if (doc.isEncrypted) return { ok: false, reason: "PDF protégé par mot de passe" };
    const pageCount = doc.getPageCount();
    return pageCount > 0 ? { ok: true, pageCount } : { ok: false, reason: "Fichier PDF illisible" };
  } catch (e) {
    // pdf-lib throws a plain Error ("…is encrypted…") rather than its EncryptedPDFError class
    return { ok: false, reason: /encrypted/i.test(String((e as Error)?.message)) ? "PDF protégé par mot de passe" : "Fichier PDF illisible" };
  }
}
