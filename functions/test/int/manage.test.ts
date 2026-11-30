import { beforeEach, describe, expect, it, vi } from "vitest";
import { Query } from "firebase-admin/firestore";
import { anonCaller, bucket, db, events, getDocData, ownerCaller, png, resetEmulators, seedDraft, sendAndGetToken, strangerCaller } from "./helpers.js";
import { runExpiry } from "../../src/scheduled.js";

describe("cancel / duplicate / delete", () => {
  beforeEach(resetEmulators);

  it("cancel invalidates link", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    const token = await sendAndGetToken(owner);
    await expect(owner("cancelDocument", { docId: "d1" })).resolves.toEqual({ ok: true });
    expect((await getDocData()).status).toBe("cancelled");
    expect(await events()).toContain("cancelled");
    await expect(anonCaller()("getSigningSession", { docId: "d1", token })).rejects.toMatchObject({ code: "functions/not-found" });
  });

  it("cancel on signed doc → failed-precondition", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    const token = await sendAndGetToken(owner);
    await anonCaller()("submitSignature", { docId: "d1", token, values: { s1: png() }, consent: true });
    await expect(owner("cancelDocument", { docId: "d1" })).rejects.toMatchObject({ code: "functions/failed-precondition" });
  });

  it("duplicate copies pdf and fields into new draft without values", async () => {
    const { data } = await seedDraft();
    const owner = await ownerCaller();
    await sendAndGetToken(owner);
    await db.doc("documents/d1").update({ status: "declined" });
    const { docId } = await owner<{ docId: string }>("duplicateDocument", { docId: "d1" });
    expect(docId).not.toBe("d1");
    const copy = await getDocData(docId);
    expect(copy.status).toBe("draft");
    expect(copy.title).toBe("Contrat (copie)");
    expect(copy.fields).toEqual(data.fields);
    expect(copy.values).toBeUndefined();
    expect(copy.tokenHash).toBeUndefined();
    expect(copy.signers[0].signedAt).toBeUndefined();
    expect(copy.signers[1]).toEqual(data.signers[1]);
    expect(copy.originalPath).toBe(`documents/${docId}/original.pdf`);
    const [a] = await bucket.file("documents/d1/original.pdf").download();
    const [b] = await bucket.file(copy.originalPath).download();
    expect(Buffer.compare(a, b)).toBe(0);
  });

  it("delete removes doc, events and files", async () => {
    await seedDraft();
    const owner = await ownerCaller();
    await sendAndGetToken(owner);
    await owner("cancelDocument", { docId: "d1" });
    await expect(owner("deleteDocument", { docId: "d1" })).resolves.toEqual({ ok: true });
    expect((await db.doc("documents/d1").get()).exists).toBe(false);
    expect(await events()).toEqual([]);
    expect((await bucket.getFiles({ prefix: "documents/d1/" }))[0]).toHaveLength(0);
  });

  it("management calls are owner only", async () => {
    await seedDraft();
    const stranger = await strangerCaller();
    for (const name of ["cancelDocument", "duplicateDocument", "deleteDocument"]) {
      await expect(stranger(name, { docId: "d1" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    }
  });
});

describe("runExpiry", () => {
  beforeEach(resetEmulators);

  it("does not overwrite a signature committed after the expiry query", async () => {
    await seedDraft("race", { status: "pending", expiresAt: new Date(Date.now() - 1000).toISOString(), tokenHash: "x" });
    const get = Query.prototype.get;
    const query = vi.spyOn(Query.prototype, "get").mockImplementationOnce(async function (this: Query) {
      const snapshot = await get.call(this);
      await db.doc("documents/race").update({ status: "signed", finalSha256: "committed-hash" });
      return snapshot;
    });
    try {
      expect(await runExpiry(new Date())).toBe(0);
      expect((await getDocData("race")).status).toBe("signed");
      expect(await events("race")).not.toContain("expired");
    } finally {
      query.mockRestore();
    }
  });

  it("concurrent expiry runs create one transition and one audit event", async () => {
    await seedDraft("race", { status: "pending", expiresAt: new Date(Date.now() - 1000).toISOString(), tokenHash: "x" });
    const counts = await Promise.all([runExpiry(new Date()), runExpiry(new Date())]);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1);
    expect((await events("race")).filter((event) => event === "expired")).toHaveLength(1);
  });

  it("flips only overdue pending docs", async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    await seedDraft("a", { status: "pending", expiresAt: past, tokenHash: "x" });
    await seedDraft("b", { status: "pending", expiresAt: future, tokenHash: "y" });
    await seedDraft("c", { status: "signed", expiresAt: past });
    expect(await runExpiry(new Date())).toBe(1);
    expect((await getDocData("a")).status).toBe("expired");
    expect((await getDocData("a")).tokenHash).toBeUndefined();
    expect((await getDocData("b")).status).toBe("pending");
    expect((await getDocData("c")).status).toBe("signed");
    expect(await events("a")).toContain("expired");
  });
});
