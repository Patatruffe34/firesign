import { PDFDocument, degrees } from "pdf-lib";

// 1x1 red PNG
export const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

export async function makePdf(opts: { pages?: number; rotate?: number; mediaBox?: [number, number, number, number] } = {}) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < (opts.pages ?? 1); i++) {
    const page = doc.addPage([595, 842]);
    if (opts.mediaBox) page.setMediaBox(...opts.mediaBox);
    if (opts.rotate) page.setRotation(degrees(opts.rotate));
    page.drawText(`Page ${i + 1}`, { x: 50, y: 800 });
  }
  return doc.save();
}

export async function makeEncryptedPdf(): Promise<Uint8Array> {
  // Classic trailer (no object streams) + an /Encrypt entry: pdf-lib then reports the file as encrypted.
  const doc = await PDFDocument.create();
  doc.addPage();
  const base = Buffer.from(await doc.save({ useObjectStreams: false })).toString("latin1");
  if (!base.includes("trailer\n<<")) throw new Error("fixture: unexpected trailer layout");
  return new Uint8Array(Buffer.from(base.replace("trailer\n<<", "trailer\n<<\n/Encrypt << /Filter /Standard /V 1 /R 2 /O <00> /U <00> /P -4 >>"), "latin1"));
}
