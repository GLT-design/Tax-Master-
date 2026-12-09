import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { decodeTextBufferSmart, formatBytesCompact } from '../../utils/suiteUploadKit';

if (typeof (Promise as any).try !== 'function') {
  (Promise as any).try = function (fn: any, ...args: any[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}
if ((pdfjsLib as any)?.GlobalWorkerOptions && !(pdfjsLib as any).GlobalWorkerOptions.workerSrc) {
  (pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
}

interface InvoiceDocumentCanvasViewerProps {
  blob?: Blob | null;
  fileName: string;
  mimeType?: string;
  fallbackText?: string;
  loading?: boolean;
  onRequestVaultFetch?: () => void;
  hasVaultFile?: boolean;
  maxHeightClass?: string;
}

function getExtLower(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export const InvoiceDocumentCanvasViewer: React.FC<InvoiceDocumentCanvasViewerProps> = ({
  blob,
  fileName,
  mimeType,
  fallbackText,
  loading = false,
  onRequestVaultFetch,
  hasVaultFile = false,
  maxHeightClass = 'h-[560px]',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [pageNum, setPageNum] = useState<number>(1);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [renderMode, setRenderMode] = useState<'worker' | 'in-thread' | null>(null);
  const [pdfError, setPdfError] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [sheetRows, setSheetRows] = useState<string[][] | null>(null);
  const [textPreview, setTextPreview] = useState<string>('');

  const ext = getExtLower(fileName);
  const effectiveMime = (mimeType || blob?.type || '').toLowerCase();
  const isPdf = ext === 'pdf' || effectiveMime.includes('pdf');
  const isImage =
    effectiveMime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'gif'].includes(ext);
  const isSpreadsheet = ['csv', 'xlsx', 'xls'].includes(ext);

  // Load source Blob whenever file changes
  useEffect(() => {
    let cancelled = false;
    let createdObjUrl: string | null = null;
    let activePdf: any = null;

    setPdfDoc(null);
    setNumPages(1);
    setPageNum(1);
    setPdfError('');
    setRenderMode(null);
    setImageUrl(null);
    setSheetRows(null);
    setTextPreview('');

    if (!blob) {
      return;
    }

    const loadBlob = async () => {
      try {
        if (isImage) {
          createdObjUrl = URL.createObjectURL(blob);
          if (!cancelled) setImageUrl(createdObjUrl);
          return;
        }

        const ab = await blob.arrayBuffer();
        const u8 = new Uint8Array(ab);

        if (isPdf) {
          // 1) Try local bundled pdf.js worker; 2) fall back to in-thread WorkerMessageHandler
          let doc: any = null;
          try {
            if ((pdfjsLib as any).GlobalWorkerOptions) {
              (pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
            }
            const task = (pdfjsLib as any).getDocument({ data: u8.slice() });
            doc = await task.promise;
            if (!cancelled) setRenderMode('worker');
          } catch {
            if (!(globalThis as any).pdfjsWorker) {
              (globalThis as any).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs');
            }
            const fallbackTask = (pdfjsLib as any).getDocument({ data: u8.slice() });
            doc = await fallbackTask.promise;
            if (!cancelled) setRenderMode('in-thread');
          }

          if (cancelled) {
            void doc?.destroy?.();
            return;
          }
          activePdf = doc;
          setPdfDoc(doc);
          setNumPages(doc.numPages || 1);
          setPageNum(1);
          return;
        }

        if (isSpreadsheet) {
          try {
            const wb = XLSX.read(u8, { type: 'array' });
            const firstSheet = wb.SheetNames[0];
            if (firstSheet) {
              const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[firstSheet], {
                header: 1,
                defval: '',
              });
              if (!cancelled) {
                setSheetRows(rows.slice(0, 120).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : [])));
              }
              return;
            }
          } catch {
            // fall through to text preview
          }
        }

        const decoded = decodeTextBufferSmart(u8);
        if (ext === 'json') {
          try {
            const formatted = JSON.stringify(JSON.parse(decoded), null, 2);
            if (!cancelled) setTextPreview(formatted.slice(0, 40000));
            return;
          } catch {
            // keep raw
          }
        }
        if (!cancelled) setTextPreview(decoded.slice(0, 40000));
      } catch (err: any) {
        if (!cancelled) {
          setPdfError(err?.message || 'Unable to render preview for this document format.');
        }
      }
    };

    void loadBlob();

    return () => {
      cancelled = true;
      if (createdObjUrl) URL.revokeObjectURL(createdObjUrl);
      if (activePdf?.destroy) {
        void activePdf.destroy();
      }
    };
  }, [blob, ext, isImage, isPdf, isSpreadsheet]);

  // Render active PDF page onto HiDPI canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: any = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled || !canvasRef.current) return;
        const baseScale = zoomPct / 100;
        const viewport = page.getViewport({ scale: baseScale * 1.15 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setPdfError(err?.message || 'Could not render PDF page.');
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask?.cancel) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNum, zoomPct]);

  const handleDownloadSource = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'invoice-source';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
      {/* Compact Viewer Controls Header */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0 flex items-center gap-2">
          <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[200px]" title={fileName}>
            {fileName}
          </span>
          {blob && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
              · {formatBytesCompact(blob.size)}
            </span>
          )}
          {renderMode && isPdf && (
            <span className="text-[10.5px] text-slate-500 whitespace-nowrap">
              · PDF ({renderMode === 'worker' ? 'Worker' : 'Fallback'})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isPdf && pdfDoc && (
            <div className="inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 px-1 py-0.5">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded disabled:opacity-40 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums text-[11px] px-1">
                {pageNum}/{numPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= numPages}
                onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded disabled:opacity-40 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {(isPdf || isImage) && blob && (
            <div className="inline-flex items-center gap-0.5 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 px-1 py-0.5">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(50, z - 15))}
                className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded cursor-pointer"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums text-[11px] px-1">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(200, z + 15))}
                className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded cursor-pointer"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoomPct !== 100 && (
                <button
                  type="button"
                  onClick={() => setZoomPct(100)}
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded cursor-pointer"
                  aria-label="Reset zoom"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {blob && (
            <button
              type="button"
              onClick={handleDownloadSource}
              className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3 h-3" /> File
            </button>
          )}
        </div>
      </div>

      {/* Viewport */}
      <div className={`${maxHeightClass} overflow-auto bg-slate-100 dark:bg-slate-950 p-3 flex flex-col items-center justify-start`}>
        {loading && (
          <div className="my-auto text-xs text-slate-500 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" /> Loading original document from Vault...
          </div>
        )}

        {!loading && !blob && (
          <div className="w-full h-full flex flex-col items-center justify-center text-center p-4 space-y-2.5 text-xs text-slate-500">
            <p className="max-w-sm">
              Original binary preview is not loaded in browser memory yet
              {hasVaultFile ? ' — load it directly from the Server Document Vault.' : '.'}
            </p>
            {hasVaultFile && onRequestVaultFetch && (
              <button
                type="button"
                onClick={onRequestVaultFetch}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                Load Original Document
              </button>
            )}
            {fallbackText && (
              <pre className="w-full text-left font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 overflow-auto max-h-64 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                {fallbackText}
              </pre>
            )}
          </div>
        )}

        {!loading && blob && pdfError && (
          <div className="my-auto p-4 text-center text-xs text-rose-700 dark:text-rose-300 space-y-2">
            <p className="font-semibold">Could not render visual preview ({pdfError})</p>
            <button
              type="button"
              onClick={handleDownloadSource}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer"
            >
              Download Original File
            </button>
          </div>
        )}

        {!loading && blob && !pdfError && isPdf && pdfDoc && (
          <div className="bg-white shadow-sm border border-slate-300 dark:border-slate-700 rounded overflow-hidden">
            <canvas ref={canvasRef} className="block max-w-none" />
          </div>
        )}

        {!loading && blob && imageUrl && (
          <img
            src={imageUrl}
            alt={fileName}
            referrerPolicy="no-referrer"
            style={{ width: `${zoomPct}%` }}
            className="max-w-none object-contain rounded border border-slate-300 dark:border-slate-700 bg-white"
          />
        )}

        {!loading && blob && sheetRows && (
          <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-auto">
            <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
              <tbody>
                {sheetRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={
                      rIdx === 0
                        ? 'bg-slate-100 dark:bg-slate-800 font-bold border-b border-slate-300 dark:border-slate-700'
                        : 'border-b border-slate-100 dark:border-slate-800/70'
                    }
                  >
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-2 py-1 whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && blob && !isPdf && !isImage && !sheetRows && textPreview && (
          <pre className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-auto whitespace-pre-wrap">
            {textPreview}
          </pre>
        )}
      </div>
    </div>
  );
};
