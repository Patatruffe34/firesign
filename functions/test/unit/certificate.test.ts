import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { appendCertificate, type CertificateData } from "../../src/lib/pdf/certificate.js";
import { makePdf } from "../fixtures/pdfs.js";
import { pageTexts } from "../fixtures/pdfText.js";

const data = (title = "Contrat de prestation"): CertificateData => ({
  docId: "doc123", title,
  originalSha256: "a".repeat(64),
  sentAt: "2026-11-29T10:00:00.000Z", completedAt: "2026-11-29T12:00:00.000Z",
  signers: [
    { role: "owner", name: "Owner Name", email: "owner@example.test", signedAt: "2026-11-29T10:00:00.000Z", ip: "1.1.1.1", userAgent: "UA-owner" },
    { role: "signer", name: "Zoë Signer", email: "signer@example.test", openedAt: "2026-11-29T11:00:00.000Z", signedAt: "2026-11-29T12:00:00.000Z", ip: "2.2.2.2", userAgent: "UA-signer ".repeat(30) },
  ],
});

describe("appendCertificate", () => {
  it("adds exactly one page", async () => {
    const out = await appendCertificate(await makePdf({ pages: 2 }), data());
    expect((await PDFDocument.load(out)).getPageCount()).toBe(3);
  });
  it("contains hash, emails, IPs and eIDAS mention", async () => {
    const texts = await pageTexts(await appendCertificate(await makePdf(), data()));
    const cert = texts.at(-1)!.replace(/\s+/g, " ");
    for (const s of ["a".repeat(64), "owner@example.test", "signer@example.test", "1.1.1.1", "2.2.2.2", "eIDAS", "doc123", "Zoë Signer"]) {
      expect(cert).toContain(s);
    }
  });
  it("title with emoji and CJK does not throw", async () => {
    await expect(appendCertificate(await makePdf(), data("合同 🙂 Łódź"))).resolves.toBeInstanceOf(Uint8Array);
  });
});
