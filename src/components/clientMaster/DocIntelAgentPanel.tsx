import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyCheck,
  FileCheck2,
  FileSearch,
  FileWarning,
  FolderKanban,
  HelpCircle,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  CalculationTrace,
  CentralDocumentRecord,
  ClientMaster,
  DocIntelBatchReport,
  DocIntelFileInput,
  DocIntelMissingSummary,
} from '../../types';
import {
  fetchDeptHMissingCheckApi,
  runDeptHBatchExaminationApi,
} from '../../utils/sync';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';

interface DocIntelAgentPanelProps {
  clients: ClientMaster[];
  selectedClient?: ClientMaster;
  centralDocs: CentralDocumentRecord[];
  activeFy: string;
  currentUser?: AppUser | null;
  onSelectClientCode?: (code: string) => void;
  onUpdateState?: (updater: (prev: AppState) => AppState) => void;
}

const FY_OPTIONS = ['2026-27', '2025-26', '2024-25', '2023-24'];
const MAX_SINGLE_FILE_BYTES = 14 * 1024 * 1024;

function isTextExtractableFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    /\.(xml|json|txt|fvu|csv)$/i.test(name) ||
    file.type.startsWith('text/') ||
    file.type.includes('xml') ||
    file.type.includes('json')
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const DocIntelAgentPanel: React.FC<DocIntelAgentPanelProps> = ({
  clients,
  selectedClient,
  centralDocs,
  activeFy,
  currentUser,
  onSelectClientCode,
  onUpdateState,
}) => {
  const [targetClientCode, setTargetClientCode] = useState<string>(
    selectedClient?.code || clients[0]?.code || ''
  );
  const [targetFy, setTargetFy] = useState<string>(activeFy || '2026-27');
  const [queuedFiles, setQueuedFiles] = useState<DocIntelFileInput[]>([]);
  const [selectedRepoDocIds, setSelectedRepoDocIds] = useState<string[]>([]);
  const [allowAiOcr, setAllowAiOcr] = useState<boolean>(true);
  const [running, setRunning] = useState<boolean>(false);
  const [loadingMissing, setLoadingMissing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [report, setReport] = useState<DocIntelBatchReport | null>(null);
  const [missingPreview, setMissingPreview] = useState<DocIntelMissingSummary | null>(null);
  const [showTraceModal, setShowTraceModal] = useState<CalculationTrace | null>(null);
  const [expandedFileId, setExpandedFileId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedClient?.code) {
      setTargetClientCode(selectedClient.code);
    }
  }, [selectedClient?.code]);

  useEffect(() => {
    setSelectedRepoDocIds([]);
    setReport(null);
    setMissingPreview(null);
    setErrorMsg('');
  }, [targetClientCode, targetFy]);

  const activeClient = useMemo(
    () =>
      clients.find((c) => c.code === targetClientCode) ||
      selectedClient ||
      clients[0],
    [clients, targetClientCode, selectedClient]
  );

  const clientRepoDocs = useMemo(() => {
    const code = String(activeClient?.code || '').trim().toUpperCase();
    if (!code) return [];
    return centralDocs.filter(
      (d) => String(d.clientCode || '').trim().toUpperCase() === code && !d.isArchived
    );
  }, [centralDocs, activeClient?.code]);

  const handleLocalFilePick = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg('');
    const picked: DocIntelFileInput[] = [];
    const repoPayloads: Array<{
      fileName: string;
      mimeType: string;
      bytes: Uint8Array;
      textSample?: string;
    }> = [];
    for (const file of Array.from(fileList)) {
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        setErrorMsg(`File "${file.name}" exceeds the 14 MB per-file Dept H limit.`);
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isTextExtractableFile(file)) {
        const textContent = await file.text();
        picked.push({
          fileName: file.name,
          mimeType: file.type || 'text/plain',
          textContent,
        });
        repoPayloads.push({
          fileName: file.name,
          mimeType: file.type || 'text/plain',
          bytes,
          textSample: textContent,
        });
      } else {
        const base64Data = await fileToBase64(file);
        picked.push({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        });
        repoPayloads.push({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
        });
      }
    }
    if (picked.length > 0) {
      setQueuedFiles((prev) => [...prev, ...picked].slice(0, 25));
      if (repoPayloads.length > 0 && onUpdateState) {
        onUpdateState((prev) => {
          let next = prev;
          for (const p of repoPayloads) {
            next = registerRecognizedUploadIntoState(next, {
              fileName: p.fileName,
              mimeType: p.mimeType,
              bytes: p.bytes,
              textSample: p.textSample,
              originSuiteId: 'utilities',
              sourceUploader: 'Dept H Document Intelligence Agent',
              clientCodeHint: activeClient?.code,
              fyHint: targetFy,
              actorName: currentUser?.name,
              actorUserId: currentUser?.id,
            }).nextState;
          }
          return next;
        });
      }
    }
  };

  const toggleRepoDoc = (docId: string) => {
    setSelectedRepoDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleRunMissingCheck = async () => {
    if (!activeClient?.code) {
      setErrorMsg('Select an assigned client first.');
      return;
    }
    setLoadingMissing(true);
    setErrorMsg('');
    const res = await fetchDeptHMissingCheckApi(activeClient.code, targetFy);
    setLoadingMissing(false);
    if (!res.success || !res.summary) {
      setErrorMsg(res.error || 'Failed to check missing mandatory documents.');
      return;
    }
    setMissingPreview(res.summary);
  };

  const handleRunBatchExamination = async () => {
    if (!activeClient?.code) {
      setErrorMsg('Select a client before running Document Intelligence.');
      return;
    }
    if (queuedFiles.length === 0 && selectedRepoDocIds.length === 0) {
      setErrorMsg('Stage at least one uploaded file or select existing Central Repository documents.');
      return;
    }
    setRunning(true);
    setErrorMsg('');
    const res = await runDeptHBatchExaminationApi({
      clientCode: activeClient.code,
      fy: targetFy,
      files: queuedFiles,
      centralDocIds: selectedRepoDocIds,
      allowAiOcr,
    });
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department H document examination failed.');
      return;
    }
    setReport(res.report);
    setMissingPreview(res.report.missingSummary);
  };

  const activeMissing = report?.missingSummary || missingPreview;

  return (
    <div className="space-y-4">
      {/* Dept H Header & Scope Selector */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0f2145] text-[#d4af37] flex items-center justify-center shrink-0">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[#0f2145] dark:text-white">
                  Department H · Document Intelligence & Evidence Agent
                </h3>
                <span className="px-2 py-0.5 rounded bg-[#fff1f2] dark:bg-[#881337]/40 text-[#881337] dark:text-rose-200 text-[10px] font-bold uppercase tracking-wide border border-rose-200 dark:border-rose-800">
                  AI Working Paper Prep
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-file Tally/Zoho/SAP XML, GST/ITR JSON, NSDL FVU & PDF/Image classification, SHA-256 deduplication, cross-client PAN/TAN/GSTIN verification, and SA 230 readiness scoring.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={activeClient?.code || ''}
              onChange={(e) => {
                setTargetClientCode(e.target.value);
                onSelectClientCode?.(e.target.value);
              }}
              aria-label="Target Client"
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium text-xs"
            >
              {clients.length === 0 ? (
                <option value="">No authorized clients</option>
              ) : (
                clients.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.clientId} · {c.name} ({c.pan})
                  </option>
                ))
              )}
            </select>

            <select
              value={targetFy}
              onChange={(e) => setTargetFy(e.target.value)}
              aria-label="Target Financial Year"
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
            >
              {FY_OPTIONS.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleRunMissingCheck}
              disabled={loadingMissing || !activeClient}
              className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-50"
            >
              {loadingMissing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSearch className="w-3.5 h-3.5" />}
              <span>Check Mandatory Docs</span>
            </button>
          </div>
        </div>

        {/* Staged Batch Drop & Central Repo Selection */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Direct Multi-File Stager */}
          <div className="lg:col-span-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0f2145] dark:text-white flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-[#881337]" />
                <span>Stage External Evidence Files (Batch up to 25)</span>
              </span>
              <label className="px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-semibold cursor-pointer hover:bg-[#1a346b]">
                <span>Select Files</span>
                <input
                  type="file"
                  multiple
                  accept=".xml,.json,.txt,.fvu,.csv,.pdf,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleLocalFilePick(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {queuedFiles.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Supports Tally/Zoho/SAP XML, GSTR-1/2B/3B JSON, ITR/AIS JSON, NSDL FVU/TXT, CSV, and scanned PDF/Images.
              </p>
            ) : (
              <div className="space-y-1.5 pr-1">
                {queuedFiles.map((qf, idx) => (
                  <div
                    key={`${qf.fileName}-${idx}`}
                    className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div className="truncate pr-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{qf.fileName}</span>
                      <span className="ml-2 text-[10px] font-mono text-slate-500">
                        {qf.textContent ? 'Structured/Text' : 'Binary/AI OCR'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600"
                      aria-label={`Remove ${qf.fileName}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Existing Client Repository Documents */}
          <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0f2145] dark:text-white flex items-center gap-1.5">
                <FolderKanban className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Include Central Repository Docs ({clientRepoDocs.length})</span>
              </span>
              {clientRepoDocs.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRepoDocIds(
                      selectedRepoDocIds.length === clientRepoDocs.length
                        ? []
                        : clientRepoDocs.slice(0, 50).map((d) => d.id)
                    )
                  }
                  className="text-[11px] font-semibold text-[#881337] dark:text-rose-300 hover:underline"
                >
                  {selectedRepoDocIds.length === clientRepoDocs.length ? 'Clear All' : 'Select All'}
                </button>
              )}
            </div>

            {clientRepoDocs.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                No active repository files currently stored for {activeClient?.name || 'this client'}.
              </p>
            ) : (
              <div className="space-y-1 pr-1">
                {clientRepoDocs.map((doc) => {
                  const checked = selectedRepoDocIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className={`px-2.5 py-1.5 rounded border flex items-center justify-between text-xs cursor-pointer ${
                        checked
                          ? 'bg-[#fff1f2] dark:bg-[#881337]/25 border-rose-300 dark:border-rose-800'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRepoDoc(doc.id)}
                          className="rounded border-slate-300 text-[#881337]"
                        />
                        <span className="truncate font-medium">{doc.fileName}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0 ml-2">
                        {doc.subfolderCode} · {doc.fy}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Execution Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-200 dark:border-slate-800">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={allowAiOcr}
              onChange={(e) => setAllowAiOcr(e.target.checked)}
              className="rounded border-slate-300 text-[#881337]"
            />
            <Sparkles className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>Enable server-side AI OCR for unstructured PDF/Image notices & invoices (PII scrubbed before model call)</span>
          </label>

          <button
            type="button"
            onClick={handleRunBatchExamination}
            disabled={running || !activeClient || (queuedFiles.length === 0 && selectedRepoDocIds.length === 0)}
            className="px-4 py-2 rounded-md bg-[#881337] text-white text-xs font-bold hover:bg-[#6f0f2d] disabled:opacity-50 flex items-center gap-2"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCheck2 className="w-4 h-4" />}
            <span>
              {running
                ? 'Examining Evidence Batch...'
                : `Examine ${queuedFiles.length + selectedRepoDocIds.length} File(s) with Dept H`}
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Critical Cross-Client Mismatch Alert Banner */}
      {report && report.crossClientMismatches > 0 && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-500 text-xs text-rose-900 dark:text-rose-100 space-y-1.5">
          <div className="font-bold flex items-center gap-2 text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4" />
            <span>
              HOLD: {report.crossClientMismatches} Cross-Client PAN/TAN/GSTIN Mismatch(es) Detected — Assignment Blocked for Human Review
            </span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {report.exceptionsCreated
              .filter((ex) => ex.riskLevel === 'Critical')
              .map((ex) => (
                <li key={ex.id}>
                  <span className="font-semibold">{ex.title}:</span> {ex.description}
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Batch KPI Strip & Interactive "Why This Number?" Trace Trigger */}
      {report && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Files Analyzed</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white mt-1">
              {report.filesAnalyzed}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">SHA-256 Duplicates</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-600 mt-1 flex items-center gap-1.5">
              <span>{report.duplicatesFound}</span>
              <CopyCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Client ID Mismatches</div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                report.crossClientMismatches > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {report.crossClientMismatches}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase">Doc Readiness</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-white mt-1">
                {report.missingSummary.readinessPct}%
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTraceModal(report.calculationTrace)}
              className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-[#0f2145] hover:text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
              title="Inspect deterministic Calculation Trace"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Why?</span>
            </button>
          </div>
        </div>
      )}

      {/* Analyzed Files Table */}
      {report && report.results.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-[#0f2145] dark:text-white">
              File Classification, Subfolder Routing & Identity Verification
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              Assignment {report.assignmentId}
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {report.results.map((r) => {
              const isExpanded = expandedFileId === r.fileId;
              const isMismatch = ['PAN_MISMATCH', 'GSTIN_MISMATCH', 'TAN_MISMATCH'].includes(r.clientMatchStatus);
              return (
                <div key={r.fileId} className="p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-[#0f2145] dark:text-white truncate">{r.fileName}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                        {r.detectedKind}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-mono text-[10px]">
                        Subfolder {r.recommendedSubfolderCode} · {r.recommendedSuite}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {r.isDuplicate && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 font-semibold text-[10px]">
                          SHA-256 Duplicate
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                          isMismatch
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                            : r.clientMatchStatus === 'MATCHED_CLIENT'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {r.clientMatchStatus}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {Math.round(r.confidence * 100)}% · {r.extractionMethod}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedFileId(isExpanded ? null : r.fileId)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Toggle extracted details"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="text-slate-600 dark:text-slate-300">{r.summary}</div>

                  {r.duplicateReason && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                      Duplicate detail: {r.duplicateReason}
                    </div>
                  )}
                  {r.mismatchDetail && (
                    <div className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                      Identity exception: {r.mismatchDetail}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 font-mono text-[11px]">
                        <span>PAN: {r.detectedPan || '—'}</span>
                        <span>TAN: {r.detectedTan || '—'}</span>
                        <span>GSTIN: {r.detectedGstin || '—'}</span>
                        <span>FY / AY: {r.detectedFy} / {r.detectedAy}</span>
                        <span>Rows: {r.structuredMetrics.rowCount}</span>
                        <span>Turnover: ₹{r.structuredMetrics.totalTurnover.toLocaleString('en-IN')}</span>
                        <span>ITC: ₹{r.structuredMetrics.totalItc.toLocaleString('en-IN')}</span>
                        <span>TDS: ₹{r.structuredMetrics.totalTds.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 break-all">
                        SHA-256: {r.sha256Hash}
                      </div>
                      {r.extractedRowsPreview.length > 0 && (
                        <div className="border border-slate-200 dark:border-slate-800 rounded overflow-x-auto">
                          <table className="w-full text-[11px] text-left">
                            <thead className="bg-slate-100 dark:bg-slate-900 font-semibold">
                              <tr>
                                {Object.keys(r.extractedRowsPreview[0]).map((col) => (
                                  <th key={col} className="px-2 py-1 whitespace-nowrap">{col}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                              {r.extractedRowsPreview.slice(0, 10).map((row, idx) => (
                                <tr key={idx}>
                                  {Object.keys(r.extractedRowsPreview[0]).map((col) => (
                                    <td key={col} className="px-2 py-1 whitespace-nowrap">
                                      {String(row[col] ?? '')}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mandatory Document Missing Checklist + Working Paper Preview */}
      {activeMissing && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0f2145] dark:text-white flex items-center gap-1.5">
                <FileWarning className="w-4 h-4 text-[#881337]" />
                <span>Mandatory Document Checklist · {activeMissing.clientName} (FY {activeMissing.fy})</span>
              </div>
              <span className="font-mono text-xs font-bold text-[#0f2145] dark:text-white">
                {activeMissing.presentMandatory}/{activeMissing.totalMandatory} ({activeMissing.readinessPct}%)
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {activeMissing.items.map((item) => (
                <div key={item.key} className="py-2 flex items-center justify-between text-xs gap-2">
                  <div>
                    <div className="font-semibold">{item.label}</div>
                    <div className="text-[11px] text-slate-500">
                      Subfolder {item.subfolderCode} · {item.fyScope} · {item.reason}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                      item.status === 'Present'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {report?.workingPaper && (
            <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0f2145] dark:text-white">
                  {report.workingPaper.title}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                  Stage: {report.workingPaper.approvalStage}
                </span>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-950 font-medium text-slate-700 dark:text-slate-200">
                {report.workingPaper.findingsSummary}
              </div>
              <div>
                <div className="font-semibold text-slate-500 uppercase text-[10px] mb-1">Procedures Performed</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                  {report.workingPaper.proceduresPerformed.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Conclusion: </span>
                  <span>{report.workingPaper.conclusion}</span>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                Prepared by: {report.workingPaper.preparedBy} · Governing Act: {report.workingPaper.governingAct}
                {currentUser?.name ? ` · Active Reviewer: ${currentUser.name}` : ''}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Interactive "Why This Number?" CalculationTrace Modal */}
      {showTraceModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
            <div className="bg-[#0f2145] text-white px-4 py-3 flex items-center justify-between">
              <div className="font-bold text-xs flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#d4af37]" />
                <span>Why This Number? · {showTraceModal.metricLabel}</span>
              </div>
              <button type="button" onClick={() => setShowTraceModal(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <div><span className="font-semibold">Final Computed Value:</span> <span className="font-mono font-bold text-[#881337] dark:text-rose-300">{String(showTraceModal.finalValue)}</span></div>
                <div><span className="font-semibold">Formula:</span> <span className="font-mono">{showTraceModal.formulaDescription}</span></div>
                <div><span className="font-semibold">Statutory Ref:</span> {showTraceModal.statutoryProvision}</div>
                <div><span className="font-semibold">Engine Ref:</span> <span className="font-mono text-[11px]">{showTraceModal.deterministicEngineRef} ({showTraceModal.ruleVersion})</span></div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">Step-by-Step Provenance</div>
                {showTraceModal.steps.map((step) => (
                  <div
                    key={step.stepNumber}
                    className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold">Step {step.stepNumber}: {step.label}</div>
                      <div className="text-slate-500">{step.operation}</div>
                    </div>
                    <span className="font-mono font-bold text-[#0f2145] dark:text-white shrink-0">
                      {String(step.outputValue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
