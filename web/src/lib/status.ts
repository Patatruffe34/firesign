import type { DocStatus } from "@shared/types";

/** Notion "select" colors. */
export const STATUS: Record<DocStatus, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-[#e3e2e080] text-[#32302c]" },
  pending: { label: "En attente", cls: "bg-[#fdecc8] text-[#402c1b]" },
  signed: { label: "Signé", cls: "bg-[#dbeddb] text-[#1c3829]" },
  declined: { label: "Refusé", cls: "bg-[#ffe2dd] text-[#5d1715]" },
  cancelled: { label: "Annulé", cls: "bg-[#e3e2e080] text-[#787774]" },
  expired: { label: "Expiré", cls: "bg-[#eee0da] text-[#442a1e]" },
};

export const fmtDate = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—";
export const fmtDay = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)) : "—";
