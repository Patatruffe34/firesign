import { HttpsError, onCall } from "firebase-functions/v2/https";
import { FieldValue as FsFieldValue } from "firebase-admin/firestore";
import { originalPath } from "../shared/config.js";
import type { DocRecord } from "../shared/types.js";
import { assertOwner } from "../lib/auth.js";
import { addEvent, assertDocId, bucket, db, docRef, getDoc } from "../lib/docs.js";

export const cancelDocument = onCall(async (req) => {
  assertOwner(req);
  const { docId } = (req.data ?? {}) as { docId?: unknown };
  assertDocId(docId);
  const ref = docRef(docId);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as DocRecord | undefined;
    if (!cur) throw new HttpsError("not-found", "Document introuvable.");
    if (cur.status !== "pending") throw new HttpsError("failed-precondition", "Seul un document en attente peut être annulé.");
    tx.update(ref, { status: "cancelled", tokenHash: FsFieldValue.delete() });
  });
  await addEvent(docId, "cancelled");
  return { ok: true };
});

export const duplicateDocument = onCall(async (req) => {
  assertOwner(req);
  const { docId } = (req.data ?? {}) as { docId?: unknown };
  assertDocId(docId);
  const src = await getDoc(docId);
  const ref = db().collection("documents").doc();
  const [owner, signer] = src.signers;
  const copy: DocRecord = {
    title: `${src.title} (copie)`, status: "draft", createdAt: new Date().toISOString(), originalPath: originalPath(ref.id),
    signers: [{ role: owner.role, name: owner.name, email: owner.email }, { role: signer.role, name: signer.name, email: signer.email }],
    fields: src.fields,
  };
  await bucket().file(src.originalPath).copy(bucket().file(copy.originalPath));
  await ref.set(copy);
  await addEvent(ref.id, "created", { duplicatedFrom: docId });
  return { docId: ref.id };
});

export const deleteDocument = onCall(async (req) => {
  assertOwner(req);
  const { docId } = (req.data ?? {}) as { docId?: unknown };
  assertDocId(docId);
  await bucket().deleteFiles({ prefix: `documents/${docId}/`, force: true });
  await db().recursiveDelete(docRef(docId));
  return { ok: true };
});
