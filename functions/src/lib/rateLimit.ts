import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "./docs.js";

const WINDOW_MS = 60_000;
const RETENTION_MS = 24 * 60 * 60_000;
export const SIGNING_LIMITS = { all: 300, preview: 30, submit: 6, decline: 6 } as const;
export type SigningOperation = Exclude<keyof typeof SIGNING_LIMITS, "all">;

/** Shared across function instances; fixed IDs prevent arbitrary requests growing the collection. */
async function consume(key: string, limit: number, now: number): Promise<void> {
  const ref = db().collection("_rateLimits").doc(key);
  await db().runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    // Concurrent requests can commit out of arrival order; an earlier timestamp must not reset the count.
    const sameWindow = data && now < data.startedAt + WINDOW_MS;
    const count = sameWindow ? data.count : 0;
    if (count >= limit) throw new HttpsError("resource-exhausted", "Trop de demandes. Patientez une minute puis réessayez.");
    tx.set(ref, {
      startedAt: sameWindow ? data.startedAt : now,
      count: count + 1,
      expiresAt: Timestamp.fromMillis(now + RETENTION_MS),
    });
  });
}

/** Includes invalid links, before looking up any document. Does not trust IP or forwarded headers. */
export const limitPublicSigningRequests = (now = Date.now()) => consume("signer-global", SIGNING_LIMITS.all, now);

/** Only call after validating the token so guessed document IDs cannot exhaust another link's quota. */
export const limitSigningDocument = (docId: string, operation: SigningOperation, now = Date.now()) =>
  consume(`signer-${operation}-${docId}`, SIGNING_LIMITS[operation], now);

export async function cleanRateLimits(now: Date): Promise<void> {
  for (;;) {
    const stale = await db().collection("_rateLimits").where("expiresAt", "<=", Timestamp.fromDate(now)).limit(400).get();
    if (stale.empty) return;
    // Recheck under a transaction: a request may have refreshed a counter since the query.
    await db().runTransaction(async (tx) => {
      const current = await tx.getAll(...stale.docs.map((d) => d.ref));
      for (const doc of current) {
        const expiresAt = doc.get("expiresAt") as Timestamp | undefined;
        if (expiresAt && expiresAt.toMillis() <= now.getTime()) tx.delete(doc.ref);
      }
    });
  }
}
