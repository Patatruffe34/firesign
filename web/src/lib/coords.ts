import type { Field } from "@shared/types";

/** The subset of pdf.js PageViewport used here. */
export interface ViewportLike {
  width: number; height: number;
  convertToPdfPoint(x: number, y: number): number[];
  convertToViewportPoint(x: number, y: number): number[];
}
export interface ScreenRect { left: number; top: number; width: number; height: number }
export interface PdfRect { x: number; y: number; width: number; height: number }

const r = (n: number) => Math.round(n * 1000) / 1000 || 0; // also turns -0 into 0

/** Screen rect (CSS px, relative to the rendered page) → absolute PDF user-space rect (bottom-left origin). Handles rotation and MediaBox offset. */
export function screenRectToPdf(s: ScreenRect, vp: ViewportLike): PdfRect {
  const [x1, y1] = vp.convertToPdfPoint(s.left, s.top);
  const [x2, y2] = vp.convertToPdfPoint(s.left + s.width, s.top + s.height);
  return { x: r(Math.min(x1, x2)), y: r(Math.min(y1, y2)), width: r(Math.abs(x2 - x1)), height: r(Math.abs(y2 - y1)) };
}

export function pdfRectToScreen(f: PdfRect, vp: ViewportLike): ScreenRect {
  const [a1, b1] = vp.convertToViewportPoint(f.x, f.y);
  const [a2, b2] = vp.convertToViewportPoint(f.x + f.width, f.y + f.height);
  return { left: Math.min(a1, a2), top: Math.min(b1, b2), width: Math.abs(a2 - a1), height: Math.abs(b2 - b1) };
}

export const toField = (f: Field, rect: PdfRect): Field => ({ ...f, ...rect });
