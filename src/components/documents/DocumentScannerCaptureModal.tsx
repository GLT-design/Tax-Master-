import React, { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  FilePlus2,
  Loader2,
  RotateCcw,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  Trash2,
  VideoOff,
  X,
} from 'lucide-react';

export type ScanEnhancementMode = 'original' | 'document_bw' | 'grayscale';

export interface ScannedPageDraft {
  id: string;
  name: string;
  sourceDataUrl: string;
  processedDataUrl: string;
  rotationDeg: 0 | 90 | 180 | 270;
  enhancement: ScanEnhancementMode;
  width: number;
  height: number;
  lowQualityWarning: boolean;
}

interface DocumentScannerCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitScannedFiles: (files: File[]) => void | Promise<void>;
  defaultTitle?: string;
}

async function renderEnhancedCanvasDataUrl(
  sourceDataUrl: string,
  rotationDeg: 0 | 90 | 180 | 270,
  enhancement: ScanEnhancementMode
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load captured scan image.'));
    el.src = sourceDataUrl;
  });

  const swapAxes = rotationDeg === 90 || rotationDeg === 270;
  const targetW = swapAxes ? img.naturalHeight || img.height : img.naturalWidth || img.width;
  const targetH = swapAxes ? img.naturalWidth || img.width : img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: sourceDataUrl, width: targetW, height: targetH };
  }

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.drawImage(
    img,
    -(img.naturalWidth || img.width) / 2,
    -(img.naturalHeight || img.height) / 2
  );
  ctx.restore();

  if (enhancement !== 'original') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (enhancement === 'document_bw') {
        // High-contrast threshold adaptive boost for text scans
        const contrasted = ((lum - 128) * 1.65) + 135;
        const clamped = contrasted > 175 ? 255 : Math.max(0, Math.min(255, contrasted));
        data[i] = clamped;
        data[i + 1] = clamped;
        data[i + 2] = clamped;
      } else {
        // Crisp grayscale with subtle clarity boost
        const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.2 + 132));
        data[i] = boosted;
        data[i + 1] = boosted;
        data[i + 2] = boosted;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return {
    dataUrl: canvas.toDataURL('image/png', 0.94),
    width: canvas.width,
    height: canvas.height,
  };
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export const DocumentScannerCaptureModal: React.FC<DocumentScannerCaptureModalProps> = ({
  open,
  onClose,
  onSubmitScannedFiles,
  defaultTitle = 'Scanned_Document',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [pages, setPages] = useState<ScannedPageDraft[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [bundleTitle, setBundleTitle] = useState(defaultTitle);
  const [outputMode, setOutputMode] = useState<'merged_pdf' | 'individual_images'>('merged_pdf');
  const [submitting, setSubmitting] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => stopCamera();
  }, [open]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera access is unavailable in this browser context. Use "Capture / Add Photos" below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch (err: any) {
      setCameraError(err?.message || 'Camera permission denied or hardware unavailable. Select scanned photos below.');
      setCameraActive(false);
    }
  };

  const appendImageDataUrl = async (rawDataUrl: string, labelName: string) => {
    const rendered = await renderEnhancedCanvasDataUrl(rawDataUrl, 0, 'document_bw');
    const id = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const draft: ScannedPageDraft = {
      id,
      name: labelName,
      sourceDataUrl: rawDataUrl,
      processedDataUrl: rendered.dataUrl,
      rotationDeg: 0,
      enhancement: 'document_bw',
      width: rendered.width,
      height: rendered.height,
      lowQualityWarning: rendered.width < 700 || rendered.height < 500,
    };
    setPages((prev) => [...prev, draft]);
    setActivePageId(id);
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    await appendImageDataUrl(dataUrl, `Page_${pages.length + 1}.png`);
  };

  const handlePhotoFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    for (const file of Array.from(list)) {
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
      if (dataUrl) {
        await appendImageDataUrl(dataUrl, file.name);
      }
    }
  };

  const updatePageTransform = async (
    pageId: string,
    nextRotation: 0 | 90 | 180 | 270,
    nextEnhancement: ScanEnhancementMode
  ) => {
    const target = pages.find((p) => p.id === pageId);
    if (!target) return;
    const rendered = await renderEnhancedCanvasDataUrl(target.sourceDataUrl, nextRotation, nextEnhancement);
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId
          ? {
              ...p,
              rotationDeg: nextRotation,
              enhancement: nextEnhancement,
              processedDataUrl: rendered.dataUrl,
              width: rendered.width,
              height: rendered.height,
            }
          : p
      )
    );
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    const copy = [...pages];
    const [removed] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, removed);
    setPages(copy);
  };

  const handleSubmit = async () => {
    if (pages.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const safeStem = (bundleTitle || 'Scanned_Document').replace(/[^a-zA-Z0-9_-]+/g, '_');
      if (outputMode === 'merged_pdf') {
        const pdfDoc = await PDFDocument.create();
        for (const p of pages) {
          const pngBytes = dataUrlToUint8Array(p.processedDataUrl);
          const embedded = await pdfDoc.embedPng(pngBytes);
          const page = pdfDoc.addPage([embedded.width, embedded.height]);
          page.drawImage(embedded, {
            x: 0,
            y: 0,
            width: embedded.width,
            height: embedded.height,
          });
        }
        const pdfBytes = await pdfDoc.save();
        const file = new File([new Uint8Array(pdfBytes)], `${safeStem}.pdf`, { type: 'application/pdf' });
        await onSubmitScannedFiles([file]);
      } else {
        const outFiles = pages.map((p, idx) => {
          const pngBytes = dataUrlToUint8Array(p.processedDataUrl);
          return new File([new Uint8Array(pngBytes)], `${safeStem}_page_${idx + 1}.png`, { type: 'image/png' });
        });
        await onSubmitScannedFiles(outFiles);
      }
      setPages([]);
      setActivePageId(null);
      stopCamera();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const activePage = pages.find((p) => p.id === activePageId) || pages[0] || null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Document Scanner & Camera Capture"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0f2145] text-[#f5d061] flex items-center justify-center">
              <ScanLine className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Document Scanner &amp; Multi-Page Capture
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Capture live camera frames or add phone/scanner photos · Auto-enhance B&amp;W · Rotate 90° · Split or combine into multi-page PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Capture & Page Queue */}
          <div className="lg:col-span-5 space-y-4">
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-3 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="px-3 py-2 rounded-lg bg-[#0f2145] hover:bg-[#17336b] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#f5d061]" />
                    <span>Open Live Camera</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleCaptureFrame}
                      className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Capture Page ({pages.length + 1})</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <VideoOff className="w-3.5 h-3.5" />
                      <span>Stop</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => filePickerRef.current?.click()}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Add Photos / Scans</span>
                </button>
                <input
                  ref={filePickerRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handlePhotoFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {cameraError && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px]">
                  {cameraError}
                </div>
              )}

              {cameraActive && (
                <div className="rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-black">
                  <video ref={videoRef} playsInline muted className="w-full max-h-56 object-contain" />
                </div>
              )}
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                <span>Scanned Pages Queue ({pages.length})</span>
                {pages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPages([]);
                      setActivePageId(null);
                    }}
                    className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
              {pages.length === 0 ? (
                <div className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                  Capture a live frame or add scanned images to arrange, enhance, and combine pages.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto">
                  {pages.map((p, idx) => (
                    <div
                      key={p.id}
                      onClick={() => setActivePageId(p.id)}
                      className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                        activePage?.id === p.id
                          ? 'bg-sky-50/70 dark:bg-sky-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          Page {idx + 1} · {p.name}
                        </div>
                        <div className="text-[10.5px] font-mono tabular-nums text-slate-500">
                          {p.width}×{p.height} · {p.rotationDeg}° · {p.enhancement === 'document_bw' ? 'B&W Scan' : p.enhancement}
                          {p.lowQualityWarning ? ' · Low Res' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, -1)}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                          title="Move Page Up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => movePage(idx, 1)}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                          title="Move Page Down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPages((prev) => prev.filter((x) => x.id !== p.id))}
                          className="p-1 rounded border border-rose-200 text-rose-600 cursor-pointer"
                          title="Remove Page"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Active Page Enhancement & Bundle Controls */}
          <div className="lg:col-span-7 space-y-4">
            {activePage ? (
              <>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextRot = ((activePage.rotationDeg + 270) % 360) as 0 | 90 | 180 | 270;
                        void updatePageTransform(activePage.id, nextRot, activePage.enhancement);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 90° Left
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextRot = ((activePage.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270;
                        void updatePageTransform(activePage.id, nextRot, activePage.enhancement);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" /> 90° Right
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                    {(
                      [
                        { id: 'document_bw' as ScanEnhancementMode, label: 'High Contrast Scan' },
                        { id: 'grayscale' as ScanEnhancementMode, label: 'Grayscale Clean' },
                        { id: 'original' as ScanEnhancementMode, label: 'Original Color' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => void updatePageTransform(activePage.id, activePage.rotationDeg, mode.id)}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                          activePage.enhancement === mode.id
                            ? 'bg-[#0f2145] text-white'
                            : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activePage.lowQualityWarning && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-center gap-2 text-[11px]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Resolution ({activePage.width}×{activePage.height}) is low; AI OCR extraction will automatically flag extracted figures in ORANGE for CA verification.
                    </span>
                  </div>
                )}

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-100 dark:bg-slate-950 p-3 flex items-center justify-center max-h-[340px] overflow-auto">
                  <img
                    src={activePage.processedDataUrl}
                    alt={activePage.name}
                    className="max-h-[310px] object-contain rounded border border-slate-300 dark:border-slate-700 bg-white"
                  />
                </div>
              </>
            ) : (
              <div className="h-full min-h-[300px] border border-dashed border-slate-300 dark:border-slate-700 rounded-lg flex flex-col items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400">
                <ScanLine className="w-8 h-8 mb-2 text-slate-400" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">No Scanned Page Selected</p>
                <p className="text-[11px] max-w-sm mt-1">
                  Open live camera or select scanned document photos on the left to adjust contrast, rotate pages, and combine into a single PDF.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Document Name</span>
                <input
                  type="text"
                  value={bundleTitle}
                  onChange={(e) => setBundleTitle(e.target.value)}
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Output Packaging</span>
                <select
                  value={outputMode}
                  onChange={(e) => setOutputMode(e.target.value as any)}
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-semibold"
                >
                  <option value="merged_pdf">Combine All Pages into Single Multi-Page PDF</option>
                  <option value="individual_images">Split as Individual Enhanced Scan Images</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Scanned pages flow directly into the Central Document Intelligence Engine &amp; Vault (with OCR quality inspection).
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={pages.length === 0 || submitting}
              onClick={handleSubmit}
              className="px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#17336b] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 text-[#f5d061] animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#f5d061]" />
              )}
              <span>
                {submitting
                  ? 'Packaging Scans...'
                  : outputMode === 'merged_pdf'
                  ? `Analyze & Archive ${pages.length}-Page PDF`
                  : `Analyze & Archive ${pages.length} Scan Image(s)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
