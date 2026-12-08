import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getBlob, ref } from "firebase/storage";
import type { DocRecord } from "@shared/types";
import { storage } from "../lib/firebase";
import { api, errorMessage } from "../lib/api";

export type DocRow = DocRecord & { id: string };

/** Actions available on a document, depending on its status. */
export function DocActions({ doc, onError, onNotice, afterDelete, compact = false }: { doc: DocRow; onError: (msg: string) => void; onNotice?: (msg: string) => void; afterDelete?: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); onError(""); onNotice?.("");
    try { await fn(); } catch (e) { onError(errorMessage(e)); } finally { setBusy(false); }
  };
  const download = () => run(async () => {
    const blob = await getBlob(ref(storage, doc.finalPath!));
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${doc.title} - signé.pdf` });
    a.click(); URL.revokeObjectURL(a.href);
  });

  return (
    <div className={`flex flex-wrap ${compact ? "gap-0.5 [&_.btn-ghost]:h-6 [&_.btn-ghost]:text-xs [&_.btn-secondary]:h-6 [&_.btn-secondary]:text-xs" : "gap-1.5"}`}>
      {doc.status === "draft" && <Link className="btn-secondary" to={`/edit/${doc.id}`}>Modifier</Link>}
      {doc.status === "pending" && (
        <button className="btn-ghost" disabled={busy}
          onClick={() => confirm(`Renvoyer l'invitation à ${doc.signers[1].email} ? Un nouveau lien sera envoyé et l'ancien cessera de fonctionner.`)
            && run(async () => { await api.resendInvitation({ docId: doc.id }); onNotice?.(`Invitation renvoyée à ${doc.signers[1].email}.`); })}>Renvoyer</button>
      )}
      {doc.status === "pending" && (
        <button className="btn-ghost" disabled={busy}
          onClick={() => confirm("Annuler ce document ? Le lien de signature cessera de fonctionner.") && run(() => api.cancelDocument({ docId: doc.id }))}>Annuler</button>
      )}
      {doc.status === "signed" && doc.finalPath && <button className={compact ? "btn-ghost" : "btn-primary"} disabled={busy} onClick={download}>Télécharger</button>}
      {["declined", "expired", "cancelled"].includes(doc.status) && (
        <button className="btn-ghost" disabled={busy}
          onClick={() => run(async () => navigate(`/edit/${(await api.duplicateDocument({ docId: doc.id })).docId}`))}>Dupliquer</button>
      )}
      {doc.status !== "pending" && (
        <button className="btn-ghost hover:!text-danger" disabled={busy}
          onClick={() => confirm(`Supprimer définitivement « ${doc.title} » et ses preuves ? Cette action est irréversible.`)
            && run(async () => { await api.deleteDocument({ docId: doc.id }); afterDelete?.(); })}>Supprimer</button>
      )}
    </div>
  );
}
