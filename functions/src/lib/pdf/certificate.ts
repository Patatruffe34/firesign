import { rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { SignerInfo } from "../../shared/types.js";
import { embedUnicodeFont, loadPdfStrict, sanitizeText } from "./stamp.js";

export interface CertificateData {
  docId: string; title: string; originalSha256: string; sentAt: string; completedAt: string; signers: SignerInfo[];
}

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 50;
const MAX_W = A4[0] - 2 * MARGIN;

class Writer {
  y = A4[1] - MARGIN;
  constructor(private page: PDFPage, private font: PDFFont) {}

  line(text: string, size = 10, color = rgb(0.15, 0.15, 0.2), indent = 0) {
    for (const part of this.wrap(sanitizeText(text), size, MAX_W - indent)) {
      this.page.drawText(part, { x: MARGIN + indent, y: this.y, size, font: this.font, color });
      this.y -= size * 1.45;
    }
  }
  gap(h = 8) { this.y -= h; }
  rule() {
    this.page.drawLine({ start: { x: MARGIN, y: this.y + 4 }, end: { x: A4[0] - MARGIN, y: this.y + 4 }, thickness: 0.5, color: rgb(0.8, 0.8, 0.85) });
    this.gap(10);
  }
  private wrap(text: string, size: number, width: number): string[] {
    const lines: string[] = [];
    let cur = "";
    for (const word of text.split(" ")) {
      const next = cur ? `${cur} ${word}` : word;
      if (this.font.widthOfTextAtSize(next, size) <= width) { cur = next; continue; }
      if (cur) lines.push(cur);
      cur = word;
      while (this.font.widthOfTextAtSize(cur, size) > width) { // hard-break very long tokens
        let i = cur.length;
        while (i > 1 && this.font.widthOfTextAtSize(cur.slice(0, i), size) > width) i--;
        lines.push(cur.slice(0, i));
        cur = cur.slice(i);
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }
}

const label = (s: SignerInfo) => (s.role === "owner" ? "Émetteur et signataire 1" : "Signataire 2");

export async function appendCertificate(pdf: Uint8Array, data: CertificateData): Promise<Uint8Array> {
  const doc = await loadPdfStrict(pdf);
  const font = await embedUnicodeFont(doc);
  const w = new Writer(doc.addPage(A4), font);
  const grey = rgb(0.4, 0.4, 0.45);

  w.line("Certificat de signature électronique", 18, rgb(0.1, 0.1, 0.3));
  w.line("Signature électronique simple (règlement eIDAS n° 910/2014)", 10, grey);
  w.gap(10); w.rule();

  w.line(`Document : ${data.title}`, 11);
  w.line(`Identifiant : ${data.docId}`);
  w.line(`Envoyé pour signature le : ${data.sentAt} (UTC)`);
  w.line(`Signatures complétées le : ${data.completedAt} (UTC)`);
  w.gap(4);
  w.line("Empreinte SHA-256 du document d'origine :", 10, grey);
  w.line(data.originalSha256, 9);
  w.gap(6); w.rule();

  for (const s of data.signers) {
    w.line(label(s), 12, rgb(0.1, 0.1, 0.3));
    w.line(`Nom : ${s.name}`, 10, undefined, 10);
    w.line(`Email : ${s.email}`, 10, undefined, 10);
    if (s.openedAt) w.line(`Lien ouvert le : ${s.openedAt} (UTC)`, 10, undefined, 10);
    w.line(`Signé le : ${s.signedAt ?? "—"} (UTC)`, 10, undefined, 10);
    w.line(`Adresse IP : ${s.ip ?? "inconnue"}`, 10, undefined, 10);
    w.line(`Navigateur : ${(s.userAgent ?? "inconnu").slice(0, 120)}`, 8, grey, 10);
    w.gap(8);
  }

  w.rule();
  w.line("L'empreinte SHA-256 du PDF final figure dans l'email de confirmation envoyé aux signataires.", 9, grey);
  w.line("Le signataire 2 a été authentifié par un lien unique envoyé à son adresse email.", 9, grey);
  return doc.save();
}
