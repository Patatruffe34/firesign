import { beforeEach, describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import { cleanRateLimits, limitPublicSigningRequests, limitSigningDocument, SIGNING_LIMITS } from "../../src/lib/rateLimit.js";
import { anonCaller, db, resetEmulators, seedDraft, sendAndGetToken, ownerCaller } from "./helpers.js";

describe("signing request limits", () => {
  beforeEach(resetEmulators);

  it("enforces one shared budget under concurrent requests and reopens after a minute", async () => {
    const now = Date.now();
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => limitSigningDocument("d1", "submit", now)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(SIGNING_LIMITS.submit);
    for (const result of results) if (result.status === "rejected") expect(result.reason.code).toBe("resource-exhausted");
    await expect(limitSigningDocument("d2", "submit", now)).resolves.toBeUndefined();
    await expect(limitSigningDocument("d1", "preview", now)).resolves.toBeUndefined();
    await expect(limitSigningDocument("d1", "submit", now + 60_000)).resolves.toBeUndefined();
  });

  it("rejects invalid-link traffic when the global budget is exhausted", async () => {
    await db.doc("_rateLimits/signer-global").set({ startedAt: Date.now(), count: SIGNING_LIMITS.all });
    await expect(anonCaller()("getSigningSession", { docId: "missing", token: "bad" })).rejects.toMatchObject({ code: "functions/resource-exhausted" });
    expect((await db.collection("_rateLimits").get()).size).toBe(1);
  });

  it("does not reset the budget when an earlier request commits later", async () => {
    const now = Date.now();
    await limitSigningDocument("d1", "submit", now + 10);
    for (let i = 1; i < SIGNING_LIMITS.submit; i++) await limitSigningDocument("d1", "submit", now);
    await expect(limitSigningDocument("d1", "submit", now)).rejects.toMatchObject({ code: "resource-exhausted" });
  });

  it("throttles valid previews without invalidating their token", async () => {
    await seedDraft();
    const token = await sendAndGetToken(await ownerCaller());
    await db.doc("_rateLimits/signer-preview-d1").set({ startedAt: Date.now(), count: SIGNING_LIMITS.preview });
    const call = anonCaller();
    await expect(call("getSigningSession", { docId: "d1", token })).rejects.toMatchObject({ code: "functions/resource-exhausted" });
    await db.doc("_rateLimits/signer-preview-d1").update({ startedAt: Date.now() - 60_001 });
    await expect(call("getSigningSession", { docId: "d1", token })).resolves.toMatchObject({ title: "Contrat" });
  });

  it("does not let guessed links consume a document's quota", async () => {
    await expect(anonCaller()("getSigningSession", { docId: "d1", token: "wrong" })).rejects.toMatchObject({ code: "functions/not-found" });
    expect((await db.doc("_rateLimits/signer-preview-d1").get()).exists).toBe(false);
  });

  it("cleans old counters and keeps active ones", async () => {
    const now = new Date();
    await db.doc("_rateLimits/old").set({ expiresAt: Timestamp.fromMillis(now.getTime() - 1) });
    await limitPublicSigningRequests(now.getTime());
    await cleanRateLimits(now);
    expect((await db.doc("_rateLimits/old").get()).exists).toBe(false);
    expect((await db.doc("_rateLimits/signer-global").get()).exists).toBe(true);
  });
});
