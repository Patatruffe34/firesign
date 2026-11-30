// Generates e2e/fixtures/contrat.pdf: page 1 portrait, page 2 displayed rotated 90°.
import { writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.TimesRoman);
const p1 = doc.addPage([595, 842]);
p1.drawText("CONTRAT DE PRESTATION", { x: 60, y: 770, size: 20, font });
for (let i = 0; i < 18; i++) p1.drawText("Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.", { x: 60, y: 720 - i * 18, size: 11, font, color: rgb(.3, .3, .3) });
p1.drawText("Le prestataire", { x: 60, y: 200, size: 11, font }); p1.drawLine({ start: { x: 60, y: 140 }, end: { x: 250, y: 140 }, thickness: .5 });
p1.drawText("Le client", { x: 340, y: 200, size: 11, font }); p1.drawLine({ start: { x: 340, y: 140 }, end: { x: 530, y: 140 }, thickness: .5 });
const p2 = doc.addPage([595, 842]);
p2.setRotation(degrees(90));
p2.drawText("ANNEXE (page tournée)", { x: 60, y: 770, size: 16, font });
writeFileSync(new URL("./fixtures/contrat.pdf", import.meta.url), await doc.save());
console.log("ok");
