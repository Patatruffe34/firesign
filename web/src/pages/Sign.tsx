import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import type { Field, FieldValue } from "@shared/types";
import { api, errorMessage, type SigningSession } from "../lib/api";
import { pdfRectToScreen } from "../lib/coords";
import { useWidth } from "../lib/useWidth";
import { PdfPages, type PdfFile } from "../components/PdfPages";
import { FieldBox } from "../components/FieldBox";
import { ValueDialog } from "../components/SignatureInput";
import { Logo } from "../components/Shell";

type Phase = "loading" | "invalid" | "error" | "form" | "done" | "declined";

const readToken = () => new URLSearchParams(location.hash.slice(1)).get("t") ?? "";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="flex h-11 items-center gap-2 px-4 text-sm font-medium">
        <Logo />Firesign
      </header>
      <main className="mx-auto max-w-[1120px] px-4 pb-8 pt-6 sm:px-12">{children}</main>
    </div>
  );
}

function Message({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <Frame>
      <div className="rise mx-auto max-w-md py-16 text-center">
        <div className="text-5xl">{icon}</div>
        <h1 className="mt-5 text-2xl font-bold">{title}</h1>
        <p className="mt-3 text-ink-soft">{text}</p>
      </div>
    </Frame>
  );
}

export default function Sign() {
  const { docId = "" } = useParams();
  const [token] = useState(readToken);
  const [phase, setPhase] = useState<Phase>(() => token ? "loading" : "invalid");
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState<SigningSession | null>(null);
  const [file, setFile] = useState<PdfFile | null>(null);
  const [values, setValues] = useState<Record<string, FieldValue>>({});
  const [dialog, setDialog] = useState<Field | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [pagesRef, pagesWidth] = useWidth<HTMLDivElement>();

  useEffect(() => {
    // Keep the token out of the address bar, history and screenshots.
    if (location.hash) history.replaceState(null, "", location.pathname);
    if (!token) return;
    let cancelled = false;
    api.getSigningSession({ docId, token })
      .then((s) => {
        if (cancelled) return;
        setSession(s);
        setFile({ data: Uint8Array.from(atob(s.pdfBase64), (c) => c.charCodeAt(0)) });
        setPhase("form");
      })
      .catch((e) => {
        if (cancelled) return;
        setError(errorMessage(e));
        setPhase(e?.code === "functions/not-found" ? "invalid" : "error");
      });
    return () => { cancelled = true; };
  }, [docId, token, attempt]);

  const todo = useMemo(() => session?.fields.filter((f) => f.type !== "date") ?? [], [session]);
  const remaining = todo.filter((f) => !values[f.id]).length;
  const canSign = !!session && remaining === 0 && consent && !busy;

  const submit = async () => {
    setBusy(true); setError("");
    try { await api.submitSignature({ docId, token, values, consent: true }); setPhase("done"); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  const decline = async () => {
    setBusy(true); setError("");
    try { await api.declineDocument({ docId, token, reason: reason.trim() || undefined }); setPhase("declined"); }
    catch (e) { setError(errorMessage(e)); setBusy(false); }
  };

  if (phase === "invalid") return <Message icon="🔒" title="Ce lien n'est plus valide." text="Le document a peut-être déjà été signé, annulé, ou le lien a expiré. Contactez la personne qui vous l'a envoyé." />;
  if (phase === "error") return <Frame><div className="py-16 text-center"><p role="alert">{error}</p><button className="btn-primary mt-4" onClick={() => { setPhase("loading"); setError(""); setAttempt((n) => n + 1); }}>Réessayer</button></div></Frame>;
  if (phase === "done") return <Message icon="✅" title="Merci, c'est signé." text="Votre signature a été enregistrée. Si vous ne recevez pas le PDF par email, contactez l'expéditeur." />;
  if (phase === "declined") return <Message icon="✋" title="Refus enregistré" text="Votre refus a été enregistré. Vous pouvez fermer cette page." />;

  const width = Math.max(0, Math.min(pagesWidth - (pagesWidth > 600 ? 64 : 24), 820));

  return (
    <Frame>
      {phase === "loading" || !session ? <p className="py-20 text-center text-ink-soft">Ouverture du document…</p> : (
        <>
          <div className="rise">
            <p className="text-sm text-ink-soft">{session.ownerName} vous invite à signer</p>
            <h1 className="mt-1 text-[28px] font-bold leading-tight sm:text-[32px]">{session.title}</h1>
            <p className="mt-2 text-ink-soft">
              Lisez le document, puis cliquez sur {todo.length > 1 ? "les zones rouges" : "la zone rouge"} pour signer.
            </p>
          </div>

          <div ref={pagesRef} className="-mx-4 mt-6 mb-40 bg-sidebar px-3 py-4 sm:mx-0 sm:rounded-lg sm:p-8">
            {file && width > 0 && (
              <PdfPages file={file} width={width} overlay={(page, vp) => session.fields.filter((f) => f.page === page).map((f) => (
                <FieldBox key={f.id} field={f} rect={pdfRectToScreen(f, vp)} who={session.signerName}
                  value={f.type === "date" ? { kind: "text", text: "Date automatique" } : values[f.id]}
                  highlight={f.type !== "date" && !values[f.id]}
                  onActivate={() => f.type !== "date" && setDialog(f)} />
              ))} />
            )}
          </div>

          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-paper-line bg-paper/95 shadow-[0_-4px_12px_rgba(15,15,15,0.04)] backdrop-blur">
            <div className="mx-auto flex max-w-[1120px] flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-12">
              {declining ? (
                <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                  <input className="input" maxLength={500} placeholder="Motif du refus (facultatif)" aria-label="Motif du refus" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <div className="flex gap-2">
                    <button className="btn-secondary" onClick={() => setDeclining(false)}>Retour</button>
                    <button className="btn-primary whitespace-nowrap" disabled={busy} onClick={decline}>Confirmer le refus</button>
                  </div>
                </div>
              ) : (
                <>
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-seal" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                    <span>J'ai lu le document et j'accepte de le signer électroniquement.</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button className="btn-ghost text-xs" onClick={() => setDeclining(true)}>Refuser de signer</button>
                    <button className="btn-primary px-5" disabled={!canSign} onClick={submit}>
                      {busy ? "Signature…" : remaining ? `${remaining} zone${remaining > 1 ? "s" : ""} à remplir` : "Signer"}
                    </button>
                  </div>
                </>
              )}
            </div>
            {error && <p className="mx-auto max-w-[1120px] px-4 pb-3 text-sm text-danger sm:px-12">{error}</p>}
          </div>
        </>
      )}

      {dialog && session && (
        <ValueDialog kind={dialog.type === "signature" ? "signature" : "text"} defaultName={session.signerName}
          onClose={() => setDialog(null)}
          onConfirm={(v) => {
            const same = v.kind === "image" ? session.fields.filter((f) => f.type === "signature").map((f) => f.id) : [];
            setValues((vals) => ({ ...Object.fromEntries(same.filter((id) => !vals[id]).map((id) => [id, v])), ...vals, [dialog.id]: v }));
            setDialog(null);
          }} />
      )}
    </Frame>
  );
}
