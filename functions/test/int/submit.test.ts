import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CallableRequest } from "firebase-functions/v2/https";
import * as finalizer from "../../src/finalize.js";
import { submitSignature } from "../../src/signer/submit.js";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { anonCaller, bucket, db, events, getDocData, outbox, ownerCaller, png, resetEmulators, seedDraft, sendAndGetToken, OWNER_EMAIL, SIGNER_EMAIL } from "./helpers.js";
import { makePdf, PNG_B64 } from "../fixtures/pdfs.js";
import { pageTexts } from "../fixtures/pdfText.js";

const submit = (token: string, over: object = {}) =>
  anonCaller()("submitSignature", { docId: "d1", token, values: { s1: png() }, consent: true, ...over });
const finalFiles = async () => (await bucket.getFiles({ prefix: "documents/d1/final" }))[0];
const finalExists = async () => (await finalFiles()).length > 0;
const finalBytes = async () => (await bucket.file((await getDocData()).finalPath!).download())[0];
/** PNG with a valid signature and IHDR but a broken body. */
const corruptPng = () => {
  const b = Buffer.from(PNG_B64, "base64");
  return { kind: "image", pngBase64: Buffer.concat([b.subarray(0, 33), Buffer.from("garbage-garbage-garbage")]).toString("base64") };
};
/** Valid-looking PNG header declaring 20000x20000 pixels. */
const hugePng = () => {
  const b = Buffer.from(PNG_B64, "base64");
  b.writeUInt32BE(20000, 16); b.writeUInt32BE(20000, 20);
  return { kind: "image", pngBase64: b.toString("base64") };
};

describe("submitSignature", () => {
  beforeEach(resetEmulators);

  it("rejects a link that expires during PDF generation and removes the uncommitted PDF", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    const buildFinal = finalizer.buildFinal;
    const build = vi.spyOn(finalizer, "buildFinal").mockImplementationOnce(async (...args) => {
      const result = await buildFinal(...args);
      await db.doc("documents/d1").update({ expiresAt: new Date(Date.now() - 1).toISOString() });
      return result;
    });
    try {
      await expect(submitSignature.run({
        data: { docId: "d1", token, values: { s1: png() }, consent: true },
        rawRequest: { headers: {} },
      } as unknown as CallableRequest)).rejects.toMatchObject({ code: "not-found" });
      expect((await getDocData()).status).toBe("pending");
      expect(await finalExists()).toBe(false);
      expect(await events()).not.toContain("signed");
    } finally {
      build.mockRestore();
    }
  });

  it("produces final.pdf with original page count + 1 and fills dates", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(submit(token)).resolves.toEqual({ ok: true });
    const d = await getDocData();
    expect(d.status).toBe("signed");
    expect(d.tokenHash).toBeUndefined();
    expect(d.signers[1].signedAt).toBeTruthy();
    expect(d.completedAt).toBeTruthy();
    const buf = await finalBytes();
    expect((await PDFDocument.load(buf)).getPageCount()).toBe(3);
    const texts = await pageTexts(new Uint8Array(buf));
    expect(texts[1]).toMatch(/\d{2}\/\d{2}\/\d{4}/); // signer date field on page 2
    expect(texts[2]).toContain(SIGNER_EMAIL);
  });

  it("finalSha256 matches stored final.pdf", async () => {
    await seedDraft();
    await submit(await sendAndGetToken(await ownerCaller()));
    const buf = await finalBytes();
    expect((await getDocData()).finalSha256).toBe(createHash("sha256").update(buf).digest("hex"));
  });

  it("both parties receive email with attachment and hash", async () => {
    await seedDraft();
    await submit(await sendAndGetToken(await ownerCaller()));
    const done = (await outbox()).find((m) => m.subject.startsWith("Document signé"))!;
    expect(done.to.sort()).toEqual([OWNER_EMAIL, SIGNER_EMAIL].sort());
    expect(done.attachments).toHaveLength(1);
    expect(done.text).toContain((await getDocData()).finalSha256);
  });

  it("two concurrent submits: exactly one fulfilled and one finalized event", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    const results = await Promise.allSettled([submit(token), submit(token)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await events()).filter((e) => e === "finalized")).toHaveLength(1);
    expect(await finalFiles()).toHaveLength(1); // the loser cleaned up its file
    await expect(submit(token)).rejects.toMatchObject({ code: "functions/not-found" });
  });

  it("corrupt PNG is rejected before anything is committed", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(submit(token, { values: { s1: corruptPng() } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
    expect((await getDocData()).status).toBe("pending");
    await expect(submit(token)).resolves.toEqual({ ok: true }); // the link still works
  });

  it("PNG declaring huge dimensions is rejected", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(submit(token, { values: { s1: hugePng() } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
    expect((await getDocData()).status).toBe("pending");
  });

  it("consent false rejected", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(submit(token, { consent: false })).rejects.toMatchObject({ code: "functions/invalid-argument" });
    expect((await getDocData()).status).toBe("pending");
  });

  it("missing signer value rejected", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(submit(token, { values: {} })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("tampered original → internal, no final.pdf, still pending", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await bucket.file("documents/d1/original.pdf").save(Buffer.from(await makePdf({ pages: 3 })), { contentType: "application/pdf" });
    await expect(submit(token)).rejects.toMatchObject({ code: "functions/internal" });
    expect(await finalExists()).toBe(false);
    expect((await getDocData()).status).toBe("pending");
  });
});
