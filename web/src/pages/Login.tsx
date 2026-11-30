import { useState } from "react";
import { Navigate } from "react-router-dom";
import { GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup, signOut } from "firebase/auth";
import { auth, useEmulators } from "../lib/firebase";
import { useAuth } from "../lib/useAuth";
import { Logo } from "../components/Shell";

export default function Login() {
  const { user, isOwner, loading } = useAuth();
  const [error, setError] = useState("");
  if (loading) return null;
  if (user && isOwner) return <Navigate to="/" replace />;

  const google = async () => {
    setError("");
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch { setError("La connexion a échoué."); }
  };

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="rise w-full max-w-sm text-center">
        <Logo className="mx-auto h-12 w-12" />
        <h1 className="mt-5 text-2xl font-bold">Firesign</h1>
        <p className="mt-1 text-ink-soft">Faire signer un document, simplement.</p>

        {user && !isOwner ? (
          <div className="callout mt-8 flex-col gap-1 text-left">
            <p className="font-medium">Accès réservé</p>
            <p className="mt-1 text-sm text-ink-soft">Le compte {user.email} n'est pas autorisé à utiliser Firesign.</p>
            <button className="btn-secondary mt-3 self-start" onClick={() => signOut(auth)}>Changer de compte</button>
          </div>
        ) : (
          <button className="btn-secondary mt-8 h-10 w-full" onClick={google}>
            <svg viewBox="0 0 18 18" className="h-4 w-4" aria-hidden><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.96 8.96 0 0 0 9 0 9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"/></svg>
            Continuer avec Google
          </button>
        )}
        {error && <p className="mt-3 text-sm text-seal">{error}</p>}
        {useEmulators && !user && <DevLogin />}
      </div>
    </div>
  );
}

/** Emulator-only email/password login, used by local testing. Not shipped in production builds. */
function DevLogin() {
  const [email, setEmail] = useState("owner@example.test");
  return (
    <form className="mt-8 border-t border-paper-line pt-6 text-left" onSubmit={(e) => { e.preventDefault(); signInWithEmailAndPassword(auth, email, "password123"); }}>
      <label className="label">Connexion émulateur</label>
      <div className="flex gap-2">
        <input className="input" aria-label="Email de test" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-secondary">Entrer</button>
      </div>
    </form>
  );
}
