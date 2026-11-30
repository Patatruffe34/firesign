// Creates the local test accounts in the Auth emulator (owner with the `owner` claim, and a non-owner).
// Usage (emulators running): node functions/scripts/dev-seed.mjs
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
const { initializeApp } = await import("firebase-admin/app");
const { getAuth } = await import("firebase-admin/auth");
initializeApp({ projectId: "demo-firesign" });
const auth = getAuth();
for (const [email, claims] of [["owner@example.test", { owner: true }], ["stranger@example.test", null]]) {
  let uid;
  try { uid = (await auth.getUserByEmail(email)).uid; }
  catch { uid = (await auth.createUser({ email, password: "password123", emailVerified: true, displayName: email === "owner@example.test" ? "Owner Test" : "Stranger" })).uid; }
  await auth.setCustomUserClaims(uid, claims);
  console.log(`${email} ready`);
}
