import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "./lib/docs.js";
import { expirePending } from "./lib/expiry.js";
import { cleanRateLimits } from "./lib/rateLimit.js";

/** Marks pending documents whose link expired before `now`. Returns how many were updated. */
export async function runExpiry(now: Date): Promise<number> {
  const snap = await db().collection("documents")
    .where("status", "==", "pending")
    .where("expiresAt", "<=", now.toISOString())
    .get();
  let count = 0;
  for (const d of snap.docs) if (await expirePending(d.ref, now)) count++;
  return count;
}

export const expireDocuments = onSchedule({ schedule: "0 3 * * *", timeZone: "Europe/Paris" }, async () => {
  const now = new Date();
  await runExpiry(now);
  await cleanRateLimits(now);
});
