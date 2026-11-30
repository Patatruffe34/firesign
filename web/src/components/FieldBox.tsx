import { useRef, type PointerEvent as RPE } from "react";
import type { Field, FieldValue } from "@shared/types";
import type { ScreenRect } from "../lib/coords";

const TYPE_LABEL: Record<Field["type"], string> = { signature: "Signature", date: "Date", text: "Texte" };

interface Props {
  field: Field; rect: ScreenRect; who: string; value?: FieldValue;
  editable?: boolean; selected?: boolean; highlight?: boolean;
  onSelect?: () => void; onActivate?: () => void;
  onChange?: (rect: ScreenRect) => void; onDelete?: () => void;
}

/** A field drawn over a PDF page. When editable it can be dragged, resized and deleted. */
export function FieldBox({ field, rect, who, value, editable, selected, highlight, onSelect, onActivate, onChange, onDelete }: Props) {
  const drag = useRef<{ mode: "move" | "resize"; x: number; y: number; start: ScreenRect; moved: boolean } | null>(null);
  const owner = field.role === "owner";
  const tone = owner ? "border-sign-owner bg-sign-owner/8 text-sign-owner" : "border-sign-signer bg-sign-signer/8 text-sign-signer";

  const down = (mode: "move" | "resize") => (e: RPE) => {
    e.stopPropagation();
    onSelect?.();
    if (!editable) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, start: rect, moved: false };
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
    onChange?.(d.mode === "move"
      ? { ...d.start, left: d.start.left + dx, top: d.start.top + dy }
      : { ...d.start, width: Math.max(24, d.start.width + dx), height: Math.max(14, d.start.height + dy) });
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onActivate?.();
  };

  return (
    <div
      role="button" tabIndex={0} aria-label={`${TYPE_LABEL[field.type]} — ${who}`} data-field={field.id} data-role={field.role}
      onPointerDown={down("move")} onPointerMove={move} onPointerUp={up}
      onClick={(e) => { e.stopPropagation(); if (!editable) onActivate?.(); }}
      onKeyDown={(e) => { if (e.key === "Enter") onActivate?.(); if (editable && (e.key === "Delete" || e.key === "Backspace")) onDelete?.(); }}
      className={`group absolute flex touch-none select-none items-center justify-center rounded-[3px] border-[1.5px] ${value ? "border-dashed bg-transparent" : tone} ${tone.split(" ")[0]} ${editable ? "cursor-move" : "cursor-pointer"} ${selected ? "ring-2 ring-offset-1 ring-ink/60" : ""} ${highlight ? "animate-pulse" : ""}`}
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
    >
      {value?.kind === "image" ? (
        <img src={`data:image/png;base64,${value.pngBase64}`} alt="Signature" className="pointer-events-none max-h-full max-w-full object-contain" />
      ) : value?.kind === "text" ? (
        <span className="pointer-events-none truncate px-1 text-[11px] text-ink">{value.text}</span>
      ) : (
        <span className="pointer-events-none truncate px-1 text-[10px] font-semibold uppercase tracking-wider">
          {TYPE_LABEL[field.type]} · {who}
        </span>
      )}
      {editable && (
        <>
          <button type="button" aria-label="Supprimer la zone" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
            className="absolute -right-2.5 -top-2.5 hidden h-5 w-5 place-items-center rounded-full bg-ink text-[11px] leading-none text-paper group-hover:grid">×</button>
          <span onPointerDown={down("resize")} onPointerMove={move} onPointerUp={up}
            className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border border-white bg-current" />
        </>
      )}
    </div>
  );
}
