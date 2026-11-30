import { describe, it, expect } from "vitest";
import { PDFDocument, PDFName, PDFDict, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { readFileSync } from "node:fs";
import { stampFields, loadPdfStrict, placement, InvalidPdfError } from "../../src/lib/pdf/stamp.js";
import { makePdf, makeEncryptedPdf, PNG_B64 } from "../fixtures/pdfs.js";
import type { Field } from "../../src/shared/types.js";
import { pageTexts } from "../fixtures/pdfText.js";

const sig: Field = { id: "f1", page: 1, x: 100, y: 100, width: 200, height: 50, type: "signature", role: "owner" };
const txt: Field = { id: "f2", page: 1, x: 100, y: 200, width: 150, height: 20, type: "text", role: "signer" };

async function xobjectCount(bytes: Uint8Array, pageIndex = 0) {
  const doc = await PDFDocument.load(bytes);
  const res = doc.getPage(pageIndex).node.Resources();
  const xo = res?.lookupMaybe(PDFName.of("XObject"), (await import("pdf-lib")).PDFDict);
  return xo ? xo.keys().length : 0;
}

describe("placement", () => {
  it("centers content preserving ratio on unrotated page", () => {
    // 400x100 content into 200x50 box -> 200x50, anchored at box origin
    expect(placement(sig, 0, 400, 100)).toEqual({ x: 100, y: 100, width: 200, height: 50, rotate: 0 });
    // 100x100 into 200x50 -> 50x50 centered horizontally
    expect(placement(sig, 0, 100, 100)).toEqual({ x: 175, y: 100, width: 50, height: 50, rotate: 0 });
  });
  it("uses absolute user-space coords (MediaBox offset already included)", () => {
    const f = { ...sig, x: 60, y: 60 };
    expect(placement(f, 0, 400, 100)).toMatchObject({ x: 60, y: 60 });
  });
  it("rotation 90: content rotated 90 and kept inside the box", () => {
    // displayed box is 50 wide x 200 tall; 100x100 content -> 50x50
    const p = placement(sig, 90, 100, 100);
    expect(p.rotate).toBe(90);
    expect(p.width).toBe(50);
    // with 90° CCW rotation the content spans x in [p.x - h, p.x], y in [p.y, p.y + w]
    expect(p.x - p.height).toBeGreaterThanOrEqual(100);
    expect(p.x).toBeLessThanOrEqual(300);
    expect(p.y).toBeGreaterThanOrEqual(100);
    expect(p.y + p.width).toBeLessThanOrEqual(150);
  });
});

describe("stampFields", () => {
  it("stamps png inside field box", async () => {
    const out = await stampFields(await makePdf(), [sig], { f1: { kind: "image", pngBase64: PNG_B64 } });
    expect(await xobjectCount(out)).toBe(1);
  });
  it("stamps unicode text without throwing", async () => {
    const out = await stampFields(await makePdf(), [txt], { f2: { kind: "text", text: "Zoë Łukasz 王 🙂" } });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
  it("page with Rotate 90 is stamped and keeps page count", async () => {
    const out = await stampFields(await makePdf({ pages: 2, rotate: 90 }), [sig, { ...txt, page: 2 }], {
      f1: { kind: "image", pngBase64: PNG_B64 }, f2: { kind: "text", text: "Bonjour" },
    });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
  });
  it("mediabox offset page is stamped", async () => {
    const out = await stampFields(await makePdf({ mediaBox: [50, 50, 595, 842] }), [{ ...sig, x: 60, y: 60 }], { f1: { kind: "image", pngBase64: PNG_B64 } });
    expect(await xobjectCount(out)).toBe(1);
  });
  it("encrypted pdf rejected with InvalidPdfError", async () => {
    const enc = await makeEncryptedPdf();
    // the fixture must really be an encrypted (not corrupted) PDF
    expect((await PDFDocument.load(enc, { ignoreEncryption: true })).isEncrypted).toBe(true);
    await expect(loadPdfStrict(enc)).rejects.toBeInstanceOf(InvalidPdfError);
  });
  it("garbage rejected with InvalidPdfError", async () => {
    await expect(loadPdfStrict(new TextEncoder().encode("not a pdf"))).rejects.toBeInstanceOf(InvalidPdfError);
  });
  it("keeps every glyph of stamped text (no lossy font subsetting)", async () => {
    const out = await stampFields(await makePdf(), [txt, { ...txt, id: "f3", y: 300 }], {
      f2: { kind: "text", text: "29/11/2026" }, f3: { kind: "text", text: "Zoë Łukasz 0123456789" },
    });
    const text = (await pageTexts(out))[0];
    expect(text).toContain("29/11/2026");
    expect(text).toContain("Zoë Łukasz 0123456789");
  });
  it("embeds the whole font: pdf-lib subsetting drops glyph outlines (digits rendered blank)", async () => {
    const out = await PDFDocument.load(await stampFields(await makePdf(), [txt], { f2: { kind: "text", text: "29/11/2026" } }));
    const ttf = readFileSync(new URL("../../src/lib/fonts/NotoSans-Regular.ttf", import.meta.url));
    const programs = out.context.enumerateIndirectObjects()
      .map(([, o]) => o).filter((o): o is PDFDict => o instanceof PDFDict && o.has(PDFName.of("FontFile2")))
      .map((d) => decodePDFRawStream(d.lookup(PDFName.of("FontFile2")) as PDFRawStream).decode());
    expect(programs).toHaveLength(1);
    expect(programs[0].length).toBe(ttf.length);
  });
  it("missing value throws", async () => {
    await expect(stampFields(await makePdf(), [sig], {})).rejects.toThrow("missing value for field f1");
  });
  it("field on non-existent page throws", async () => {
    await expect(stampFields(await makePdf(), [{ ...sig, page: 3 }], { f1: { kind: "image", pngBase64: PNG_B64 } })).rejects.toThrow();
  });
});
