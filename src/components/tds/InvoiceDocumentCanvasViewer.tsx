import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  RefreshCw,
} from 'lucide-react';
import { decodeTextBufferSmart, formatBytesCompact } from '../../utils/suiteUploadKit';
import {
  InspectedExcelWorkbookResult,
  inspectExcelWorkbookComprehensive,
} from '../../utils/excelWorkbookInspector';
import { DocumentExtractedCellMeta } from '../../types';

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
  initialPage?: number;
  initialSheetName?: string;
  highlightCellRef?: string;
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
  initialPage,
  initialSheetName,
  highlightCellRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [pageNum, setPageNum] = useState<number>(initialPage && initialPage > 0 ? initialPage : 1);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [imgRotation, setImgRotation] = useState<number>(0);
  const [renderMode, setRenderMode] = useState<'worker' | 'in-thread' | null>(null);
  const [pdfError, setPdfError] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [excelResult, setExcelResult] = useState<InspectedExcelWorkbookResult | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState<number>(0);
  const [sheetPageIdx, setSheetPageIdx] = useState<number>(0);
  const [selectedCellMeta, setSelectedCellMeta] = useState<DocumentExtractedCellMeta | null>(null);
  const [csvRows, setCsvRows] = useState<string[][] | null>(null);
  const [textPreview, setTextPreview] = useState<string>('');

  const ext = getExtLower(fileName);
  const effectiveMime = (mimeType || blob?.type || '').toLowerCase();
  const isPdf = ext === 'pdf' || effectiveMime.includes('pdf');
  const isImage =
    effectiveMime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'gif', 'bmp'].includes(ext);
  const isExcel = ['xlsx', 'xlsm', 'xls'].includes(ext);
  const isCsv = ['csv', 'tsv'].includes(ext);

  useEffect(() => {
    if (initialPage && initialPage >= 1 && initialPage <= numPages) {
      setPageNum(initialPage);
    }
  }, [initialPage, numPages]);

  useEffect(() => {
    if (initialSheetName && excelResult) {
      const foundIdx = excelResult.worksheets.findIndex(
        (w) => w.name.toLowerCase() === initialSheetName.toLowerCase()
      );
      if (foundIdx >= 0) {
        setActiveSheetIdx(foundIdx);
        setSheetPageIdx(0);
      }
    }
  }, [initialSheetName, excelResult]);

  // Load source Blob whenever file changes
  useEffect(() => {
    let cancelled = false;
    let createdObjUrl: string | null = null;
    let activePdf: any = null;

    setPdfDoc(null);
    setNumPages(1);
    setPageNum(initialPage && initialPage > 0 ? initialPage : 1);
    setPdfError('');
    setRenderMode(null);
    setImageUrl(null);
    setExcelResult(null);
    setActiveSheetIdx(0);
    setSheetPageIdx(0);
    setSelectedCellMeta(null);
    setCsvRows(null);
    setTextPreview('');
    setImgRotation(0);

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
          const totalP = doc.numPages || 1;
          setNumPages(totalP);
          if (initialPage && initialPage >= 1 && initialPage <= totalP) {
            setPageNum(initialPage);
          } else {
            setPageNum(1);
          }
          return;
        }

        if (isExcel) {
          try {
            const inspected = await inspectExcelWorkbookComprehensive(ab);
            if (!cancelled && inspected.worksheets.length > 0) {
              setExcelResult(inspected);
              if (initialSheetName) {
                const idx = inspected.worksheets.findIndex(
                  (w) => w.name.toLowerCase() === initialSheetName.toLowerCase()
                );
                if (idx >= 0) setActiveSheetIdx(idx);
              }
              return;
            }
          } catch {
            // fallback to text preview
          }
        }

        const decoded = decodeTextBufferSmart(u8);
        if (isCsv) {
          const delim = ext === 'tsv' ? '\t' : ',';
          const lines = decoded.split(/\r?\n/).filter((l) => l.trim().length > 0);
          const parsed = lines.map((line) => line.split(delim).map((c) => c.replace(/^"|"$/g, '').trim()));
          if (!cancelled) setCsvRows(parsed);
          return;
        }
        if (ext === 'json') {
          try {
            const formatted = JSON.stringify(JSON.parse(decoded), null, 2);
            if (!cancelled) setTextPreview(formatted.slice(0, 60000));
            return;
          } catch {
            // keep raw
          }
        }
        if (!cancelled) setTextPreview(decoded.slice(0, 60000));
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
  }, [blob, ext, isImage, isPdf, isExcel, isCsv]);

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

  const activeWorksheet = useMemo(
    () => (excelResult && excelResult.worksheets[activeSheetIdx]) || null,
    [excelResult, activeSheetIdx]
  );

  const SHEET_PAGE_SIZE = 100;
  const totalTabularRows = activeWorksheet ? activeWorksheet.rows.length : csvRows ? csvRows.length : 0;
  const maxSheetPages = Math.max(1, Math.ceil(totalTabularRows / SHEET_PAGE_SIZE));
  const safeSheetPage = Math.min(sheetPageIdx, maxSheetPages - 1);

  const visibleExcelSlice = useMemo(() => {
    if (!activeWorksheet) return { rows: [] as string[][], cellRefs: [] as DocumentExtractedCellMeta[][] };
    const start = safeSheetPage * SHEET_PAGE_SIZE;
    return {
      rows: activeWorksheet.rows.slice(start, start + SHEET_PAGE_SIZE),
      cellRefs: activeWorksheet.cellRefs.slice(start, start + SHEET_PAGE_SIZE),
    };
  }, [activeWorksheet, safeSheetPage]);

  const visibleCsvSlice = useMemo(() => {
    if (!csvRows) return [] as string[][];
    const start = safeSheetPage * SHEET_PAGE_SIZE;
    return csvRows.slice(start, start + SHEET_PAGE_SIZE);
  }, [csvRows, safeSheetPage]);

  const handleDownloadSource = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'document-source';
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
          {excelResult && (
            <span className="text-[10.5px] font-mono text-slate-500 whitespace-nowrap">
              · {excelResult.engine} · {excelResult.worksheets.length} sheet(s) · {excelResult.totalFormulasCount} formulas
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

          {isImage && blob && (
            <button
              type="button"
              onClick={() => setImgRotation((r) => (r + 90) % 360)}
              className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              title="Rotate 90 degrees"
            >
              <RotateCw className="w-3 h-3" /> 90°
            </button>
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

      {/* Excel Interactive Worksheet Switcher & Formula Bar */}
      {excelResult && activeWorksheet && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 space-y-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            {excelResult.worksheets.map((ws, idx) => (
              <button
                key={ws.name}
                type="button"
                onClick={() => {
                  setActiveSheetIdx(idx);
                  setSheetPageIdx(0);
                  setSelectedCellMeta(null);
                }}
                className={`px-2 py-1 rounded font-semibold cursor-pointer whitespace-nowrap ${
                  activeSheetIdx === idx
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                }`}
              >
                {ws.name}
                {ws.state !== 'visible' ? ` (${ws.state})` : ''}
              </button>
            ))}
          </div>

          {activeWorksheet.hiddenRowCount > 0 && (
            <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {activeWorksheet.hiddenRowCount} hidden row(s) detected in &quot;{activeWorksheet.name}&quot; — flagged below for audit verification.
              </span>
            </div>
          )}

          {(selectedCellMeta || highlightCellRef) && (
            <div className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                {activeWorksheet.name}!{selectedCellMeta?.address || highlightCellRef}
              </span>
              {selectedCellMeta?.formula && (
                <span className="text-emerald-700 dark:text-emerald-400">
                  fx {selectedCellMeta.formula}
                </span>
              )}
              {selectedCellMeta?.evaluatedValue !== undefined && (
                <span className="text-slate-600 dark:text-slate-300">
                  → Evaluated: {selectedCellMeta.evaluatedValue}
                </span>
              )}
              {selectedCellMeta?.isHiddenRow && (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  Hidden Row Cell
                </span>
              )}
            </div>
          )}
        </div>
      )}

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
            style={{ width: `${zoomPct}%`, transform: `rotate(${imgRotation}deg)` }}
            className="max-w-none object-contain rounded border border-slate-300 dark:border-slate-700 bg-white transition-transform"
          />
        )}

        {!loading && blob && activeWorksheet && (
          <div className="w-full space-y-2">
            <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-auto">
              <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 font-bold border-b border-slate-300 dark:border-slate-700">
                  <tr>
                    <th className="px-2 py-1 text-left text-slate-500">#</th>
                    {activeWorksheet.headers.map((h, hIdx) => (
                      <th key={hIdx} className="px-2 py-1 text-left whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleExcelSlice.rows.map((row, rIdx) => {
                    const rowMeta = visibleExcelSlice.cellRefs[rIdx] || [];
                    const isHidden = rowMeta.some((c) => c?.isHiddenRow);
                    return (
                      <tr
                        key={rIdx}
                        className={`border-b border-slate-100 dark:border-slate-800/70 ${
                          isHidden ? 'bg-amber-50/70 dark:bg-amber-950/20' : ''
                        }`}
                      >
                        <td className="px-2 py-1 text-slate-400 whitespace-nowrap">
                          {safeSheetPage * SHEET_PAGE_SIZE + rIdx + 1}
                          {isHidden ? ' (Hidden)' : ''}
                        </td>
                        {row.map((cell, cIdx) => {
                          const meta = rowMeta[cIdx];
                          const isTarget =
                            Boolean(highlightCellRef) &&
                            meta?.address?.toUpperCase() === highlightCellRef?.toUpperCase();
                          return (
                            <td
                              key={cIdx}
                              onClick={() => meta && setSelectedCellMeta(meta)}
                              title={meta?.formula ? `${meta.address}: ${meta.formula}` : meta?.address}
                              className={`px-2 py-1 whitespace-nowrap cursor-pointer hover:bg-sky-50 dark:hover:bg-sky-950/30 ${
                                isTarget ? 'bg-sky-100 dark:bg-sky-900/50 font-bold ring-1 ring-inset ring-sky-500' : ''
                              }`}
                            >
                              {cell}
                              {meta?.formula && (
                                <span className="ml-1 text-[9.5px] text-emerald-600 dark:text-emerald-400">
                                  fx
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {maxSheetPages > 1 && (
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300">
                <span>
                  Showing rows {safeSheetPage * SHEET_PAGE_SIZE + 1}–
                  {Math.min((safeSheetPage + 1) * SHEET_PAGE_SIZE, totalTabularRows)} of {totalTabularRows}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeSheetPage <= 0}
                    onClick={() => setSheetPageIdx((p) => Math.max(0, p - 1))}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeSheetPage >= maxSheetPages - 1}
                    onClick={() => setSheetPageIdx((p) => Math.min(maxSheetPages - 1, p + 1))}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {!loading && blob && !activeWorksheet && csvRows && (
          <div className="w-full space-y-2">
            <div className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-auto">
              <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                <tbody>
                  {visibleCsvSlice.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        rIdx === 0 && safeSheetPage === 0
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
            {maxSheetPages > 1 && (
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300">
                <span>
                  Showing rows {safeSheetPage * SHEET_PAGE_SIZE + 1}–
                  {Math.min((safeSheetPage + 1) * SHEET_PAGE_SIZE, totalTabularRows)} of {totalTabularRows}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeSheetPage <= 0}
                    onClick={() => setSheetPageIdx((p) => Math.max(0, p - 1))}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeSheetPage >= maxSheetPages - 1}
                    onClick={() => setSheetPageIdx((p) => Math.min(maxSheetPages - 1, p + 1))}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {!loading && blob && !isPdf && !isImage && !activeWorksheet && !csvRows && textPreview && (
          <pre className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-auto whitespace-pre-wrap">
            {textPreview}
          </pre>
        )}
      </div>
    </div>
  );
};
