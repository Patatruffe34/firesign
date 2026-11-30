import { beforeEach, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { anonCaller, db, events, getDocData, outbox, ownerCaller, resetEmulators, seedDraft, sendAndGetToken, OWNER_EMAIL } from "./helpers.js";

const NOT_VALID = "Ce lien n'est plus valide.";
async function expectInvalid(p: Promise<unknown>) {
  await expect(p).rejects.toMatchObject({ code: "functions/not-found" });
  await expect(p).rejects.toThrow(NOT_VALID);
}

describe("getSigningSession", () => {
  beforeEach(resetEmulators);

  it("returns preview pdf and signer fields", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    const s = await anonCaller()<{ title: string; ownerName: string; signerName: string; fields: { role: string }[]; pdfBase64: string }>("getSigningSession", { docId: "d1", token });
    expect(s.title).toBe("Contrat");
    expect(s.ownerName).toBe("Owner Name");
    expect(s.signerName).toBe("Bob Signer");
    expect(s.fields.length).toBe(2);
    expect(s.fields.every((f) => f.role === "signer")).toBe(true);
    const pdf = await PDFDocument.load(Buffer.from(s.pdfBase64, "base64"));
    expect(pdf.getPageCount()).toBe(2);
  });

  it("records openedAt only once", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await anonCaller()("getSigningSession", { docId: "d1", token });
    const first = (await getDocData()).signers[1].openedAt;
    await anonCaller()("getSigningSession", { docId: "d1", token });
    expect(first).toBeTruthy();
    expect((await getDocData()).signers[1].openedAt).toBe(first);
    expect((await events()).filter((e) => e === "opened")).toHaveLength(1);
  });

  it("wrong token → not-found", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expectInvalid(anonCaller()("getSigningSession", { docId: "d1", token: token.slice(0, -1) + (token.endsWith("A") ? "B" : "A") }));
    await expectInvalid(anonCaller()("getSigningSession", { docId: "d1", token: 42 }));
  });

  it("unknown docId → not-found with same message", async () => {
    await expectInvalid(anonCaller()("getSigningSession", { docId: "nope", token: "x".repeat(43) }));
    await expectInvalid(anonCaller()("getSigningSession", { docId: "../evil", token: "x".repeat(43) }));
  });

  it("expired doc → not-found and status becomes expired", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await db.doc("documents/d1").update({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    await expectInvalid(anonCaller()("getSigningSession", { docId: "d1", token }));
    expect((await getDocData()).status).toBe("expired");
  });

  it("cancelled doc → not-found", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await db.doc("documents/d1").update({ status: "cancelled" });
    await expectInvalid(anonCaller()("getSigningSession", { docId: "d1", token }));
  });
});

describe("declineDocument", () => {
  beforeEach(resetEmulators);

  it("sets status, notifies owner, token no longer works", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(anonCaller()("declineDocument", { docId: "d1", token, reason: "  Pas d'accord <b>  " })).resolves.toEqual({ ok: true });
    const d = await getDocData();
    expect(d.status).toBe("declined");
    expect(d.declineReason).toBe("Pas d'accord <b>");
    expect(d.tokenHash).toBeUndefined();
    const mail = (await outbox()).find((m) => m.to.includes(OWNER_EMAIL))!;
    expect(mail.subject).toContain("a refusé");
    expect(await events()).toContain("declined");
    await expectInvalid(anonCaller()("getSigningSession", { docId: "d1", token }));
  });

  it("rejects reason over 500 chars", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await expect(anonCaller()("declineDocument", { docId: "d1", token, reason: "x".repeat(501) })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });
});
