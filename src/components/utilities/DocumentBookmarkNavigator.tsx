import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, PDFArray, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import mammoth from 'mammoth';
import { AppState, AppUser } from '../../types';
import { getAuraCardProps } from '../../utils/aura3d';
import { uid } from '../../utils/tds';
import { fetchServerVaultBlob, uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { unpackSuiteFiles } from '../../utils/suiteUploadKit';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  Layers,
  MapPin,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface UserBookmarkItem {
  id: string;
  docId: string;
  label: string;
  pageNumber: number; // 1-based for PDF, section index for DOCX
  xPct: number;
  yPct: number;
  color: string;
  note: string;
  createdAt: string;
}

interface OutlineNode {
  title: string;
  pageNumber: number;
  level: number;
}

interface LoadedDocRecord {
  id: string;
  name: string;
  kind: 'pdf' | 'docx';
  bytes?: Uint8Array;
  pageCount: number;
  sanitizedHtml?: string;
  outlines: OutlineNode[];
  serverFileId?: string;
}

function sanitizeHtmlSafe(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, link, meta, style, form').forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || val.startsWith('javascript:') || val.startsWith('data:text/html')) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return doc.body.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_').slice(0, 100);
}

const STORAGE_KEY = 'tmpro_doc_bookmark_navigator_v1';

interface DocumentBookmarkNavigatorProps {
  state?: AppState;
  currentUser?: AppUser | null;
  onUpdateState?: (updater: (prev: AppState) => AppState) => void;
}

export const DocumentBookmarkNavigator: React.FC<DocumentBookmarkNavigatorProps> = ({
  state,
  currentUser,
  onUpdateState,
}) => {
  const [docs, setDocs] = useState<LoadedDocRecord[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1.2);
  const [bookmarks, setBookmarks] = useState<UserBookmarkItem[]>([]);
  const [pinMode, setPinMode] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfCacheRef = useRef<Map<string, any>>(new Map());

  const activeDoc = useMemo(() => docs.find((d) => d.id === activeDocId) || null, [docs, activeDocId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.bookmarks)) setBookmarks(parsed.bookmarks);
        if (Array.isArray(parsed.docsMeta) && parsed.docsMeta.length > 0) {
          const restored: LoadedDocRecord[] = [];
          for (const meta of parsed.docsMeta) {
            if (!meta?.serverFileId) continue;
            const blob = await fetchServerVaultBlob(meta.serverFileId);
            if (!blob || !active) continue;
            const buf = await blob.arrayBuffer();
            if (meta.kind === 'pdf') {
              const bytes = new Uint8Array(buf);
              const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
              pdfCacheRef.current.set(meta.id, pdfDoc);
              restored.push({
                id: meta.id,
                name: meta.name,
                kind: 'pdf',
                bytes,
                pageCount: pdfDoc.numPages,
                outlines: meta.outlines || [],
                serverFileId: meta.serverFileId,
              });
            }
          }
          if (active && restored.length > 0) {
            setDocs(restored);
            setActiveDocId((prev) => prev || restored[0].id);
          }
        }
      } catch {
        // Ignore invalid JSON or offline vault
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const docsMeta = docs
        .filter((d) => d.serverFileId)
        .map((d) => ({
          id: d.id,
          name: d.name,
          kind: d.kind,
          pageCount: d.pageCount,
          outlines: d.outlines,
          serverFileId: d.serverFileId,
        }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ bookmarks, docsMeta }));
    } catch {
      // Ignore quota
    }
  }, [bookmarks, docs]);

  // Render active PDF page onto canvas
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      if (!activeDoc || activeDoc.kind !== 'pdf' || !canvasRef.current) return;
      const pdfDoc = pdfCacheRef.current.get(activeDoc.id);
      if (!pdfDoc) return;
      const pageNum = Math.max(1, Math.min(activeDoc.pageCount, currentPage));
      const page = await pdfDoc.getPage(pageNum);
      if (cancelled || !canvasRef.current) return;
      const viewport = page.getViewport({ scale: zoom });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      await page.render({ canvasContext: ctx, viewport }).promise;
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [activeDoc, currentPage, zoom]);

  const extractPdfOutlines = async (pdfDoc: any): Promise<OutlineNode[]> => {
    try {
      const raw = await pdfDoc.getOutline();
      if (!Array.isArray(raw)) return [];
      const nodes: OutlineNode[] = [];
      const walk = async (items: any[], level: number) => {
        for (const item of items) {
          let pageNumber = 1;
          try {
            if (Array.isArray(item.dest) && item.dest[0]) {
              const idx = await pdfDoc.getPageIndex(item.dest[0]);
              pageNumber = idx + 1;
            } else if (typeof item.dest === 'string') {
              const destArr = await pdfDoc.getDestination(item.dest);
              if (Array.isArray(destArr) && destArr[0]) {
                const idx = await pdfDoc.getPageIndex(destArr[0]);
                pageNumber = idx + 1;
              }
            }
          } catch {
            pageNumber = 1;
          }
          nodes.push({ title: String(item.title || 'Section'), pageNumber, level });
          if (Array.isArray(item.items) && item.items.length > 0) {
            await walk(item.items, Math.min(level + 1, 4));
          }
        }
      };
      await walk(raw, 1);
      return nodes;
    } catch {
      return [];
    }
  };

  const handleLoadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    try {
      const { items, skipped } = await unpackSuiteFiles(fileList, {
        allowedExtensions: ['pdf', 'docx', 'doc'],
        unpackZip: true,
      });
      if (skipped.length > 0) {
        setStatusMsg(`Skipped ${skipped.length} file(s): ${skipped.map((s) => `${s.fileName} (${s.reason})`).join('; ')}`);
      }
      const loaded: LoadedDocRecord[] = [];
      const repoPayloads: Array<{
        fileName: string;
        mimeType: string;
        bytes: Uint8Array;
        sha256Hash?: string;
        serverFileId?: string;
      }> = [];
      for (const item of items) {
        const file = item.file;
        const lower = item.originalFileName.toLowerCase();
        const rawBytes = item.bytes;
        const buf = rawBytes.slice().buffer;
        const docId = `doc-${uid()}`;
        let serverFileId: string | undefined;
        try {
          const uploaded = await uploadFileToServerVault({
            fileName: item.originalFileName,
            mimeType: item.mimeType,
            bytes: rawBytes,
            suite: 'Common',
            clientCode: 'GENERAL',
            fy: 'Permanent',
          });
          if (uploaded.ok) serverFileId = uploaded.meta?.fileId;
        } catch {
          // non-blocking offline fallback
        }
        repoPayloads.push({
          fileName: item.originalFileName,
          mimeType: item.mimeType,
          bytes: rawBytes,
          sha256Hash: item.sha256Hash,
          serverFileId,
        });

        if (lower.endsWith('.pdf')) {
          const bytes = rawBytes;
          const task = pdfjsLib.getDocument({ data: bytes.slice() });
          const pdfDoc = await task.promise;
          pdfCacheRef.current.set(docId, pdfDoc);
          const outlines = await extractPdfOutlines(pdfDoc);
          loaded.push({
            id: docId,
            name: file.name,
            kind: 'pdf',
            bytes,
            pageCount: pdfDoc.numPages,
            outlines,
            serverFileId,
          });
        } else if (lower.endsWith('.docx') || lower.endsWith('.doc')) {
          const { value: rawHtml } = await mammoth.convertToHtml({ arrayBuffer: buf });
          const cleanHtml = sanitizeHtmlSafe(rawHtml);
          const parser = new DOMParser();
          const hDoc = parser.parseFromString(cleanHtml, 'text/html');
          const headings = Array.from(hDoc.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h, i) => ({
            title: (h.textContent || `Heading ${i + 1}`).trim(),
            pageNumber: i + 1,
            level: Number(h.tagName.replace('H', '')) || 1,
          }));
          loaded.push({
            id: docId,
            name: file.name,
            kind: 'docx',
            pageCount: Math.max(1, headings.length),
            sanitizedHtml: cleanHtml,
            outlines: headings,
            serverFileId,
          });
        }
      }
      if (repoPayloads.length > 0 && onUpdateState) {
        onUpdateState((prev) => {
          let next = prev;
          for (const p of repoPayloads) {
            next = registerRecognizedUploadIntoState(next, {
              fileName: p.fileName,
              mimeType: p.mimeType,
              bytes: p.bytes,
              sha256Hash: p.sha256Hash,
              serverFileId: p.serverFileId,
              originSuiteId: 'utilities',
              sourceUploader: 'Document Bookmark Navigator',
              fyHint: state?.ui?.fy,
              actorName: currentUser?.name,
              actorUserId: currentUser?.id,
            }).nextState;
          }
          return next;
        });
      }
      if (loaded.length > 0) {
        setDocs((prev) => [...prev, ...loaded]);
        setActiveDocId(loaded[0].id);
        setCurrentPage(1);
        setStatusMsg(`Loaded ${loaded.length} document(s).`);
      }
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to parse uploaded document.');
    } finally {
      setBusy(false);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinMode || !activeDoc) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1));
    const yPct = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1));
    const label = `Pin p.${currentPage} (${bookmarks.filter((b) => b.docId === activeDoc.id).length + 1})`;
    setBookmarks((prev) => [
      {
        id: `bm-${Date.now().toString(36)}`,
        docId: activeDoc.id,
        label,
        pageNumber: currentPage,
        xPct,
        yPct,
        color: '#881337',
        note: '',
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setPinMode(false);
    setStatusMsg(`Added bookmark "${label}" on Page ${currentPage}.`);
  };

  const docBookmarks = useMemo(
    () =>
      bookmarks.filter(
        (b) =>
          (!activeDoc || b.docId === activeDoc.id) &&
          (!searchQuery.trim() || b.label.toLowerCase().includes(searchQuery.toLowerCase()))
      ),
    [bookmarks, activeDoc, searchQuery]
  );

  const filteredOutlines = useMemo(
    () =>
      (activeDoc?.outlines || []).filter(
        (o) => !searchQuery.trim() || o.title.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    [activeDoc, searchQuery]
  );

  // Export Bookmarked PDF with right-edge ribbon flags + summary page
  const handleExportBookmarkedPdf = async () => {
    if (!activeDoc || activeDoc.kind !== 'pdf' || !activeDoc.bytes) return;
    setBusy(true);
    try {
      const pdfDoc = await PDFDocument.load(activeDoc.bytes);
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const pages = pdfDoc.getPages();
      const myBms = bookmarks.filter((b) => b.docId === activeDoc.id);

      for (const bm of myBms) {
        const pg = pages[bm.pageNumber - 1];
        if (!pg) continue;
        const { width, height } = pg.getSize();
        const yPos = Math.max(24, height - (bm.yPct / 100) * height);
        pg.drawRectangle({
          x: width - 92,
          y: yPos - 10,
          width: 88,
          height: 18,
          color: rgb(0.53, 0.07, 0.22),
        });
        pg.drawText(bm.label.slice(0, 14), {
          x: width - 88,
          y: yPos - 5,
          size: 7.5,
          font,
          color: rgb(1, 1, 1),
        });
      }

      // Append Bookmark Summary TOC page
      const summaryPage = pdfDoc.addPage();
      const { height } = summaryPage.getSize();
      summaryPage.drawText(`Bookmark Summary — ${activeDoc.name}`, {
        x: 40,
        y: height - 50,
        size: 14,
        font,
        color: rgb(0.06, 0.13, 0.27),
      });
      myBms.slice(0, 35).forEach((bm, idx) => {
        summaryPage.drawText(`p.${bm.pageNumber} — ${bm.label}`, {
          x: 45,
          y: height - 80 - idx * 18,
          size: 10,
          font,
          color: rgb(0.15, 0.15, 0.2),
        });
      });

      const outBytes = await pdfDoc.save();
      const blob = new Blob([outBytes.slice().buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sanitizeFilename(activeDoc.name.replace(/\.pdf$/i, '') + '_Bookmarked.pdf');
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Exported Bookmarked PDF with right-edge pins and summary sheet.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'PDF export failed.');
    } finally {
      setBusy(false);
    }
  };

  // Merge all uploaded PDFs with clickable TOC link annotations
  const handleMergeAllPdfs = async () => {
    const pdfDocs = docs.filter((d) => d.kind === 'pdf' && d.bytes);
    if (pdfDocs.length < 2) {
      setStatusMsg('Upload at least 2 PDF files to build a merged PDF with clickable TOC.');
      return;
    }
    setBusy(true);
    try {
      const merged = await PDFDocument.create();
      const font = await merged.embedFont(StandardFonts.HelveticaBold);
      const tocPage = merged.addPage();
      const tocEntries: Array<{ title: string; targetPageIndex: number }> = [];

      for (const d of pdfDocs) {
        const src = await PDFDocument.load(d.bytes!);
        const startIdx = merged.getPageCount();
        tocEntries.push({ title: d.name, targetPageIndex: startIdx });
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }

      const { width, height } = tocPage.getSize();
      tocPage.drawText('Merged Compliance Binder — Table of Contents', {
        x: 42,
        y: height - 52,
        size: 14,
        font,
        color: rgb(0.06, 0.13, 0.27),
      });

      const allPages = merged.getPages();
      const annots = merged.context.obj([]) as PDFArray;
      tocEntries.slice(0, 28).forEach((entry, i) => {
        const y = height - 88 - i * 22;
        tocPage.drawText(`${i + 1}. ${entry.title}  (Page ${entry.targetPageIndex + 1})`, {
          x: 44,
          y,
          size: 10,
          font,
          color: rgb(0.06, 0.2, 0.55),
        });
        const targetRef = allPages[entry.targetPageIndex]?.ref;
        if (targetRef) {
          const linkAnnot = merged.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: [40, y - 4, width - 40, y + 12],
            Border: [0, 0, 0],
            A: {
              Type: 'Action',
              S: 'GoTo',
              D: [targetRef, PDFName.of('Fit')],
            },
          });
          annots.push(merged.context.register(linkAnnot));
        }
      });
      tocPage.node.set(PDFName.of('Annots'), annots);

      const bytes = await merged.save();
      const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Merged_Binder_${pdfDocs.length}_Docs.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`Merged ${pdfDocs.length} PDFs with clickable Table of Contents.`);
    } catch (err: any) {
      setStatusMsg(err?.message || 'PDF merge failed.');
    } finally {
      setBusy(false);
    }
  };

  // Export Self-Contained Escaped HTML Index
  const handleExportHtml = () => {
    const title = activeDoc ? escapeHtml(activeDoc.name) : 'Document Index';
    const outlineList = (activeDoc?.outlines || [])
      .map((o) => `<li><strong>p.${o.pageNumber}</strong> — ${escapeHtml(o.title)}</li>`)
      .join('');
    const bmList = docBookmarks
      .map((b) => `<li><strong>p.${b.pageNumber}</strong> — ${escapeHtml(b.label)}</li>`)
      .join('');
    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${title} — Bookmarks</title>
<style>body{font-family:system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:1rem;color:#0f2145}h1,h2{border-bottom:2px solid #d4af37;padding-bottom:.4rem}li{margin:.35rem 0}</style>
</head>
<body>
<h1>${title}</h1>
<h2>Document Outline</h2><ul>${outlineList || '<li>No outline entries</li>'}</ul>
<h2>Practitioner Pins &amp; Bookmarks</h2><ul>${bmList || '<li>No pins added</li>'}</ul>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename((activeDoc?.name || 'Bookmarks') + '_Navigator.html');
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSessionJson = () => {
    const blob = new Blob([JSON.stringify({ bookmarks }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bookmark_Session_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSessionJson = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.bookmarks)) {
        setBookmarks(parsed.bookmarks);
        setStatusMsg(`Imported ${parsed.bookmarks.length} saved bookmark pins.`);
      }
    } catch {
      setStatusMsg('Invalid bookmark JSON file.');
    }
  };

  return (
    <div className="aura-stage space-y-4 text-xs">
      {/* Toolbar */}
      <div
        {...getAuraCardProps(2.5, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0f2145] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3"
      >
        <div className="aura-card-content">
          <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
            Document Bookmark Navigator (PDF Outline, DOCX Headings &amp; Multi-PDF TOC Merger)
          </h3>
          <p className="text-slate-500 dark:text-slate-400">
            Upload PDF or Word (.docx/.doc) files, place click pins, export bookmarked PDFs with ribbon flags, or merge multi-PDF binders.
          </p>
        </div>

        <div className="aura-card-content flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold hover:bg-[#1a3366] cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload PDF / DOCX</span>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.doc,.zip"
              className="hidden"
              onChange={(e) => {
                void handleLoadFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy || !activeDoc || activeDoc.kind !== 'pdf'}
            onClick={handleExportBookmarkedPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold hover:bg-[#9f1239] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export Bookmarked PDF
          </button>
          <button
            type="button"
            disabled={busy || docs.filter((d) => d.kind === 'pdf').length < 2}
            onClick={handleMergeAllPdfs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" /> Merge PDFs + TOC
          </button>
          <button
            type="button"
            disabled={!activeDoc}
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" /> HTML Index
          </button>
          <button
            type="button"
            onClick={handleExportSessionJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            Save JSON
          </button>
          <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer whitespace-nowrap shrink-0">
            <FolderOpen className="w-3.5 h-3.5" /> Load JSON
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                void handleImportSessionJson(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold text-[#0f2145] dark:text-[#f5d061]">
          {statusMsg}
        </div>
      )}

      {/* Workspace Split */}
      <div className="aura-stage grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Navigation Tree */}
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md lg:col-span-4 bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter outline & pins..."
              className="w-full pl-8 pr-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>

          {docs.length > 0 && (
            <div className="space-y-1">
              <div className="font-bold text-slate-500 uppercase text-[10px]">Loaded Files ({docs.length})</div>
              {docs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setActiveDocId(d.id);
                    setCurrentPage(1);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                    d.id === activeDocId
                      ? 'bg-[#0f2145] text-white font-bold'
                      : 'bg-slate-50 dark:bg-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{d.name}</span>
                  <span className="font-mono text-[10px] shrink-0">{d.pageCount}p</span>
                </button>
              ))}
            </div>
          )}

          {/* Document Outline */}
          <div className="space-y-1">
            <div className="font-bold text-slate-500 uppercase text-[10px]">
              Document Outline ({filteredOutlines.length})
            </div>
            <div className="space-y-1 pr-1">
              {filteredOutlines.length === 0 ? (
                <div className="text-slate-400 italic py-2">No embedded outline / headings found.</div>
              ) : (
                filteredOutlines.map((o, idx) => (
                  <button
                    key={`${o.title}-${idx}`}
                    type="button"
                    onClick={() => setCurrentPage(o.pageNumber)}
                    style={{ paddingLeft: `${Math.min(24, o.level * 8)}px` }}
                    className="w-full text-left py-1 pr-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">{o.title}</span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">p.{o.pageNumber}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* User Pins */}
          <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="font-bold text-slate-500 uppercase text-[10px]">
              Practitioner Pins ({docBookmarks.length})
            </div>
            <div className="space-y-1 pr-1">
              {docBookmarks.map((b) => (
                <div
                  key={b.id}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setCurrentPage(b.pageNumber)}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="font-bold truncate text-[#881337] dark:text-[#f5d061]">{b.label}</div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      Page {b.pageNumber} · ({b.xPct}%, {b.yPct}%)
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookmarks((prev) => prev.filter((x) => x.id !== b.id))}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Document Canvas */}
        <div
          {...getAuraCardProps(1.5, -1)}
          className="aura-suite-card backdrop-blur-md lg:col-span-8 bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          {!activeDoc ? (
            <div className="py-20 text-center space-y-2 text-slate-500">
              <FilePlus2 className="w-10 h-10 mx-auto text-slate-300" />
              <div className="font-bold text-sm text-slate-700 dark:text-slate-200">
                Upload a PDF or Word (.docx/.doc) document to navigate outlines and place bookmarks
              </div>
              <div className="text-xs">All document parsing executes locally inside your browser without uploading sensitive files externally.</div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-mono font-bold tabular-nums">
                    Page {currentPage} / {activeDoc.pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= activeDoc.pageCount}
                    onClick={() => setCurrentPage((p) => Math.min(activeDoc.pageCount, p + 1))}
                    className="p-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {activeDoc.kind === 'pdf' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="font-mono">{Math.round(zoom * 100)}%</span>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setPinMode((m) => !m)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                      pinMode ? 'bg-[#881337] text-white' : 'bg-slate-100 dark:bg-slate-900 border border-slate-300'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {pinMode ? 'Click Document to Drop Pin' : 'Add Pin Bookmark'}
                  </button>
                </div>
              </div>

              {activeDoc.kind === 'pdf' ? (
                <div
                  onClick={handleCanvasClick}
                  className={`relative overflow-auto max-h-[650px] bg-slate-100 dark:bg-slate-950 rounded-lg p-3 flex justify-center ${
                    pinMode ? 'cursor-crosshair' : ''
                  }`}
                >
                  <div className="relative inline-block">
                    <canvas ref={canvasRef} className="shadow-md rounded bg-white" />
                    {bookmarks
                      .filter((b) => b.docId === activeDoc.id && b.pageNumber === currentPage)
                      .map((b) => (
                        <div
                          key={b.id}
                          style={{ left: `${b.xPct}%`, top: `${b.yPct}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-[#881337] text-white text-[10px] font-bold shadow-md pointer-events-none"
                        >
                          {b.label}
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <div
                  onClick={handleCanvasClick}
                  className={`max-h-[650px] overflow-y-auto p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white text-slate-900 prose prose-sm max-w-none ${
                    pinMode ? 'cursor-crosshair' : ''
                  }`}
                  dangerouslySetInnerHTML={{ __html: activeDoc.sanitizedHtml || '' }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
