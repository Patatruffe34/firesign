import { Suspense, useState, type ReactNode } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import type { ViewportLike } from "../lib/coords";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

type PageProxy = { getViewport(o: { scale: number }): ViewportLike & { width: number } };

/** A PDF source for <PdfPages>. Create it once (e.g. in state): react-pdf caches loading by object identity. */
export type PdfFile = { data: Uint8Array };

const Loading = () => <p className="py-20 text-center text-ink-soft">Ouverture du document…</p>;

/** Renders every page of a PDF at `width` px, with an absolutely positioned overlay per page. */
export function PdfPages(props: { file: PdfFile; width: number; overlay: (page: number, vp: ViewportLike) => ReactNode }) {
  // react-pdf 11 suspends while loading; keep that local instead of blanking the whole route.
  return <Suspense fallback={<Loading />}><Pages {...props} /></Suspense>;
}

function Pages({ file, width, overlay }: { file: PdfFile; width: number; overlay: (page: number, vp: ViewportLike) => ReactNode }) {
  const [numPages, setNumPages] = useState(0);
  const [pages, setPages] = useState<Record<number, PageProxy>>({});

  return (
    <Document file={file} onLoadSuccess={({ numPages }) => setNumPages(numPages)}
      loading={<Loading />}
      error={<p className="py-20 text-center text-seal">Impossible d'afficher ce PDF.</p>}>
      <div className="flex flex-col items-center gap-8">
        {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => {
          const proxy = pages[n];
          const vp = proxy && width ? proxy.getViewport({ scale: width / proxy.getViewport({ scale: 1 }).width }) : undefined;
          return (
            <div key={n} className="relative bg-white shadow-[0_0_0_1px_rgba(15,15,15,0.06),0_2px_4px_rgba(15,15,15,0.06)]" style={{ width }} data-page={n}>
              <Page pageNumber={n} width={width} renderTextLayer={false} renderAnnotationLayer={false}
                onLoadSuccess={(p) => setPages((prev) => ({ ...prev, [n]: p as unknown as PageProxy }))} />
              {vp && <div className="absolute inset-0">{overlay(n, vp)}</div>}
              <span className="absolute -bottom-5 left-0 right-0 text-center text-[11px] text-ink-faint">{n}</span>
            </div>
          );
        })}
      </div>
    </Document>
  );
}
