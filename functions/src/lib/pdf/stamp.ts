import { readFileSync } from "node:fs";
import { PDFDocument, degrees, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Field, FieldValue } from "../../shared/types.js";

export class InvalidPdfError extends Error {
  constructor(message = "PDF illisible ou protégé") { super(message); this.name = "InvalidPdfError"; }
}

let fontBytes: Uint8Array | undefined;
let glyphFont: { hasGlyphForCodePoint(cp: number): boolean } | undefined;
export function unicodeFont() {
  fontBytes ??= readFileSync(new URL("../fonts/NotoSans-Regular.ttf", import.meta.url));
  glyphFont ??= (fontkit as unknown as { create(b: Uint8Array): typeof glyphFont }).create(fontBytes);
  return { bytes: fontBytes, glyphs: glyphFont! };
}

/** Replaces characters the embedded font cannot render with "?". */
export function sanitizeText(text: string): string {
  const { glyphs } = unicodeFont();
  return Array.from(text.replace(/[\r\n\t]+/g, " "))
    .map((ch) => (glyphs.hasGlyphForCodePoint(ch.codePointAt(0)!) ? ch : "?"))
    .join("");
}

export async function embedUnicodeFont(doc: PDFDocument): Promise<PDFFont> {
  doc.registerFontkit(fontkit);
  // Full embed: pdf-lib + fontkit subsetting loses glyph outlines (e.g. digits render blank).
  return doc.embedFont(unicodeFont().bytes, { subset: false });
}

export async function loadPdfStrict(pdf: Uint8Array): Promise<PDFDocument> {
  try {
    const doc = await PDFDocument.load(pdf, { ignoreEncryption: false, updateMetadata: false });
    if (doc.isEncrypted || doc.getPageCount() === 0) throw new InvalidPdfError();
    return doc;
  } catch (e) {
    if (e instanceof InvalidPdfError) throw e;
    throw new InvalidPdfError();
  }
}

type Rot = 0 | 90 | 180 | 270;
const COS: Record<Rot, number> = { 0: 1, 90: 0, 180: -1, 270: 0 };
const SIN: Record<Rot, number> = { 0: 0, 90: 1, 180: 0, 270: -1 };

function normRot(r: number): Rot {
  const n = ((Math.round(r / 90) * 90) % 360 + 360) % 360;
  return n as Rot;
}

/** Box size as seen on screen once the page rotation is applied. */
function displayedSize(field: Field, rot: Rot) {
  return rot === 90 || rot === 270 ? { w: field.height, h: field.width } : { w: field.width, h: field.height };
}

/** Anchor (bottom-left in content space) so that content of size iw×ih, rotated by `rot`, is centered in the field. */
function anchor(field: Field, rot: Rot, iw: number, ih: number) {
  const cx = field.x + field.width / 2;
  const cy = field.y + field.height / 2;
  const hx = iw / 2, hy = ih / 2;
  return { x: cx - (hx * COS[rot] - hy * SIN[rot]), y: cy - (hx * SIN[rot] + hy * COS[rot]) };
}

/**
 * Where to draw content of intrinsic size cw×ch in a field so it fits (ratio kept),
 * is centered, and appears upright on a page displayed with /Rotate `pageRotation`.
 * Field coordinates are absolute user-space points (MediaBox offset already included).
 */
export function placement(field: Field, pageRotation: number, cw: number, ch: number) {
  const rot = normRot(pageRotation);
  const d = displayedSize(field, rot);
  const scale = Math.min(d.w / cw, d.h / ch);
  const width = cw * scale, height = ch * scale;
  return { ...anchor(field, rot, width, height), width, height, rotate: rot as number };
}

function drawText(page: PDFPage, field: Field, font: PDFFont, raw: string) {
  const rot = normRot(page.getRotation().angle);
  const d = displayedSize(field, rot);
  let text = sanitizeText(raw);
  let size = Math.min(12, d.h * 0.7);
  while (size > 6 && font.widthOfTextAtSize(text, size) > d.w) size -= 0.5;
  if (font.widthOfTextAtSize(text, size) > d.w) {
    while (text.length > 1 && font.widthOfTextAtSize(text + "…", size) > d.w) text = text.slice(0, -1);
    text += "…";
  }
  const tw = font.widthOfTextAtSize(text, size);
  const a = anchor(field, rot, tw, size);
  // lift the baseline so descenders stay inside the box (in the rotated "up" direction)
  const lift = size * 0.22;
  page.drawText(text, { x: a.x - lift * SIN[rot], y: a.y + lift * COS[rot], size, font, rotate: degrees(rot) });
}

export async function stampFields(pdf: Uint8Array, fields: Field[], values: Record<string, FieldValue>): Promise<Uint8Array> {
  const doc = await loadPdfStrict(pdf);
  let font: PDFFont | undefined;
  for (const field of fields) {
    const value = values[field.id];
    if (!value) throw new Error(`missing value for field ${field.id}`);
    const page = doc.getPage(field.page - 1); // throws on an out-of-range page
    if (value.kind === "image") {
      const img = await doc.embedPng(Buffer.from(value.pngBase64, "base64"));
      const p = placement(field, page.getRotation().angle, img.width, img.height);
      page.drawImage(img, { x: p.x, y: p.y, width: p.width, height: p.height, rotate: degrees(p.rotate) });
    } else {
      font ??= await embedUnicodeFont(doc);
      drawText(page, field, font, value.text);
    }
  }
  return doc.save();
}
