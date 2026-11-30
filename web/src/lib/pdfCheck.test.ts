import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { checkPdf } from "./pdfCheck";

async function pdfBytes(): Promise<Uint8Array> {
  const d = await PDFDocument.create(); d.addPage(); d.addPage();
  return d.save();
}
const file = (bytes: BlobPart, name = "a.pdf") => new File([bytes], name, { type: "application/pdf" });

describe("checkPdf", () => {
  it("accepts a valid pdf and counts pages", async () => {
    expect(await checkPdf(file(await pdfBytes() as BlobPart))).toEqual({ ok: true, pageCount: 2 });
  });
  it("rejects 11 MB file", async () => {
    expect(await checkPdf(file(new Uint8Array(11 * 1024 * 1024)))).toEqual({ ok: false, reason: "Fichier trop volumineux (10 Mo max)" });
  });
  it("rejects encrypted pdf", async () => {
    const d = await PDFDocument.create(); d.addPage();
    const s = new TextDecoder("latin1").decode(await d.save({ useObjectStreams: false }));
    expect(s).toContain("trailer\n<<");
    const bytes = Uint8Array.from(s.replace("trailer\n<<", "trailer\n<<\n/Encrypt << /Filter /Standard /V 1 /R 2 /O <00> /U <00> /P -4 >>"), (c) => c.charCodeAt(0));
    expect(await checkPdf(file(bytes))).toEqual({ ok: false, reason: "PDF protégé par mot de passe" });
  });
  it("rejects text file", async () => {
    expect(await checkPdf(file("hello", "a.txt"))).toEqual({ ok: false, reason: "Fichier PDF illisible" });
  });
});
