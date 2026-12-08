import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { getBytes, ref } from "firebase/storage";
import type { DocRecord, EventType } from "@shared/types";
import { db, storage } from "../lib/firebase";
import { pdfRectToScreen } from "../lib/coords";
import { fmtDate } from "../lib/status";
import { useWidth } from "../lib/useWidth";
import { PageTitle, Shell } from "../components/Shell";
import { StatusPill } from "../components/StatusPill";
import { PdfPages, type PdfFile } from "../components/PdfPages";
import { FieldBox } from "../components/FieldBox";
import { DocActions, type DocRow } from "../components/DocActions";

interface DocEvent { id: string; type: EventType; at: string }

const eventLabel = (e: DocEvent, d: DocRecord) => {
  const signer = d.signers[1]?.name ?? "le signataire";
  return ({
    created: "Document créé", sent: `Envoyé à ${signer}`, resent: `Invitation renvoyée à ${signer}`, opened: `Ouvert par ${signer}`, signed: `Signé par ${signer}`,
    declined: `Refusé par ${signer}`, cancelled: "Envoi annulé", expired: "Lien expiré", finalized: "PDF signé généré et envoyé",
  } as Record<EventType, string>)[e.type];
};

export default function DocumentDetail() {
  const { docId = "" } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState<DocRow | null | undefined>(undefined);
  const [events, setEvents] = useState<DocEvent[]>([]);
  const [file, setFile] = useState<PdfFile | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pagesRef, pagesWidth] = useWidth<HTMLDivElement>();

  useEffect(() => onSnapshot(doc(db, "documents", docId), (snap) =>
    setRecord(snap.exists() ? { id: snap.id, ...(snap.data() as DocRecord) } : null)), [docId]);
  useEffect(() => onSnapshot(query(collection(db, "documents", docId, "events"), orderBy("at")), (snap) =>
    setEvents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DocEvent, "id">) })))), [docId]);

  // Signed documents show the final PDF; others show the original with the fields overlaid.
  const showFinal = record?.status === "signed" && !!record.finalPath;
  const path = record ? (showFinal ? record.finalPath! : record.originalPath) : null;
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    getBytes(ref(storage, path))
      .then((b) => !cancelled && setFile({ data: new Uint8Array(b) }))
      .catch((e) => !cancelled && setError(`Le PDF n'a pas pu être chargé (${(e as { code?: string })?.code ?? "inconnu"}).`));
    return () => { cancelled = true; };
  }, [path]);

  if (record === null) return <Shell crumbs={[{ label: "Documents", to: "/" }]}><p>Document introuvable. <Link className="text-seal hover:underline" to="/">Retour aux documents</Link></p></Shell>;
  if (record?.status === "draft") return <Navigate to={`/edit/${docId}`} replace />;
  if (!record) return <Shell crumbs={[{ label: "Documents", to: "/" }]}><p className="text-ink-faint">Chargement…</p></Shell>;

  const [owner, signer] = record.signers;
  const width = Math.max(0, Math.min(pagesWidth - 64, 820));

  const props: { icon: string; label: string; value: React.ReactNode }[] = [
    { icon: "◉", label: "Statut", value: <StatusPill status={record.status} /> },
    { icon: "＠", label: "Signataire", value: <span>{signer.name} <span className="text-ink-soft">· {signer.email}</span></span> },
    { icon: "↗", label: "Envoyé le", value: fmtDate(record.sentAt) },
    { icon: "◎", label: "Ouvert le", value: signer.openedAt ? fmtDate(signer.openedAt) : <span className="text-ink-faint">Pas encore ouvert</span> },
    record.status === "signed"
      ? { icon: "✓", label: "Signé le", value: fmtDate(record.completedAt) }
      : record.status === "pending" ? { icon: "⏱", label: "Expire le", value: fmtDate(record.expiresAt) }
      : { icon: "✓", label: "Signé le", value: <span className="text-ink-faint">—</span> },
    ...(record.status === "declined" ? [{ icon: "✕", label: "Motif du refus", value: record.declineReason || <span className="text-ink-faint">Aucun motif</span> }] : []),
    ...(record.finalSha256 ? [{ icon: "#", label: "Empreinte", value: <span className="break-all font-mono text-xs text-ink-soft">{record.finalSha256}</span> }] : []),
  ];

  return (
    <Shell wide crumbs={[{ label: "Documents", to: "/" }, { label: record.title }]}>
      <div className="grid gap-10 lg:grid-cols-[360px_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-14 lg:self-start">
      <PageTitle icon="📄" title={record.title} />

      <dl className="mt-6 grid gap-0.5 text-sm">
        {props.map((p) => (
          <div key={p.label} className="grid grid-cols-[124px_1fr] items-center gap-2 rounded px-1 py-1.5 hover:bg-hover">
            <dt className="flex items-center gap-2 text-ink-soft"><span className="w-4 text-center text-ink-faint">{p.icon}</span>{p.label}</dt>
            <dd className="min-w-0">{p.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex items-center gap-2"><DocActions doc={record} onError={setError} onNotice={setNotice} afterDelete={() => navigate("/")} /></div>
      {error && <div className="callout mt-3 bg-[#fdebec] text-[#5d1715]">{error}</div>}
      {notice && <div className="callout mt-3 bg-[#edf3ec] text-[#1c3829]" role="status">{notice}</div>}

      <h2 className="mt-8 border-b border-paper-line pb-2 text-sm font-semibold">Historique</h2>
      <ol className="mt-3 space-y-0.5">
        {events.map((e, i) => (
          <li key={e.id} className="relative flex items-baseline gap-3 py-1 pl-5 text-sm">
            <span className={`absolute left-[3px] top-[11px] h-1.5 w-1.5 rounded-full ${i === events.length - 1 ? "bg-seal" : "bg-ink-faint"}`} />
            {i < events.length - 1 && <span className="absolute left-[5px] top-[17px] h-full w-px bg-paper-line" />}
            <span className="text-ink">{eventLabel(e, record)}</span>
            <span className="text-xs text-ink-faint">{fmtDate(e.at)}</span>
          </li>
        ))}
      </ol>

      </aside>

      <section className="min-w-0">
      <p className="mb-3 text-sm text-ink-soft">{showFinal ? "PDF signé, avec la page de certificat en dernière page." : <>Vos zones sont remplies ; les zones <span className="text-sign-signer">orange</span> attendent {signer.name}.</>}</p>
      <div ref={pagesRef} className="rounded-lg bg-sidebar p-4 sm:p-8">
        {file && width > 0 && (
          <PdfPages key={path} file={file} width={width} overlay={(page, vp) => showFinal ? null : record.fields.filter((f) => f.page === page).map((f) => (
            <FieldBox key={f.id} field={f} rect={pdfRectToScreen(f, vp)} who={f.role === "owner" ? "Vous" : signer.name}
              value={record.values?.[f.id] ?? (f.type === "date" && f.role === "owner" && owner.signedAt ? { kind: "text", text: new Date(owner.signedAt).toLocaleDateString("fr-FR") } : undefined)} />
          ))} />
        )}
      </div>
      </section>
      </div>
    </Shell>
  );
}
