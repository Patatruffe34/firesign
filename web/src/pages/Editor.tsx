import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { doc, onSnapshot, updateDoc } from "firebase/firestore";
import { getBytes, ref } from "firebase/storage";
import type { DocRecord, Field, FieldType, FieldValue, Role } from "@shared/types";
import { db, storage } from "../lib/firebase";
import { api, errorMessage } from "../lib/api";
import { pdfRectToScreen, screenRectToPdf, type ViewportLike } from "../lib/coords";
import { useWidth } from "../lib/useWidth";
import { Shell } from "../components/Shell";
import { PdfPages, type PdfFile } from "../components/PdfPages";
import { FieldBox } from "../components/FieldBox";
import { ValueDialog } from "../components/SignatureInput";

const DEFAULT_SIZE: Record<FieldType, [number, number]> = { signature: [170, 50], date: [90, 20], text: [150, 20] }; // PDF points
const TOOLS: { type: FieldType; label: string }[] = [{ type: "signature", label: "Signature" }, { type: "date", label: "Date" }, { type: "text", label: "Texte" }];
const newId = () => Math.random().toString(36).slice(2, 10);

export default function Editor() {
  const { docId = "" } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState<DocRecord | null>();
  const [pdf, setPdf] = useState<PdfFile | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [tool, setTool] = useState<{ type: FieldType; role: Role } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Field | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [pagesRef, pagesWidth] = useWidth<HTMLDivElement>();
  const loaded = useRef(false);

  useEffect(() => onSnapshot(doc(db, "documents", docId), (snap) => {
    const data = snap.data() as DocRecord | undefined;
    setRecord(data ?? null);
    if (data && !loaded.current) { loaded.current = true; setFields(data.fields ?? []); getBytes(ref(storage, data.originalPath)).then((b) => setPdf({ data: new Uint8Array(b) }))
      .catch((e) => setError(`Le PDF n'a pas pu être chargé (${(e as { code?: string })?.code ?? "inconnu"}).`)); }
  }), [docId]);

  // Debounced save of field layout
  useEffect(() => {
    if (!loaded.current || record?.status !== "draft") return;
    const t = setTimeout(() => updateDoc(doc(db, "documents", docId), { fields }).catch(() => setError("Enregistrement impossible.")), 1000);
    return () => clearTimeout(t);
  }, [fields, docId, record?.status]);

  const removeField = useCallback((id: string) => {
    setFields((fs) => fs.filter((f) => f.id !== id));
    setValues((v) => { const { [id]: _, ...rest } = v; return rest; });
    setSelected(null);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setTool(null); setSelected(null); }
      if ((e.key === "Delete" || e.key === "Backspace") && selected && !(e.target instanceof HTMLInputElement)) removeField(selected);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, removeField]);

  const width = Math.max(0, Math.min(pagesWidth - 64, 820));
  const signer = record?.signers[1];
  const who = (r: Role) => (r === "owner" ? "Vous" : signer?.name ?? "Signataire");

  const ownerTodo = fields.filter((f) => f.role === "owner" && f.type !== "date");
  const checks = useMemo(() => [
    { ok: fields.some((f) => f.role === "owner" && f.type === "signature"), label: "Une zone de signature pour vous" },
    { ok: fields.some((f) => f.role === "signer" && f.type === "signature"), label: `Une zone de signature pour ${signer?.name ?? "le signataire"}` },
    { ok: ownerTodo.length > 0 && ownerTodo.every((f) => values[f.id]), label: `Vos champs remplis (${ownerTodo.filter((f) => values[f.id]).length}/${ownerTodo.length})` },
  ], [fields, values, ownerTodo, signer?.name]);
  const canSend = checks.every((c) => c.ok);

  const placeField = (page: number, vp: ViewportLike, e: React.PointerEvent<HTMLDivElement>) => {
    if (!tool) { setSelected(null); return; }
    const box = e.currentTarget.getBoundingClientRect();
    const scale = vp.width / box.width || 1;
    const [w, h] = DEFAULT_SIZE[tool.type].map((n) => n * (width / 595)) as [number, number];
    const left = Math.max(0, Math.min((e.clientX - box.left) * scale - w / 2, box.width - w));
    const top = Math.max(0, Math.min((e.clientY - box.top) * scale - h / 2, box.height - h));
    const f: Field = { id: newId(), page, type: tool.type, role: tool.role, ...screenRectToPdf({ left, top, width: w, height: h }, vp) };
    setFields((fs) => [...fs, f]);
    setSelected(f.id);
    setTool(null);
    if (f.role === "owner" && f.type !== "date") setDialog(f);
  };

  const updateSigner = (patch: { name?: string; email?: string }) => {
    if (!record) return;
    updateDoc(doc(db, "documents", docId), { signers: [record.signers[0], { ...record.signers[1], ...patch }] }).catch(() => setError("Enregistrement impossible."));
  };

  const send = async () => {
    if (!record || !confirm(`Signer et envoyer « ${record.title} » à ${record.signers[1].name} (${record.signers[1].email}) ?`)) return;
    setSending(true); setError("");
    try {
      await updateDoc(doc(db, "documents", docId), { fields });
      await api.sendDocument({ docId, ownerValues: values });
      navigate("/");
    } catch (e) { setError(errorMessage(e)); setSending(false); }
  };

  if (record === null) return <Shell crumbs={[{ label: "Documents", to: "/" }]}><p>Document introuvable. <Link className="text-seal hover:underline" to="/">Retour</Link></p></Shell>;
  if (record && record.status !== "draft") return <Navigate to={`/doc/${docId}`} replace />;

  const toolIcon: Record<FieldType, string> = { signature: "✍", date: "📅", text: "Aa" };

  return (
    <Shell full crumbs={[{ label: "Documents", to: "/" }, { label: record?.title ?? "…" }]}>
      <aside className="flex w-[300px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-paper-line bg-sidebar px-4 py-6 max-lg:hidden" style={{ height: "calc(100vh - 44px)", position: "sticky", top: 44 }}>
        <div>
          <p className="label">Document</p>
          <h1 className="text-lg font-semibold leading-snug">{record?.title ?? "…"}</h1>
        </div>

        <section>
          <p className="label">Signataire</p>
          {signer && (
            <div className="grid gap-1.5">
              <input className="input" aria-label="Nom du signataire" defaultValue={signer.name} onBlur={(e) => e.target.value.trim() && e.target.value !== signer.name && updateSigner({ name: e.target.value.trim() })} />
              <input className="input" aria-label="Email du signataire" type="email" defaultValue={signer.email} onBlur={(e) => e.target.value.trim() && e.target.value !== signer.email && updateSigner({ email: e.target.value.trim() })} />
            </div>
          )}
        </section>

        <section>
          <p className="label">Ajouter une zone</p>
          {(["owner", "signer"] as Role[]).map((role) => (
            <div key={role} className="mb-3">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink">
                <span className={`h-2 w-2 rounded-sm ${role === "owner" ? "bg-sign-owner" : "bg-sign-signer"}`} />
                {role === "owner" ? "Pour vous" : `Pour ${signer?.name ?? "le signataire"}`}
              </p>
              <div className="grid gap-0.5">
                {TOOLS.map((t) => {
                  const active = tool?.type === t.type && tool.role === role;
                  return (
                    <button key={t.type} type="button" onClick={() => setTool(active ? null : { type: t.type, role })} aria-pressed={active}
                      className={`flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors ${active ? "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-border)]" : "text-ink-soft hover:bg-hover hover:text-ink"}`}>
                      <span aria-hidden className="w-5 text-center text-xs">{toolIcon[t.type]}</span>{t.label}
                      {active && <span aria-hidden className="ml-auto text-xs text-seal">Cliquez sur la page</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-xs text-ink-faint">{tool ? "Échap pour annuler." : "Choisissez un type de zone, puis cliquez sur la page."}</p>
        </section>

        <section className="mt-auto border-t border-paper-line pt-4">
          <ul className="grid gap-1.5 text-sm">
            {checks.map((c) => (
              <li key={c.label} className={`flex items-start gap-2 ${c.ok ? "text-ink" : "text-ink-soft"}`}>
                <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[4px] text-[10px] ${c.ok ? "bg-seal text-white" : "shadow-[inset_0_0_0_1.5px_var(--color-border)]"}`}>{c.ok ? "✓" : ""}</span>{c.label}
              </li>
            ))}
          </ul>
          {ownerTodo.some((f) => !values[f.id]) && <p className="mt-2 text-xs text-ink-faint">Cliquez sur vos zones bleues pour les remplir.</p>}
          {error && <div className="callout mt-3 bg-[#fdebec] px-3 py-2 text-[#5d1715]">{error}</div>}
          <button type="button" className="btn-primary mt-4 w-full" disabled={!canSend || sending} onClick={send}>{sending ? "Envoi…" : "Signer et envoyer"}</button>
        </section>
      </aside>

      <div ref={pagesRef} className={`min-w-0 flex-1 bg-[#f1f1ef] px-8 py-8 ${tool ? "[&_[data-overlay]]:cursor-crosshair" : ""}`}>
        <div className="mb-4 hidden text-center text-sm text-ink-soft max-lg:block">L'éditeur de zones s'utilise sur un écran plus large.</div>
        {pdf && width > 0 && (
          <PdfPages file={pdf} width={width} overlay={(page, vp) => (
            <div data-overlay className="absolute inset-0" onPointerDown={(e) => placeField(page, vp, e)}>
              {fields.filter((f) => f.page === page).map((f) => (
                <FieldBox key={f.id} field={f} rect={pdfRectToScreen(f, vp)} who={who(f.role)} value={values[f.id]}
                  editable selected={selected === f.id}
                  onSelect={() => setSelected(f.id)}
                  onActivate={() => f.role === "owner" && f.type !== "date" && setDialog(f)}
                  onChange={(rect) => setFields((fs) => fs.map((x) => (x.id === f.id ? { ...x, ...screenRectToPdf(rect, vp) } : x)))}
                  onDelete={() => removeField(f.id)} />
              ))}
            </div>
          )} />
        )}
      </div>

      {dialog && (
        <ValueDialog kind={dialog.type === "signature" ? "signature" : "text"} defaultName={record?.signers[0].name ?? ""}
          onClose={() => setDialog(null)}
          onConfirm={(v) => {
            // A signature also fills the owner's other, still empty, signature fields.
            const same = v.kind === "image" ? fields.filter((f) => f.role === "owner" && f.type === "signature").map((f) => f.id) : [];
            setValues((vals) => ({ ...Object.fromEntries(same.filter((id) => !vals[id]).map((id) => [id, v])), ...vals, [dialog.id]: v }));
            setDialog(null);
          }} />
      )}
    </Shell>
  );
}
