import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { signOut } from "firebase/auth";
import { auth } from "../lib/firebase";
import { useAuth } from "../lib/useAuth";

/** Firesign mark: a signature stroke on a dark rounded square. */
export function Logo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect width="24" height="24" rx="6" fill="#37352f" />
      <path d="M5.5 15.5c2.2-.4 3-5.5 5-5.5 1.6 0 .4 4.6 2.3 4.6 1.2 0 1.6-2.2 2.8-2.2.9 0 1 1.3 2.9 1.1" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 18.2h12" stroke="#fff" strokeOpacity=".45" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** Seal kept as an alias for pages that still import it. */
export const Seal = Logo;

function Avatar({ name }: { name: string }) {
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return <span className="grid h-6 w-6 place-items-center rounded-full bg-[#e3e2e0] text-[11px] font-medium text-ink">{initials || "?"}</span>;
}

function AccountMenu() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  if (!user) return null;
  const name = user.displayName || user.email || "";
  return (
    <div ref={ref} className="relative">
      <button className="btn-ghost h-7 gap-2 px-1.5 text-ink" onClick={() => setOpen((o) => !o)} aria-label="Compte">
        <Avatar name={name} />
        <span className="hidden max-w-40 truncate sm:inline">{name}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-50 w-56 rounded-lg bg-surface p-1 text-sm shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_3px_6px_rgba(15,15,15,0.1),0_9px_24px_rgba(15,15,15,0.2)]">
          <p className="truncate px-2 py-1.5 text-xs text-ink-soft">{user.email}</p>
          <button className="w-full rounded px-2 py-1.5 text-left hover:bg-hover" onClick={() => signOut(auth)}>Se déconnecter</button>
        </div>
      )}
    </div>
  );
}

export interface Crumb { label: string; to?: string }

export function Shell({ children, crumbs = [], full = false, wide = false }: { children: ReactNode; crumbs?: Crumb[]; full?: boolean; wide?: boolean }) {
  const { isOwner } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center justify-between bg-paper/90 px-3 backdrop-blur">
        <nav className="flex min-w-0 items-center gap-0.5 text-sm" aria-label="Fil d'Ariane">
          <Link to="/" className="btn-ghost h-7 gap-2 px-1.5 font-medium text-ink"><Logo />Firesign</Link>
          {crumbs.map((c, i) => (
            <span key={i} className="flex min-w-0 items-center gap-0.5">
              <span className="text-ink-faint">/</span>
              {c.to ? <Link to={c.to} className="btn-ghost h-7 truncate px-1.5 text-ink">{c.label}</Link>
                : <span className="truncate px-1.5 text-ink">{c.label}</span>}
            </span>
          ))}
        </nav>
        {isOwner && <AccountMenu />}
      </header>
      {full ? <div className="flex min-h-0 flex-1">{children}</div>
        : <main className={`mx-auto w-full flex-1 px-6 pb-24 pt-12 sm:px-10 ${wide ? "max-w-[1320px]" : "max-w-[1120px]"}`}>{children}</main>}
    </div>
  );
}

/** Notion-style page heading: big icon, title, optional description. */
export function PageTitle({ icon, title, children }: { icon: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="rise">
      <div className="mb-2 text-[56px] leading-none">{icon}</div>
      <h1 className="text-[32px] font-bold leading-tight text-ink">{title}</h1>
      {children && <div className="mt-1 text-ink-soft">{children}</div>}
    </div>
  );
}
