// Usage: node functions/scripts/set-owner.mjs <uid-or-email>
// Grants the `owner` custom claim. Uses the Auth emulator when FIREBASE_AUTH_EMULATOR_HOST is set,
// otherwise Application Default Credentials (gcloud auth application-default login) on the project
// named by GCLOUD_PROJECT, or the default project of .firebaserc.
import { readFileSync } from "node:fs";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const who = process.argv[2];
if (!who) { console.error("usage: node functions/scripts/set-owner.mjs <uid-or-email>"); process.exit(1); }
const projectId = process.env.FIREBASE_AUTH_EMULATOR_HOST ? "demo-firesign"
  : process.env.GCLOUD_PROJECT ?? JSON.parse(readFileSync(new URL("../../.firebaserc", import.meta.url), "utf8")).projects.default;
initializeApp(process.env.FIREBASE_AUTH_EMULATOR_HOST ? { projectId } : { credential: applicationDefault(), projectId });
const auth = getAuth();
const user = who.includes("@") ? await auth.getUserByEmail(who) : await auth.getUser(who);
await auth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), owner: true });
console.log(`Owner claim set for ${user.email} on ${projectId}. Sign out and back in to refresh it.`);
