import { beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { anonCaller, db, getDocData, outbox, ownerCaller, png, resetEmulators, seedDraft, sendAndGetToken, sigField, SIGNER_EMAIL, strangerCaller, events } from "./helpers.js";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

describe("sendDocument", () => {
  beforeEach(resetEmulators);

  it("sends invitation to signer and sets pending", async () => {
    const { bytes } = await seedDraft();
    const owner = await ownerCaller();
    await expect(owner("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).resolves.toEqual({ ok: true });
    const mails = await outbox();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual([SIGNER_EMAIL]);
    expect(mails[0].text).toMatch(/\/s\/d1#t=[A-Za-z0-9_-]{43}/);
    const d = await getDocData();
    expect(d.status).toBe("pending");
    expect(d.originalSha256).toBe(sha(bytes));
    expect(d.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(d.signers[0].signedAt).toBeTruthy();
    expect(d.signers[0].ip).toBeTruthy();
    expect(new Date(d.expiresAt!).getTime() - new Date(d.sentAt!).getTime()).toBe(30 * 24 * 3600 * 1000);
    expect(d.values?.o1).toEqual(png());
    expect(await events()).toContain("sent");
  });

  it("rejects user without owner claim", async () => {
    await seedDraft();
    await expect((await strangerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(anonCaller()("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("rejects when no signer signature field", async () => {
    await seedDraft("d1", { fields: [sigField("o1", "owner")] });
    await expect((await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("rejects missing owner value", async () => {
    await seedDraft();
    await expect((await ownerCaller())("sendDocument", { docId: "d1", ownerValues: {} })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("rejects non-png image value", async () => {
    await seedDraft();
    const bad = { kind: "image", pngBase64: Buffer.from("not a png").toString("base64") };
    await expect((await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: bad } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("rejects field on a page beyond the document", async () => {
    await seedDraft("d1", { fields: [sigField("o1", "owner"), sigField("s1", "signer", 5)] });
    await expect((await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("rejects signer email equal to owner email", async () => {
    const { data } = await seedDraft();
    await seedDraft("d1", { signers: [data.signers[0], { ...data.signers[1], email: "OWNER@example.test" }] });
    await expect((await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("discards client-written audit fields on signers", async () => {
    const { data } = await seedDraft();
    await seedDraft("d1", { signers: [
      { ...data.signers[0], signedAt: "2000-01-01T00:00:00.000Z", ip: "6.6.6.6" },
      { ...data.signers[1], openedAt: "2000-01-01T00:00:00.000Z", signedAt: "2000-01-01T00:00:00.000Z", ip: "6.6.6.6", role: "owner" },
    ] as never });
    await (await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: png() } });
    const d = await getDocData();
    expect(d.signers[1]).toEqual({ role: "signer", name: data.signers[1].name, email: data.signers[1].email });
    expect(d.signers[0].role).toBe("owner");
    expect(d.signers[0].ip).not.toBe("6.6.6.6");
  });

  it("rejects corrupted owner PNG at send", async () => {
    await seedDraft();
    const b = Buffer.from(png().kind === "image" ? (png() as { pngBase64: string }).pngBase64 : "", "base64");
    const bad = { kind: "image", pngBase64: Buffer.concat([b.subarray(0, 33), Buffer.from("xxxxxxxxxxxx")]).toString("base64") };
    await expect((await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: bad } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
    expect((await getDocData()).status).toBe("draft");
  });

  it("rejects corrupted pdf", async () => {
    await seedDraft("d1", {}, new TextEncoder().encode("not a pdf"));
    const call = (await ownerCaller())("sendDocument", { docId: "d1", ownerValues: { o1: png() } });
    await expect(call).rejects.toMatchObject({ code: "functions/invalid-argument" });
    await expect(call).rejects.toThrow("PDF illisible ou protégé");
  });

  it("rejects second send on pending doc", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    await owner("sendDocument", { docId: "d1", ownerValues: { o1: png() } });
    await expect(owner("sendDocument", { docId: "d1", ownerValues: { o1: png() } })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect(await outbox()).toHaveLength(1);
  });
});

describe("resendInvitation", () => {
  beforeEach(resetEmulators);

  const tokens = async () => (await outbox()).map((m) => /#t=([A-Za-z0-9_-]{43})/.exec(m.text)![1]);

  it("emails a new link, revokes the old one and keeps the deadline", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    const oldToken = await sendAndGetToken(owner);
    const before = await getDocData();

    await expect(owner("resendInvitation", { docId: "d1" })).resolves.toEqual({ ok: true });

    const mails = await outbox();
    expect(mails).toHaveLength(2);
    expect(mails.every((m) => m.to[0] === SIGNER_EMAIL && m.to.length === 1)).toBe(true);
    const newToken = (await tokens()).find((t) => t !== oldToken)!;
    expect(newToken).toBeTruthy();

    const after = await getDocData();
    expect(after.status).toBe("pending");
    expect(after.tokenHash).not.toBe(before.tokenHash);
    expect(after.expiresAt).toBe(before.expiresAt);
    expect(after.sentAt).toBe(before.sentAt);
    expect(await events()).toContain("resent");

    const anon = anonCaller();
    await expect(anon("getSigningSession", { docId: "d1", token: oldToken })).rejects.toMatchObject({ code: "functions/not-found" });
    await expect(anon("getSigningSession", { docId: "d1", token: newToken })).resolves.toMatchObject({ title: "Contrat" });
  });

  it("rejects documents that are not pending", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    await expect(owner("resendInvitation", { docId: "d1" })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    const token = await sendAndGetToken(owner);
    await anonCaller()("submitSignature", { docId: "d1", token, values: { s1: png() }, consent: true });
    const sent = (await outbox()).length;
    await expect(owner("resendInvitation", { docId: "d1" })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect(await outbox()).toHaveLength(sent);
  });

  it("rejects an overdue pending document", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    await sendAndGetToken(owner);
    await db.doc("documents/d1").update({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    await expect(owner("resendInvitation", { docId: "d1" })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect(await outbox()).toHaveLength(1);
  });

  it("rejects unknown documents and non-owners", async () => {
    const owner = await ownerCaller();
    await expect(owner("resendInvitation", { docId: "nope" })).rejects.toMatchObject({ code: "functions/not-found" });
    await seedDraft();
    await sendAndGetToken(owner);
    await expect((await strangerCaller())("resendInvitation", { docId: "d1" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(anonCaller()("resendInvitation", { docId: "d1" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    expect(await outbox()).toHaveLength(1);
  });
});
