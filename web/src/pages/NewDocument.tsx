import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { collection, doc, setDoc } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
import type { DocRecord } from "@shared/types";
import { originalPath } from "@shared/config";
import { db, storage } from "../lib/firebase";
import { useAuth } from "../lib/useAuth";
import { checkPdf } from "../lib/pdfCheck";
import { PageTitle, Shell } from "../components/Shell";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function NewDocument() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [title, setTitle] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const pick = async (f?: File | null) => {
    if (!f) return;
    setFileError("");
    const res = await checkPdf(f);
    if (!res.ok) { setFile(null); setFileError(res.reason); return; }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.pdf$/i, ""));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!file) return setError("Ajoutez un PDF.");
    if (!EMAIL_RE.test(email.trim())) return setError("L'email du signataire n'est pas valide.");
    if (email.trim().toLowerCase() === user!.email?.toLowerCase()) return setError("Le signataire doit être une autre personne que vous.");
    setBusy(true);
    let step = "création du document";
    try {
      const d = doc(collection(db, "documents"));
      const data: DocRecord = {
        title: title.trim(), status: "draft", createdAt: new Date().toISOString(), originalPath: originalPath(d.id),
        signers: [
          { role: "owner", name: user!.displayName || user!.email!, email: user!.email! },
          { role: "signer", name: name.trim(), email: email.trim() },
        ],
        fields: [],
      };
      await setDoc(d, data);
      step = "dépôt du PDF";
      await uploadBytes(ref(storage, data.originalPath), file, { contentType: "application/pdf" });
      navigate(`/edit/${d.id}`);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "inconnu";
      console.error(step, err);
      setError(`Le document n'a pas pu être créé (${step} : ${code}). Réessayez.`);
      setBusy(false);
    }
  };

  return (
    <Shell crumbs={[{ label: "Documents", to: "/" }, { label: "Nouveau" }]}>
      <form onSubmit={submit}>
        <PageTitle icon="📎" title="Nouveau document">Déposez le PDF à signer et indiquez qui doit le signer avec vous.</PageTitle>

        <label
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
          className={`mt-8 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors ${over ? "border-seal bg-[#e7f3f8]" : "border-border bg-sidebar hover:bg-paper-dark"}`}>
          <input type="file" accept="application/pdf,.pdf" className="sr-only" aria-label="Fichier PDF" onChange={(e) => pick(e.target.files?.[0])} />
          {file ? (
            <>
              <span className="text-2xl">📄</span><span className="mt-2 font-medium">{file.name}</span>
              <span className="mt-1 text-sm text-ink-soft">{file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} Ko` : `${(file.size / 1024 / 1024).toFixed(1)} Mo`} · cliquez pour changer</span>
            </>
          ) : (
            <>
              <span className="text-2xl">⬆️</span><span className="mt-2 font-medium">Déposez votre PDF ici</span>
              <span className="mt-1 text-sm text-ink-soft">ou cliquez pour le choisir · 10 Mo maximum</span>
            </>
          )}
        </label>
        {fileError && <div className="callout mt-2 bg-[#fdebec] text-[#5d1715]">{fileError}</div>}

        <div className="mt-8 grid gap-6">
          <div>
            <label className="label" htmlFor="title">Titre du document</label>
            <input id="title" className="input" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-base font-semibold">Qui signe avec vous ?</legend>
            <div>
              <label className="label" htmlFor="sname">Nom</label>
              <input id="sname" className="input" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="semail">Email</label>
              <input id="semail" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </fieldset>
        </div>

        {error && <div className="callout mt-4 bg-[#fdebec] text-[#5d1715]">{error}</div>}
        <div className="mt-8 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => navigate("/")}>Annuler</button>
          <button className="btn-primary" disabled={busy || !file}>{busy ? "Création…" : "Placer les zones de signature"}</button>
        </div>
      </form>
    </Shell>
  );
}
