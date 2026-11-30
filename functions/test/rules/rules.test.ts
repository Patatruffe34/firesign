import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";

let env: RulesTestEnvironment;
const draft = () => ({
  title: "Contrat", status: "draft", createdAt: "2026-11-29T00:00:00Z", originalPath: "documents/d1/original.pdf",
  signers: [{ role: "owner", name: "Owner", email: "owner@example.test" }, { role: "signer", name: "Bob", email: "signer@example.test" }],
  fields: [],
});
const owner = () => env.authenticatedContext("owner-uid", { owner: true, email: "owner@example.test", email_verified: true });
const stranger = () => env.authenticatedContext("other-uid", { email: "x@example.test", email_verified: true });
const pdf = (size: number) => new Uint8Array(size);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-firesign",
    firestore: { rules: readFileSync("../firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
    storage: { rules: readFileSync("../storage.rules", "utf8"), host: "127.0.0.1", port: 9199 },
  });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); await env.clearStorage(); });

async function seed(data: object, id = "d1") {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), "documents", id), data); });
}

describe("firestore rules", () => {
  it("clients cannot read or reset server rate limits", async () => {
    for (const ctx of [owner(), stranger(), env.unauthenticatedContext()]) {
      await assertFails(getDoc(doc(ctx.firestore(), "_rateLimits/signer-global")));
      await assertFails(setDoc(doc(ctx.firestore(), "_rateLimits/signer-global"), { count: 0 }));
    }
  });
  it("owner can create draft", async () => {
    await assertSucceeds(setDoc(doc(owner().firestore(), "documents", "d1"), draft()));
  });
  it("owner cannot create doc with tokenHash", async () => {
    await assertFails(setDoc(doc(owner().firestore(), "documents", "d1"), { ...draft(), tokenHash: "x" }));
  });
  it("owner cannot create non-draft doc", async () => {
    await assertFails(setDoc(doc(owner().firestore(), "documents", "d1"), { ...draft(), status: "pending" }));
  });
  it("owner can update draft fields", async () => {
    await seed(draft());
    await assertSucceeds(updateDoc(doc(owner().firestore(), "documents", "d1"), { fields: [] }));
  });
  it("owner cannot set values on draft", async () => {
    await seed(draft());
    await assertFails(updateDoc(doc(owner().firestore(), "documents", "d1"), { values: {} }));
  });
  it("owner cannot update pending doc", async () => {
    await seed({ ...draft(), status: "pending" });
    await assertFails(updateDoc(doc(owner().firestore(), "documents", "d1"), { title: "x" }));
  });
  it("owner cannot move draft to pending", async () => {
    await seed(draft());
    await assertFails(updateDoc(doc(owner().firestore(), "documents", "d1"), { status: "pending" }));
  });
  it("owner can read", async () => {
    await seed(draft());
    await assertSucceeds(getDoc(doc(owner().firestore(), "documents", "d1")));
  });
  it("user without owner claim cannot read", async () => {
    await seed(draft());
    await assertFails(getDoc(doc(stranger().firestore(), "documents", "d1")));
  });
  it("unauthenticated cannot read", async () => {
    await seed(draft());
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "documents", "d1")));
  });
  it("owner can read events but not write them", async () => {
    await assertSucceeds(getDoc(doc(owner().firestore(), "documents/d1/events/e1")));
    await assertFails(setDoc(doc(owner().firestore(), "documents/d1/events/e1"), { type: "sent" }));
  });
});

describe("storage rules", () => {
  it("owner can upload 1 MB pdf to draft", async () => {
    await seed(draft());
    await assertSucceeds(uploadBytes(ref(owner().storage(), "documents/d1/original.pdf"), pdf(1024 * 1024), { contentType: "application/pdf" }));
  });
  it("upload 11 MB rejected", async () => {
    await seed(draft());
    await assertFails(uploadBytes(ref(owner().storage(), "documents/d1/original.pdf"), pdf(11 * 1024 * 1024), { contentType: "application/pdf" }));
  });
  it("upload image/png rejected", async () => {
    await seed(draft());
    await assertFails(uploadBytes(ref(owner().storage(), "documents/d1/original.pdf"), pdf(10), { contentType: "image/png" }));
  });
  it("upload to pending doc rejected", async () => {
    await seed({ ...draft(), status: "pending" });
    await assertFails(uploadBytes(ref(owner().storage(), "documents/d1/original.pdf"), pdf(10), { contentType: "application/pdf" }));
  });
  it("stranger cannot upload", async () => {
    await seed(draft());
    await assertFails(uploadBytes(ref(stranger().storage(), "documents/d1/original.pdf"), pdf(10), { contentType: "application/pdf" }));
  });
  it("nobody can write final.pdf", async () => {
    await seed(draft());
    await assertFails(uploadBytes(ref(owner().storage(), "documents/d1/final-abc123.pdf"), pdf(10), { contentType: "application/pdf" }));
  });
});
