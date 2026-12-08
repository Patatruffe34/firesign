import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { collection, getDocs, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import type { DocRecord, DocStatus } from "@shared/types";
import { db } from "../lib/firebase";
import { sha256Hex } from "../lib/sha256";
import { fmtDate, fmtDay } from "../lib/status";
import { PageTitle, Shell } from "../components/Shell";
import { StatusPill } from "../components/StatusPill";
import { DocActions, type DocRow } from "../components/DocActions";

const VIEWS: { id: string; label: string; match: (s: DocStatus) => boolean }[] = [
  { id: "all", label: "Tous", match: () => true },
  { id: "pending", label: "En attente", match: (s) => s === "pending" },
  { id: "signed", label: "Signés", match: (s) => s === "signed" },
  { id: "drafts", label: "Brouillons", match: (s) => s === "draft" },
  { id: "closed", label: "Clos", match: (s) => ["declined", "cancelled", "expired"].includes(s) },
];

const lastDate = (r: DocRow) => r.completedAt ?? r.sentAt ?? r.createdAt;

export default function Dashboard() {
  const [rows, setRows] = useState<DocRow[] | null>(null);
  const [view, setView] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();

  useEffect(() => onSnapshot(query(collection(db, "documents"), orderBy("createdAt", "desc")), (snap) =>
    setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocRecord) })))), []);

  const current = VIEWS.find((v) => v.id === view)!;
  const shown = useMemo(() => rows?.filter((r) => current.match(r.status)) ?? null, [rows, current]);
  const count = (v: (typeof VIEWS)[number]) => rows?.filter((r) => v.match(r.status)).length ?? 0;
  const open = (r: DocRow) => navigate(r.status === "draft" ? `/edit/${r.id}` : `/doc/${r.id}`);

  return (
    <Shell>
      <PageTitle icon="✍️" title="Documents">Faites signer vos PDF et gardez la preuve de chaque signature.</PageTitle>

      <div className="mt-8 flex items-center justify-between gap-3 border-b border-paper-line">
        <div className="-mb-px flex gap-1 overflow-x-auto" role="tablist">
          {VIEWS.map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}
              className={`flex h-9 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 text-sm transition-colors ${view === v.id ? "border-ink text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}>
              {v.label}
              {rows && v.id !== "all" && count(v) > 0 && <span className="text-xs text-ink-faint">{count(v)}</span>}
            </button>
          ))}
        </div>
        <Link to="/new" className="btn-primary mb-1.5 shrink-0">Nouveau</Link>
      </div>

      {error && <div className="callout mt-4 bg-[#fdebec] text-[#5d1715]">{error}</div>}
      {notice && <div className="callout mt-4 bg-[#edf3ec] text-[#1c3829]" role="status">{notice}</div>}

      <div className="mt-1" role="table">
        <div role="row" className="hidden grid-cols-[minmax(0,1fr)_180px_110px_110px] gap-3 border-b border-paper-line px-2 py-2 text-xs text-ink-soft sm:grid">
          <span>Nom</span><span>Signataire</span><span>Statut</span><span>Mis à jour</span>
        </div>
        {shown === null ? <p className="px-2 py-6 text-ink-faint">Chargement…</p>
          : shown.length === 0 ? (
            <div className="px-2 py-10 text-center text-ink-soft">
              {rows?.length ? "Aucun document dans cette vue." : <>Aucun document pour l'instant. <Link to="/new" className="text-seal hover:underline">Déposez un premier PDF</Link>.</>}
            </div>
          ) : shown.map((r) => (
            <div key={r.id} role="row" data-testid="doc-row" onClick={() => open(r)}
              className="group grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-paper-line px-2 py-2 transition-colors hover:bg-hover sm:grid-cols-[minmax(0,1fr)_180px_110px_110px]">
              <div className="flex min-w-0 items-center gap-2">
                <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden><path fill="currentColor" d="M4 1.5h5.3L13 5.2V13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13V3a1.5 1.5 0 0 1 1-1.5Zm5 1.3V5.5h2.7L9 2.8Z" opacity=".7" /></svg>
                <Link to={r.status === "draft" ? `/edit/${r.id}` : `/doc/${r.id}`} onClick={(e) => e.stopPropagation()} className="truncate font-medium text-ink">{r.title}</Link>
                <div className="ml-auto hidden shrink-0 opacity-0 transition-opacity group-hover:opacity-100 sm:block" onClick={(e) => e.stopPropagation()}>
                  <DocActions doc={r} onError={setError} onNotice={setNotice} compact />
                </div>
              </div>
              <span className="hidden truncate text-ink-soft sm:block">{r.signers[1]?.name || "—"}</span>
              <span><StatusPill status={r.status} /></span>
              <span className="hidden text-ink-soft sm:block" title={fmtDate(lastDate(r))}>{fmtDay(lastDate(r))}</span>
            </div>
          ))}
      </div>

      <Verify />
    </Shell>
  );
}

function Verify() {
  const [result, setResult] = useState<{ ok: boolean; text: string; hash: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const check = async (file?: File) => {
    if (!file) return;
    setChecking(true);
    const hash = await sha256Hex(await file.arrayBuffer());
    const snap = await getDocs(query(collection(db, "documents"), where("finalSha256", "==", hash), limit(1)));
    const doc = snap.docs[0]?.data() as DocRecord | undefined;
    setResult(doc
      ? { ok: true, hash, text: `Document authentique : « ${doc.title} », signé le ${fmtDate(doc.completedAt)}.` }
      : { ok: false, hash, text: "Aucun document signé ne correspond à ce fichier." });
    setChecking(false);
  };

  return (
    <section className="mt-14">
      <h2 className="text-base font-semibold">Vérifier un PDF signé</h2>
      <div className="callout mt-2 items-center justify-between">
        <span className="text-ink-soft">Déposez un PDF pour vérifier qu'il n'a pas été modifié depuis sa signature. Le fichier reste sur votre appareil.</span>
        <label className="btn-secondary shrink-0 cursor-pointer">
          <input type="file" accept="application/pdf" className="sr-only" aria-label="PDF à vérifier" onChange={(e) => check(e.target.files?.[0])} />
          {checking ? "Vérification…" : "Choisir un PDF"}
        </label>
      </div>
      {result && (
        <div className={`callout mt-2 flex-col gap-1 ${result.ok ? "bg-[#edf3ec] text-[#1c3829]" : "bg-[#fdebec] text-[#5d1715]"}`} data-testid="verify-result">
          <p className="font-medium">{result.ok ? "✓ " : "✕ "}{result.text}</p>
          <p className="break-all font-mono text-xs opacity-70">SHA-256 {result.hash}</p>
        </div>
      )}
    </section>
  );
}
