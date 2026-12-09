import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  SuiteId,
  UniversalImportBatchRecord,
} from '../types';
import {
  analyzeUploadedFileUniversal,
  applyUniversalImportCommit,
  DuplicatePolicy,
  reclassifyUniversalSession,
  rollbackUniversalImportBatch,
  STANDARD_MAPPING_TARGETS,
  UniversalCommitResult,
  UniversalDocCategory,
  UniversalImportDestination,
  UniversalImportSession,
  validateSessionRowsAndCompliance,
} from '../utils/universalImportEngine';
import { buildAuthHeaders } from '../utils/sync';
import { uploadFileToServerVault } from '../utils/fileVaultClient';
import { unpackSuiteFiles } from '../utils/suiteUploadKit';
import { computeFinancialStatements } from '../utils/accountingEngine';
import { money, uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Layers,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

interface UniversalDataImporterModalProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  initialSuite?: SuiteId;
  actorName: string;
  onCommitState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNavigateToDestination?: (destination: UniversalImportDestination) => void;
}

const STEPS = [
  '1. Upload',
  '2. Identify',
  '3. Extract',
  '4. Map',
  '5. Validate',
  '6. Preview',
  '7. Import',
  '8. Reconcile',
  '9. Final Report',
] as const;

const DOC_CATEGORIES: Array<{ id: UniversalDocCategory; label: string }> = [
  { id: 'ITR_1961', label: 'ITR (Income-tax Act, 1961)' },
  { id: 'ITR_2025', label: 'ITR (Income-tax Act, 2025)' },
  { id: 'AIS_TIS_26AS', label: 'AIS / TIS / Form 26AS' },
  { id: 'GST_JSON_REGISTER', label: 'GST Return JSON / 2B / Register' },
  { id: 'TDS_RPU_FVU_CSV', label: 'TDS / TCS RPU · FVU · CSV' },
  { id: 'TALLY_XML', label: 'TallyPrime XML' },
  { id: 'FINANCIAL_STATEMENTS_XML', label: 'Financial Statements XML' },
  { id: 'BANK_STATEMENT', label: 'Bank Statement' },
  { id: 'AUDIT_WORKPAPER', label: 'Audit Working Paper' },
  { id: 'PAYROLL_DATA', label: 'Payroll & Salary Register' },
  { id: 'PROFORMA_SCHEDULE', label: 'Statutory Proforma Schedule' },
  { id: 'CLIENT_MASTER', label: 'Client Master Data' },
  { id: 'GENERIC_DOCUMENT', label: 'General Document / Vault File' },
];

const SUITE_OPTIONS: Array<{ id: SuiteId; label: string }> = [
  { id: 'incometax', label: 'Income Tax Suite' },
  { id: 'gst', label: 'GST Suite' },
  { id: 'tds', label: 'TDS / TCS Suite' },
  { id: 'accounting', label: 'Accounting & FS Suite' },
  { id: 'banking', label: 'Banking & BRS Suite' },
  { id: 'audit', label: 'Audit & Assurance' },
  { id: 'payroll', label: 'Payroll & HR' },
  { id: 'proformas', label: 'Proforma Library' },
  { id: 'mis', label: 'MIS & Analytics' },
  { id: 'utilities', label: 'Utilities & Client Master' },
];

export const UniversalDataImporterModal: React.FC<UniversalDataImporterModalProps> = ({
  open,
  onClose,
  state,
  initialSuite,
  actorName,
  onCommitState,
  onNavigateToDestination,
}) => {
  const { notify } = useUiFeedback();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const committedSessionIdRef = useRef<string | null>(null);

  const [step, setStep] = useState<number>(1);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [clientCode, setClientCode] = useState(
    state.ui.client || state.clients?.[0]?.code || state.deductors?.[0]?.code || 'GENERAL'
  );
  const [fy, setFy] = useState(state.ui.fy || '2026-27');
  const [suiteHint, setSuiteHint] = useState<SuiteId | undefined>(
    initialSuite && initialSuite !== 'welcome' ? initialSuite : undefined
  );
  const [session, setSession] = useState<UniversalImportSession | null>(null);
  const [commitResult, setCommitResult] = useState<UniversalCommitResult | null>(null);
  const [rolledBackBatchId, setRolledBackBatchId] = useState<string | null>(null);
  const [autoOpenDestination, setAutoOpenDestination] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);

  useEffect(() => {
    if (open) {
      setStep(1);
      setSession(null);
      setCommitResult(null);
      setErrorMsg('');
      setRolledBackBatchId(null);
      setQueuedFiles([]);
      committedSessionIdRef.current = null;
      setSuiteHint(initialSuite && initialSuite !== 'welcome' ? initialSuite : undefined);
      setClientCode(state.ui.client || state.clients?.[0]?.code || state.deductors?.[0]?.code || 'GENERAL');
      setFy(state.ui.fy || '2026-27');
    }
  }, [open, initialSuite, state.ui.client, state.ui.fy, state.clients, state.deductors]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const currentBooksFinancials = useMemo(
    () =>
      computeFinancialStatements({
        ledgers: state.ledgerAccounts || [],
        groups: state.accountGroups || [],
        vouchers: state.accountingVouchers || [],
        fy,
        clientCode,
      }),
    [state.ledgerAccounts, state.accountGroups, state.accountingVouchers, fy, clientCode]
  );

  if (!open) return null;

  const callServerAiExtract = async (payload: {
    fileName: string;
    mimeType: string;
    base64Data?: string;
    textContent?: string;
    suiteHint?: string;
  }) => {
    const resp = await fetch('/api/import/extract-document', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify({ ...payload, clientCode: clientCode || undefined }),
    });
    return resp.json();
  };

  const handleFilePicked = async (file: File) => {
    setBusy(true);
    setErrorMsg('');
    setCommitResult(null);
    setRolledBackBatchId(null);
    committedSessionIdRef.current = null;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await analyzeUploadedFileUniversal({
        fileName: file.name,
        buffer,
        mimeType: file.type,
        state,
        suiteHint,
        clientCode,
        fy,
        aiExtractFn: callServerAiExtract,
      });
      setSession(parsed);
      setStep(2);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to parse uploaded file.');
    } finally {
      setBusy(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const raw = Array.from(fileList || []);
    if (raw.length === 0) return;
    setBusy(true);
    try {
      const { items, skipped } = await unpackSuiteFiles(raw, {
        unpackZip: true,
      });
      for (const s of skipped) {
        notify(`Skipped ${s.fileName}`, 'warning', s.reason);
      }
      const arr = items.map((i) => i.file);
      if (arr.length === 0) {
        setBusy(false);
        return;
      }
      const [first, ...rest] = arr;
      setQueuedFiles(rest);
      if (rest.length > 0) {
        notify(
          `Queued ${arr.length} files`,
          'info',
          `Processing "${first.name}" first; ${rest.length} remaining file(s) ready in queue.`
        );
      }
      await handleFilePicked(first);
    } finally {
      setBusy(false);
    }
  };

  const handleProcessNextQueuedFile = () => {
    if (queuedFiles.length === 0) return;
    const [next, ...rest] = queuedFiles;
    setQueuedFiles(rest);
    void handleFilePicked(next);
  };

  const handleBatchAutoCommitRemaining = async () => {
    const filesToRun = [...queuedFiles];
    if (filesToRun.length === 0) return;
    setBusy(true);
    setQueuedFiles([]);
    let committedCount = 0;
    try {
      for (const f of filesToRun) {
        const buffer = await f.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const parsed = await analyzeUploadedFileUniversal({
          fileName: f.name,
          buffer,
          mimeType: f.type,
          state,
          suiteHint,
          clientCode,
          fy,
          aiExtractFn: callServerAiExtract,
        });
        const commitOptions = {
          batchId: `ubatch-${uid()}`,
          docId: `doc-imp-${uid()}`,
          histId: `imp-${uid()}`,
        };
        onCommitState((prev) => applyUniversalImportCommit(prev, parsed, actorName, commitOptions).nextState);
        void uploadFileToServerVault({
          fileName: f.name,
          mimeType: f.type || 'application/octet-stream',
          bytes,
          suite: parsed.targetSuite || 'Common',
          clientCode: parsed.clientCode || clientCode || 'GENERAL',
          fy: parsed.fy || fy,
          remarks: `Universal Batch Import (${parsed.detectedDocType})`,
        });
        committedCount += 1;
      }
      notify('Batch Auto-Commit Complete', 'success', `Committed ${committedCount} queued file(s) independently.`);
    } catch (err: any) {
      notify('Batch Commit Interrupted', 'error', err?.message || 'Error while batch committing queued files.');
    } finally {
      setBusy(false);
    }
  };

  const updateSession = (updater: (prev: UniversalImportSession) => UniversalImportSession) => {
    setSession((prev) => {
      if (!prev) return null;
      return validateSessionRowsAndCompliance(updater(prev), state);
    });
  };

  const handleCommit = () => {
    if (!session) return;
    if (committedSessionIdRef.current === session.sessionId) return;
    committedSessionIdRef.current = session.sessionId;

    const commitOptions = {
      batchId: `ubatch-${uid()}`,
      docId: `doc-imp-${uid()}`,
      histId: `imp-${uid()}`,
    };
    const resolvedResult = applyUniversalImportCommit(state, session, actorName, commitOptions);

    onCommitState((prev) =>
      applyUniversalImportCommit(prev, session, actorName, commitOptions).nextState
    );

    if (resolvedResult.batch.code && resolvedResult.batch.code !== 'GENERAL') {
      setClientCode(resolvedResult.batch.code);
    }
    setCommitResult(resolvedResult);
    setStep(8);

    const dest = resolvedResult.destination;
    notify(
      `Imported "${session.fileName}"`,
      'success',
      `Destination: ${dest.label} (${resolvedResult.reconciliation.importedCount} committed · Client ${resolvedResult.batch.code})`
    );

    if (autoOpenDestination && onNavigateToDestination) {
      onNavigateToDestination(dest);
      onClose();
    }
  };

  const handleRollbackBatch = (batch: UniversalImportBatchRecord) => {
    onCommitState(
      (prev) => rollbackUniversalImportBatch(prev, batch.id, 'Instant rollback from Final Report', actorName),
      `Rolled back Universal Import batch ${batch.id} (${batch.fileName})`
    );
    setRolledBackBatchId(batch.id);
    notify(`Batch ${batch.id} rolled back cleanly.`, 'warning');
  };

  const exportSessionReportJson = () => {
    if (!session) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            sessionSummary: {
              fileName: session.fileName,
              sourceFormat: session.sourceFormat,
              detectedDocType: session.detectedDocType,
              targetSuite: session.targetSuite,
              applicableAct: session.applicableAct,
              clientCode: session.clientCode,
              fy: session.fy,
              totalExtracted: session.rows.length,
              selectedCount: session.rows.filter((r) => r.selected).length,
            },
            validationIssues: session.validationIssues,
            unmappedData: session.unmappedData,
            commitResult: commitResult?.batch || null,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Universal_Import_Report_${session.clientCode}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Universal 9-Step File & XML Importer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] overflow-y-auto flex flex-col border border-slate-200 border-t-4 border-t-[#881337] shadow-2xl text-xs">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-lg bg-[#fff1f2] text-[#881337]">
              <Layers className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 truncate">
                Universal 9-Step File, Safe XML Financial Statements &amp; AI OCR Engine
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Supports CSV · XLS/XLSX · JSON · Safe XML (XXE-blocked) · NSDL TXT/FVU · DOCX · ZIP (Zip-Slip-blocked) · PDF / Scanned Images
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Universal Importer"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 9-Step Progress Ribbon */}
        <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center gap-1">
          {STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const completed = step > num;
            const clickable = Boolean(session) && num <= Math.max(step, commitResult ? 9 : 7);
            return (
              <button
                key={label}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setStep(num)}
                className={`px-2.5 py-1 rounded-md font-bold whitespace-nowrap transition text-[11px] ${
                  active
                    ? 'bg-[#881337] text-white shadow-xs'
                    : completed
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-pointer'
                    : clickable
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer'
                    : 'bg-slate-50 text-slate-400 cursor-not-allowed'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Security / Parse Error</div>
                <div>{errorMsg}</div>
              </div>
            </div>
          )}

          {/* STEP 1: UPLOAD */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <label className="flex flex-col gap-1">
                  <span className="font-bold text-slate-700">Target Client (Auto-Creates on Upload)</span>
                  <select
                    value={clientCode}
                    onChange={(e) => setClientCode(e.target.value)}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                  >
                    <option value="GENERAL">Auto-Detect / Auto-Create Client from File</option>
                    {(state.clients || []).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.name} ({c.pan})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-bold text-slate-700">Financial / Tax Year</span>
                  <input
                    type="text"
                    value={fy}
                    onChange={(e) => setFy(e.target.value)}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono font-bold"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-bold text-slate-700">Destination Suite Hint (Optional)</span>
                  <select
                    value={suiteHint || ''}
                    onChange={(e) => setSuiteHint((e.target.value || undefined) as SuiteId | undefined)}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                  >
                    <option value="">Auto-Detect from Content</option>
                    {SUITE_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div
                onClick={() => !busy && fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!busy) setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                  if (busy) return;
                  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                    handleFilesSelected(e.dataTransfer.files);
                  }
                }}
                className={`border-2 border-dashed transition rounded-2xl p-10 text-center cursor-pointer space-y-2.5 ${
                  isDragging
                    ? 'border-[#0b3266] bg-blue-50/70'
                    : 'border-slate-300 hover:border-[#881337] bg-slate-50/70 hover:bg-[#fff1f2]/30'
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-[#881337] text-white flex items-center justify-center mx-auto shadow-sm">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="text-sm font-black text-slate-900">
                  {busy ? 'Inspecting & Extracting File Safely...' : 'Drag & Drop or Click to Upload Single or Multiple Accounting, Tax, Bank or Financial Files'}
                </div>
                <div className="text-slate-500 max-w-xl mx-auto">
                  Supported: <code>.csv</code>, <code>.xls</code>, <code>.xlsx</code>, <code>.json</code>, <code>.xml</code> (TallyPrime &amp; Financial Statements), <code>.txt</code> / RPU / FVU, <code>.docx</code>, <code>.zip</code>, <code>.pdf</code>, and scanned images (<code>.jpg</code>, <code>.png</code>, <code>.webp</code>).
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".csv,.xls,.xlsx,.json,.xml,.txt,.fvu,.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,.doc,.docx,.zip"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleFilesSelected(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
              </div>
              {queuedFiles.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-semibold text-amber-900">
                    {queuedFiles.length} additional file(s) queued: {queuedFiles.map((q) => q.name).join(', ')}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleBatchAutoCommitRemaining()}
                      className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      Auto-Commit All ({queuedFiles.length})
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleProcessNextQueuedFile}
                      className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      Review Next ({queuedFiles.length})
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: IDENTIFY */}
          {step === 2 && session && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">File &amp; Extraction Method</div>
                  <div className="font-black text-slate-900 mt-1 truncate">{session.fileName}</div>
                  <div className="text-slate-600 mt-0.5">
                    {session.sourceFormat} · {(session.fileSizeBytes / 1024).toFixed(1)} KB · {session.extractionMethod}
                  </div>
                </div>
                <label className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1">
                  <span className="text-[10px] uppercase font-bold text-slate-500">
                    Detected Document Classification ({Math.round(session.confidence * 100)}% confidence)
                  </span>
                  <select
                    value={session.detectedDocType}
                    onChange={(e) => {
                      const nextDocType = e.target.value as UniversalDocCategory;
                      setSession((prev) =>
                        prev
                          ? reclassifyUniversalSession(prev, state, { detectedDocType: nextDocType })
                          : null
                      );
                    }}
                    className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-bold"
                  >
                    {DOC_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </label>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] uppercase font-bold text-slate-500">Target Suite</span>
                    <select
                      value={session.targetSuite}
                      onChange={(e) => {
                        const nextSuite = e.target.value as SuiteId;
                        setSession((prev) =>
                          prev
                            ? reclassifyUniversalSession(prev, state, { targetSuite: nextSuite })
                            : null
                        );
                      }}
                      className="border border-slate-300 rounded-lg px-2 py-1 bg-white font-bold"
                    >
                      {SUITE_OPTIONS.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] uppercase font-bold text-slate-500">Governing Act</span>
                    <select
                      value={session.applicableAct}
                      onChange={(e) => {
                        const nextAct = e.target.value as '1961' | '2025';
                        setSession((prev) =>
                          prev
                            ? reclassifyUniversalSession(prev, state, { applicableAct: nextAct })
                            : null
                        );
                      }}
                      className="border border-slate-300 rounded-lg px-2 py-1 bg-white font-bold"
                    >
                      <option value="1961">1961 Act</option>
                      <option value="2025">2025 Act</option>
                    </select>
                  </label>
                </div>
              </div>

              {session.aiUnavailableNotice && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2">
                  <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    <div className="font-bold">Gemini AI OCR Status</div>
                    <div>{session.aiUnavailableNotice} — Zero fabricated data inserted.</div>
                  </div>
                </div>
              )}

              {session.archiveChildren && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-100 font-bold text-slate-800">
                    ZIP Archive Security Scan ({session.archiveChildren.length} entries)
                  </div>
                  <div className="divide-y divide-slate-100">
                    {session.archiveChildren.map((ch, idx) => (
                      <div key={idx} className="px-3.5 py-2 flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{ch.fileName}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${
                            ch.status === 'parsed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ch.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {ch.status.toUpperCase()} · {ch.note}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: EXTRACT */}
          {step === 3 && session && (
            <div className="space-y-4">
              {session.xmlReport && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">XML Format</div>
                    <div className="font-black text-[#881337] mt-0.5">{session.xmlReport.format}</div>
                    <div className="text-[11px] text-slate-500">{session.xmlReport.companyName}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">Ledgers &amp; Groups</div>
                    <div className="font-black text-slate-900 mt-0.5">
                      {session.xmlReport.ledgers.length} Ledgers · {session.xmlReport.groups.length} Groups
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">Vouchers / Fixed Assets</div>
                    <div className="font-black text-slate-900 mt-0.5">
                      {session.xmlReport.vouchers.length} Vouchers · {session.xmlReport.fixedAssets.length} Assets
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">Reported Net P&amp;L / Assets</div>
                    <div className="font-mono font-bold text-emerald-700 mt-0.5">
                      P&amp;L {money(session.xmlReport.reportedTotals.pnlNetProfit)} · BS {money(session.xmlReport.reportedTotals.bsTotalAssets)}
                    </div>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100 font-bold text-slate-800 flex items-center justify-between">
                  <span>Extracted Raw Content &amp; Structural Sample ({session.rows.length} record(s))</span>
                  <span className="font-mono text-[10.5px] text-slate-500">{session.headers.length} fields detected</span>
                </div>
                <pre className="p-3.5 bg-slate-950 text-slate-100 font-mono text-[11px] whitespace-pre-wrap max-h-72 overflow-auto">
                  {session.rawTextPreview || 'Structured rows extracted cleanly.'}
                </pre>
              </div>
            </div>
          )}

          {/* STEP 4: MAP */}
          {step === 4 && session && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-100 font-bold text-slate-800">
                  Interactive Column &amp; Schema Field Mapping
                </div>
                {session.columnMappings.length === 0 ? (
                  <div className="p-4 text-slate-500 overflow-x-auto">No tabular columns detected (document will be archived cleanly to Vault).</div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-2 px-3">Source File Column / Tag</th>
                        <th className="py-2 px-3">Sample Value</th>
                        <th className="py-2 px-3">Mapped Target Field</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {session.columnMappings.map((cm) => (
                        <tr key={cm.sourceColumn}>
                          <td className="py-2 px-3 font-mono font-bold text-slate-800">{cm.sourceColumn}</td>
                          <td className="py-2 px-3 text-slate-500 truncate max-w-xs">{cm.sampleValue || '—'}</td>
                          <td className="py-2 px-3">
                            <select
                              value={cm.targetField}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateSession((prev) => ({
                                  ...prev,
                                  columnMappings: prev.columnMappings.map((m) =>
                                    m.sourceColumn === cm.sourceColumn ? { ...m, targetField: val } : m
                                  ),
                                }));
                              }}
                              className="border border-slate-300 rounded-lg px-2 py-1 bg-white font-semibold"
                            >
                              {STANDARD_MAPPING_TARGETS.map((t) => (
                                <option key={t.value} value={t.value}>{t.label}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {session.unmappedData.length > 0 && (
                <div className="border border-amber-200 bg-amber-50/50 rounded-xl p-3.5 space-y-2">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <FileCode2 className="w-4 h-4" />
                    <span>Preserved Unmapped Keys / Custom XML Tags ({session.unmappedData.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {session.unmappedData.map((u, idx) => (
                      <div key={idx} className="p-2 rounded bg-white border border-amber-200/80">
                        <div className="font-mono font-bold text-[10.5px] text-slate-800 truncate">{u.keyPath}</div>
                        <div className="text-[11px] text-slate-600 truncate">{u.valuePreview}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 5: VALIDATE */}
          {step === 5 && session && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <div className="font-bold text-slate-900">Duplicate &amp; Compliance Conflict Policy</div>
                  <div className="text-[11px] text-slate-500">Checks PAN, TAN, GSTIN regex, Dr=Cr balance, FY/TY consistency &amp; existing records.</div>
                </div>
                <select
                  value={session.duplicatePolicy}
                  onChange={(e) =>
                    updateSession((prev) => ({
                      ...prev,
                      duplicatePolicy: e.target.value as DuplicatePolicy,
                    }))
                  }
                  className="border border-slate-300 rounded-lg px-3 py-1.5 bg-white font-bold"
                >
                  <option value="skip">Skip Detected Duplicates (Recommended)</option>
                  <option value="overwrite">Include &amp; Overwrite / Replace</option>
                  <option value="keep_both">Keep Both Records</option>
                </select>
              </div>

              {session.validationIssues.length === 0 ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2.5 font-bold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                  <span>All PAN, TAN, GSTIN, Balance (Dr = Cr), and Year checks passed cleanly.</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {session.validationIssues.map((iss) => (
                    <div
                      key={iss.id}
                      className={`p-2.5 rounded-lg border flex items-start gap-2 ${
                        iss.severity === 'error'
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : iss.severity === 'warning'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-sky-50 border-sky-200 text-sky-900'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div>
                        {iss.field && <strong className="mr-1">[{iss.field}]</strong>}
                        <span>{iss.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 6: PREVIEW & EDIT */}
          {step === 6 && session && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-slate-800">
                  Interactive Staging Preview ({session.rows.filter((r) => r.selected).length} of {session.rows.length} rows selected)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateSession((p) => ({ ...p, rows: p.rows.map((r) => ({ ...r, selected: true })) }))}
                    className="px-2.5 py-1 rounded border border-slate-300 font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSession((p) => ({ ...p, rows: p.rows.map((r) => ({ ...r, selected: false })) }))}
                    className="px-2.5 py-1 rounded border border-slate-300 font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#0f2145] text-white text-[11px] sticky top-0">
                    <tr>
                      <th className="py-2 px-2.5">Use</th>
                      <th className="py-2 px-2.5">Date</th>
                      <th className="py-2 px-2.5">Ref / No</th>
                      <th className="py-2 px-2.5">Ledger / Party / Particulars</th>
                      <th className="py-2 px-2.5 text-right">Debit (₹)</th>
                      <th className="py-2 px-2.5 text-right">Credit (₹)</th>
                      <th className="py-2 px-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {session.rows.slice(0, 150).map((row) => (
                      <tr key={row.rowId} className={row.isDuplicate ? 'bg-amber-50/60' : ''}>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => {
                              const chk = e.target.checked;
                              setSession((p) =>
                                p
                                  ? { ...p, rows: p.rows.map((r) => (r.rowId === row.rowId ? { ...r, selected: chk } : r)) }
                                  : null
                              );
                            }}
                          />
                        </td>
                        <td className="py-1.5 px-2.5 font-mono">{String(row.data.date || '—').slice(0, 12)}</td>
                        <td className="py-1.5 px-2.5 font-mono">{String(row.data.voucherNo || '—').slice(0, 20)}</td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={String(row.data.particulars || row.data.ledgerName || '')}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSession((p) =>
                                p
                                  ? {
                                      ...p,
                                      rows: p.rows.map((r) =>
                                        r.rowId === row.rowId ? { ...r, data: { ...r.data, particulars: val } } : r
                                      ),
                                    }
                                  : null
                              );
                            }}
                            className="w-full border border-slate-200 rounded px-1.5 py-0.5 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{Number(row.data.debit || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{Number(row.data.credit || row.data.amount || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-2.5 text-[10.5px]">
                          {row.isDuplicate ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                              Dup: {row.duplicateReason}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 7: IMPORT CONFIRM */}
          {step === 7 && session && (
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 text-center max-w-xl mx-auto">
              <ShieldCheck className="w-10 h-10 text-[#881337] mx-auto" />
              <h3 className="text-base font-black text-slate-900">
                Confirm Reversible Atomic Import into {session.targetSuite.toUpperCase()}
              </h3>
              <p className="text-slate-600">
                Ready to commit <strong>{session.rows.filter((r) => r.selected).length}</strong> selected record(s) for Client{' '}
                <strong>{session.clientCode}</strong> (FY {session.fy} · {session.applicableAct} Act), plus archive source file in the Records Storage Vault.
              </p>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoOpenDestination}
                  onChange={(e) => setAutoOpenDestination(e.target.checked)}
                />
                <span>Automatically open considered destination workspace after import</span>
              </label>
              <div>
                <button
                  type="button"
                  onClick={handleCommit}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#881337] hover:bg-[#9f1239] text-white font-black text-xs cursor-pointer shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Commit Import Batch &amp; Sync Suite</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 8: RECONCILE */}
          {step === 8 && session && commitResult && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-center justify-between gap-3">
                <div>
                  <div className="font-black text-sm">Import Committed · Batch {commitResult.batch.id}</div>
                  <div className="text-[11px]">{commitResult.batch.summary}</div>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-700 text-white font-bold">
                  {commitResult.reconciliation.importedCount} Imported
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1.5">
                  <div className="font-bold text-slate-900">Imported Batch Reconciliation</div>
                  <div className="flex justify-between"><span>Total Records in Upload:</span><strong>{commitResult.reconciliation.totalRowsInFile}</strong></div>
                  <div className="flex justify-between"><span>Committed Records:</span><strong className="text-emerald-700">{commitResult.reconciliation.importedCount}</strong></div>
                  <div className="flex justify-between"><span>Skipped Duplicates:</span><strong className="text-amber-700">{commitResult.reconciliation.skippedDuplicates}</strong></div>
                  <div className="flex justify-between"><span>Vault Document ID:</span><strong className="font-mono">{commitResult.batch.linkedDocumentId}</strong></div>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1.5">
                  <div className="font-bold text-slate-900">Live Books Financial Impact (Client {clientCode} · FY {fy})</div>
                  <div className="flex justify-between"><span>Trial Balance Status:</span><strong>{currentBooksFinancials.trialBalanced ? 'Balanced (Dr = Cr)' : 'Check Variance'}</strong></div>
                  <div className="flex justify-between"><span>Total P&amp;L Income:</span><strong className="font-mono">{money(currentBooksFinancials.totalIncome)}</strong></div>
                  <div className="flex justify-between"><span>Net Profit / (Loss):</span><strong className="font-mono">{money(currentBooksFinancials.netProfitLoss)}</strong></div>
                  <div className="flex justify-between"><span>Total Balance Sheet Assets:</span><strong className="font-mono">{money(currentBooksFinancials.totalAssets)}</strong></div>
                </div>
              </div>
              {onNavigateToDestination && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateToDestination(commitResult.destination);
                      onClose();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                  >
                    <span>Open Destination: {commitResult.destination.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 9: FINAL REPORT & ROLLBACK */}
          {step === 9 && session && commitResult && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="font-black text-slate-900 text-sm">Final Audit &amp; Compliance Import Report</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                  <div><span className="text-slate-500 block">Batch ID</span><strong>{commitResult.batch.id}</strong></div>
                  <div><span className="text-slate-500 block">Target Suite</span><strong>{commitResult.batch.targetSuite.toUpperCase()}</strong></div>
                  <div><span className="text-slate-500 block">Destination Tab</span><strong>{commitResult.destination.subTab}</strong></div>
                  <div><span className="text-slate-500 block">Created Object IDs</span><strong>{commitResult.batch.createdIds.length}</strong></div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={exportSessionReportJson}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#0f2145]" />
                    <span>Download Final Import Audit Report (.json)</span>
                  </button>

                  {onNavigateToDestination && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateToDestination(commitResult.destination);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                    >
                      <span>Open {commitResult.destination.label}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {rolledBackBatchId === commitResult.batch.id ? (
                  <span className="px-3 py-1.5 rounded-lg bg-amber-100 text-amber-900 font-bold">
                    Batch Rolled Back Successfully
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRollbackBatch(commitResult.batch)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rollback This Import Batch</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Step {step} of 9 · All commits preserve unmapped data &amp; remain 100% reversible
          </div>
          <div className="flex items-center gap-2">
            {step > 1 && step < 8 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-bold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
            {step >= 2 && step < 7 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(7, s + 1))}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#172f61] text-white font-bold cursor-pointer"
              >
                <span>Next Step</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 8 && (
              <button
                type="button"
                onClick={() => setStep(9)}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#172f61] text-white font-bold cursor-pointer"
              >
                <span>View Final Report</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
