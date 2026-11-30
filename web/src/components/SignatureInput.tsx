import { useEffect, useRef, useState } from "react";
import SignaturePad from "signature_pad";
import type { FieldValue } from "@shared/types";

const MAX_W = 600, MAX_H = 200;

/** Crops transparent margins and scales down to at most 600×200; returns PNG base64 (no data: prefix). */
function trimToPng(src: HTMLCanvasElement): string | null {
  const ctx = src.getContext("2d")!;
  const { width, height } = src;
  const px = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (px[(y * width + x) * 4 + 3] > 8) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0) return null;
  const pad = 6;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const scale = Math.min(1, MAX_W / w, MAX_H / h);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w * scale)); out.height = Math.max(1, Math.round(h * scale));
  out.getContext("2d")!.drawImage(src, minX, minY, w, h, 0, 0, out.width, out.height);
  return out.toDataURL("image/png").split(",")[1];
}

function DrawPad({ onChange }: { onChange: (png: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  useEffect(() => {
    const c = canvas.current!;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio;
    c.getContext("2d")!.scale(ratio, ratio);
    const p = new SignaturePad(c, { penColor: "#17233a", minWidth: 0.9, maxWidth: 2.6 });
    p.addEventListener("endStroke", () => onChange(p.isEmpty() ? null : trimToPng(c)));
    pad.current = p;
    return () => p.off();
  }, [onChange]);
  return (
    <div>
      <div className="relative rounded-lg bg-white shadow-[inset_0_0_0_1px_rgba(15,15,15,0.1)]">
        <canvas ref={canvas} aria-label="Zone de dessin de la signature" className="h-48 w-full touch-none" />
        <div className="pointer-events-none absolute bottom-10 left-6 right-6 border-b border-dashed border-paper-line" />
        <span className="pointer-events-none absolute bottom-3 left-6 text-xs text-ink-soft/60">Signez ici</span>
      </div>
      <button type="button" className="btn-ghost mt-1 -ml-2" onClick={() => { pad.current?.clear(); onChange(null); }}>Effacer</button>
    </div>
  );
}

function TypePad({ initial, onChange }: { initial: string; onChange: (png: string | null) => void }) {
  const [name, setName] = useState(initial);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const font = '600 88px "Dancing Script"';
      await document.fonts.load(font);
      if (cancelled) return;
      const c = document.createElement("canvas");
      c.width = 1400; c.height = 220;
      const ctx = c.getContext("2d")!;
      ctx.font = font; ctx.fillStyle = "#17233a"; ctx.textBaseline = "middle";
      ctx.fillText(name.trim(), 20, 110);
      onChange(name.trim() ? trimToPng(c) : null);
    })();
    return () => { cancelled = true; };
  }, [name, onChange]);
  return (
    <div>
      <input className="input" aria-label="Nom à utiliser comme signature" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      <div className="mt-3 grid h-36 place-items-center overflow-hidden rounded-lg bg-white px-4 shadow-[inset_0_0_0_1px_rgba(15,15,15,0.1)]">
        <span className="truncate font-script text-5xl text-ink">{name || " "}</span>
      </div>
    </div>
  );
}

/** Modal to capture a signature (drawn or typed) or a short text. */
export function ValueDialog({ kind, defaultName, onConfirm, onClose }: { kind: "signature" | "text"; defaultName: string; onConfirm: (v: FieldValue) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"draw" | "type">("draw");
  const [png, setPng] = useState<string | null>(null);
  const [text, setText] = useState("");
  const ready = kind === "signature" ? !!png : !!text.trim();

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-[rgba(15,15,15,0.4)] p-0 sm:place-items-center sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={kind === "signature" ? "Votre signature" : "Votre texte"} className="rise w-full max-w-lg rounded-t-xl bg-surface p-5 shadow-[0_0_0_1px_rgba(15,15,15,0.05),0_5px_10px_rgba(15,15,15,0.1),0_15px_40px_rgba(15,15,15,0.2)] sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-base font-semibold">{kind === "signature" ? "Votre signature" : "Votre texte"}</h2>
        {kind === "signature" ? (
          <>
            <div className="mt-3 flex gap-1 border-b border-paper-line text-sm">
              {(["draw", "type"] as const).map((t) => (
                <button key={t} type="button" onClick={() => { setTab(t); setPng(null); }}
                  className={`-mb-px border-b-2 px-2 pb-2 ${tab === t ? "border-ink text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}>{t === "draw" ? "Dessiner" : "Taper"}</button>
              ))}
            </div>
            <div className="mt-4">{tab === "draw" ? <DrawPad onChange={setPng} /> : <TypePad initial={defaultName} onChange={setPng} />}</div>
          </>
        ) : (
          <input autoFocus className="input mt-4" aria-label="Texte du champ" maxLength={200} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ready && onConfirm({ kind: "text", text: text.trim() })} />
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
          <button type="button" className="btn-primary" disabled={!ready}
            onClick={() => onConfirm(kind === "signature" ? { kind: "image", pngBase64: png! } : { kind: "text", text: text.trim() })}>Valider</button>
        </div>
      </div>
    </div>
  );
}
