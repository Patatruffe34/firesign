import { describe, it, expect } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument } from "pdf-lib";
import { screenRectToPdf, pdfRectToScreen } from "./coords";
import type { Field } from "@shared/types";

/** A real pdf.js viewport for a one-page PDF with the given MediaBox. */
async function viewportFor(scale: number, rotation = 0, box: [number, number, number, number] = [0, 0, 595, 842]) {
  const d = await PDFDocument.create();
  d.addPage([595, 842]).setMediaBox(box[0], box[1], box[2] - box[0], box[3] - box[1]);
  const pdf = await getDocument({ data: await d.save() }).promise;
  return (await pdf.getPage(1)).getViewport({ scale, rotation });
}

describe("coords", () => {
  it("maps top-left screen rect on unrotated A4 at scale 1.5", async () => {
    expect(screenRectToPdf({ left: 0, top: 0, width: 150, height: 75 }, await viewportFor(1.5))).toEqual({ x: 0, y: 792, width: 100, height: 50 });
  });

  it("round trip pdf→screen→pdf is identity with rotation 90", async () => {
    const f: Field = { id: "a", page: 1, x: 100, y: 200, width: 120, height: 40, type: "signature", role: "owner" };
    const v = await viewportFor(1.25, 90);
    const back = screenRectToPdf(pdfRectToScreen(f, v), v);
    expect(back.x).toBeCloseTo(100); expect(back.y).toBeCloseTo(200);
    expect(back.width).toBeCloseTo(120); expect(back.height).toBeCloseTo(40);
  });

  it("rotation 90 swaps displayed width and height", async () => {
    const f: Field = { id: "a", page: 1, x: 100, y: 200, width: 120, height: 40, type: "signature", role: "owner" };
    const s = pdfRectToScreen(f, await viewportFor(1, 90));
    expect(s.width).toBeCloseTo(40); expect(s.height).toBeCloseTo(120);
  });

  it("includes the MediaBox origin offset", async () => {
    expect(screenRectToPdf({ left: 0, top: 0, width: 10, height: 10 }, await viewportFor(1, 0, [50, 50, 645, 892]))).toEqual({ x: 50, y: 882, width: 10, height: 10 });
  });
});
