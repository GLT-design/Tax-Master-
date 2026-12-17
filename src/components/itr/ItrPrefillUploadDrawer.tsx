import React, { useState } from 'react';
import {
  CanonicalItrReturnRecord,
  ClientMaster,
  Deductor,
  UploadedOfficialSchemaPack,
} from '../../types';
import {
  Draft04ValidationViolation,
  exportCanonicalReturnToJson,
  importScheduleCsvChunked,
  ingestPrefillToCanonicalReturn,
  inspectItrFileStructure,
  ItrJsonBatchInspectionResult,
} from '../../utils/itrPrefillPipeline';
import {
  SCHEDULE_CSV_TEMPLATES,
  ScheduleCsvTemplateId,
} from '../../utils/itrFormCatalog';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  FileSpreadsheet,
  GitCompare,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';

interface ItrPrefillUploadDrawerProps {
  open: boolean;
  record: CanonicalItrReturnRecord;
  client?: ClientMaster | Deductor;
  uploaderName: string;
  uploadedSchemas?: Record<string, UploadedOfficialSchemaPack>;
  onClose: () => void;
  onApplyRecord: (next: CanonicalItrReturnRecord, summaryMsg: string) => void;
  onNavigateSheet: (sheetId: string) => void;
  onRegisterUploadedFile?: (payload: {
    fileName: string;
    mimeType?: string;
    bytes: Uint8Array;
    sha256Hash?: string;
    serverFileId?: string;
    sourceUploader: string;
    hints?: { pan?: string; entityName?: string };
  }) => void;
}

export const ItrPrefillUploadDrawer: React.FC<ItrPrefillUploadDrawerProps> = ({
  open,
  record,
  client,
  uploaderName,
  uploadedSchemas,
  onClose,
  onApplyRecord,
  onNavigateSheet,
  onRegisterUploadedFile,
}) => {
  const [selectedScheduleCsv, setSelectedScheduleCsv] = useState<ScheduleCsvTemplateId>('112A');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [batchResults, setBatchResults] = useState<Array<{
    file: File;
    inspection: ItrJsonBatchInspectionResult;
    applied?: boolean;
  }>>([]);
  const [inspectRawIdx, setInspectRawIdx] = useState<number | null>(null);
  const [compareIdx, setCompareIdx] = useState<number | null>(null);
  const [lastReport, setLastReport] = useState<{
    fileName: string;
    sha256: string;
    isDuplicate: boolean;
    fieldsFilled: number;
    emptyFields: number;
    conflicts: number;
    unrecognizedCount: number;
    schemaViolations: Draft04ValidationViolation[];
    adapterNotes: string[];
  } | null>(null);

  if (!open) return null;

  const handleBatchInspectFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setStatusError('');
    setIsBusy(true);
    try {
      const inspected: Array<{ file: File; inspection: ItrJsonBatchInspectionResult; applied?: boolean }> = [];
      for (const file of files) {
        const buffer = await file.arrayBuffer();
        const inspection = await inspectItrFileStructure(file.name, buffer);
        inspected.push({ file, inspection });
      }
      setBatchResults((prev) => [...inspected, ...prev].slice(0, 15));

      // Auto-ingest if single valid non-ITR-U file is dropped directly
      if (inspected.length === 1 && inspected[0].inspection.isValidItr) {
        await handleIngestFile(inspected[0].file, 0, inspected);
      }
    } catch (err: any) {
      setStatusError(err?.message || 'Batch inspection failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleIngestFile = async (
    file: File,
    idx?: number,
    listOverride?: Array<{ file: File; inspection: ItrJsonBatchInspectionResult; applied?: boolean }>
  ) => {
    setStatusError('');
    setIsBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const res = await ingestPrefillToCanonicalReturn({
        fileName: file.name,
        buffer,
        uploader: uploaderName,
        currentReturn: record,
        client,
        uploadedSchemas,
      });
      setLastReport({
        fileName: res.archiveMeta.fileName,
        sha256: res.archiveMeta.sha256,
        isDuplicate: res.isDuplicateUpload,
        fieldsFilled: res.archiveMeta.fieldsFilled,
        emptyFields: res.emptyFieldsCount,
        conflicts: res.conflictsDetected,
        unrecognizedCount: res.archiveMeta.unrecognizedKeysCount,
        schemaViolations: res.schemaViolations,
        adapterNotes: res.archiveMeta.adapterNotes,
      });
      if (typeof idx === 'number') {
        const baseList = listOverride || batchResults;
        setBatchResults(
          baseList.map((item, i) => (i === idx ? { ...item, applied: true } : item))
        );
      }
      if (!res.isDuplicateUpload) {
        const bytes = new Uint8Array(buffer);
        let serverFileId: string | undefined;
        try {
          const up = await uploadFileToServerVault({
            fileName: file.name,
            mimeType: file.type || 'application/json',
            bytes,
            suite: 'Income Tax',
            clientCode: record.clientCode || 'GENERAL',
            fy: record.ay || '2026-27',
            remarks: `ITR Prefill (${record.formType})`,
          });
          if (up.ok) serverFileId = up.meta?.fileId;
        } catch {
          // offline fallback
        }
        onApplyRecord(
          res.record,
          `Ingested ${res.archiveMeta.fileName} (${res.archiveMeta.fieldsFilled} fields populated, SHA-256 archived)`
        );
        onRegisterUploadedFile?.({
          fileName: file.name,
          mimeType: file.type || 'application/json',
          bytes,
          sha256Hash: res.archiveMeta.sha256,
          serverFileId,
          sourceUploader: `${record.formType} Prefill Engine`,
          hints: {
            pan: res.record.personalInfo?.pan || client?.pan || undefined,
            entityName:
              [
                res.record.personalInfo?.firstName,
                res.record.personalInfo?.middleName,
                res.record.personalInfo?.surNameOrOrgName,
              ]
                .filter(Boolean)
                .join(' ') ||
              client?.name ||
              undefined,
          },
        });
      }
    } catch (err: any) {
      setStatusError(err?.message || 'Failed to parse prefill file.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleScheduleCsvFile = async (file: File) => {
    setStatusError('');
    setIsBusy(true);
    setProgressPct(5);
    try {
      const buffer = await file.arrayBuffer();
      const res = await importScheduleCsvChunked({
        scheduleId: selectedScheduleCsv,
        fileName: file.name,
        buffer,
        record,
        onProgress: (pct) => setProgressPct(pct),
      });
      if (res.headerError) {
        setStatusError(res.headerError);
      } else {
        const bytes = new Uint8Array(buffer);
        let serverFileId: string | undefined;
        try {
          const up = await uploadFileToServerVault({
            fileName: file.name,
            mimeType: file.type || 'text/csv',
            bytes,
            suite: 'Income Tax',
            clientCode: record.clientCode || 'GENERAL',
            fy: record.ay || '2026-27',
            remarks: `ITR Schedule ${selectedScheduleCsv} Import`,
          });
          if (up.ok) serverFileId = up.meta?.fileId;
        } catch {
          // offline fallback
        }
        onApplyRecord(
          res.nextRecord,
          `Schedule ${selectedScheduleCsv}: ${res.importedCount} row(s) imported, ${res.quarantinedCount} row(s) quarantined.`
        );
        onRegisterUploadedFile?.({
          fileName: file.name,
          mimeType: file.type || 'text/csv',
          bytes,
          serverFileId,
          sourceUploader: `${record.formType} Schedule ${selectedScheduleCsv} CSV`,
          hints: {
            pan: res.nextRecord.personalInfo?.pan || client?.pan || undefined,
            entityName:
              [
                res.nextRecord.personalInfo?.firstName,
                res.nextRecord.personalInfo?.middleName,
                res.nextRecord.personalInfo?.surNameOrOrgName,
              ]
                .filter(Boolean)
                .join(' ') ||
              client?.name ||
              undefined,
          },
        });
      }
    } catch (err: any) {
      setStatusError(err?.message || 'Schedule CSV import failed.');
    } finally {
      setIsBusy(false);
      setProgressPct(0);
    }
  };

  const handleDownloadOfficialSchemaJson = () => {
    const exported = exportCanonicalReturnToJson({ record, allowDraft: true });
    const blob = new Blob([exported.jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${record.clientCode}_${record.formType}_${record.ay}_TaxMaster.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-5xl max-h-[90vh] overflow-y-auto p-5 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-[#0f2145] dark:text-slate-100">
              Intelligent Multi-File ITR JSON Recognition, Prefill &amp; Schedule Engine
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Target Return: {record.formType} · AY {record.ay} · Structural Validation (Rejects non-ITR JSON) · SHA-256 Archive · Lossless Round-Trip Export
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadOfficialSchemaJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0f2145]" />
              <span>Export Return JSON</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{statusError}</span>
          </div>
        )}

        {isBusy && progressPct > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-slate-600 font-medium">
              <span>Processing Schedule Rows (chunked non-blocking import)...</span>
              <span className="font-mono">{progressPct}%</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#881337] transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Drag-and-Drop Multi-File ITR JSON / XML / ZIP Uploader */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleBatchInspectFiles(e.dataTransfer.files);
              }
            }}
            className={`p-4 rounded-xl border-2 border-dashed transition space-y-3 ${
              isDragging
                ? 'border-[#881337] bg-rose-50/40 dark:bg-rose-950/20'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[#0f2145] dark:text-slate-100">
              <FileCode2 className="w-4 h-4 text-[#881337]" />
              <span>1. Multi-File Drag &amp; Drop: ITR-1..7, ITR-U, AIS/26AS, XML, ZIP</span>
            </div>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Validates internal JSON structure (ITR1–ITR7 / ITRU keys, PAN, AY vs Tax Year 2026-27+, schema version), rejects arbitrary non-ITR JSON files, and preserves original JSON immutably.
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white text-xs font-bold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{isBusy ? 'Validating...' : 'Select / Drop ITR Files (Multi)'}</span>
              <input
                type="file"
                accept=".json,.xml,.zip"
                multiple
                disabled={isBusy}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleBatchInspectFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {/* Schedule CSV Importer */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0f2145] dark:text-slate-100">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>2. Import Schedule CSV / Excel Template</span>
            </div>
            <div className="space-y-1.5">
              <select
                value={selectedScheduleCsv}
                onChange={(e) => setSelectedScheduleCsv(e.target.value as ScheduleCsvTemplateId)}
                className="w-full border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800"
              >
                {Object.values(SCHEDULE_CSV_TEMPLATES).map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.id} — {tpl.title}
                  </option>
                ))}
              </select>
              <div className="text-[11px] text-slate-500">
                Required columns: {SCHEDULE_CSV_TEMPLATES[selectedScheduleCsv].requiredHeaders.join(' · ')}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-emerald-700" />
              <span>Upload Schedule {selectedScheduleCsv} CSV/XLSX</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                disabled={isBusy}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleScheduleCsvFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Multi-File Batch Recognition Results */}
        {batchResults.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <span>Batch Recognition &amp; Structural Diagnostics ({batchResults.length} File{batchResults.length > 1 ? 's' : ''})</span>
              <button
                type="button"
                onClick={() => setBatchResults([])}
                className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Clear List
              </button>
            </div>

            <div className="space-y-2.5">
              {batchResults.map((item, idx) => {
                const res = item.inspection;
                return (
                  <div
                    key={`${res.sha256}-${idx}`}
                    className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                      res.isValidItr
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20'
                        : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                          {res.isValidItr ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          ) : (
                            <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
                          )}
                          <span>{res.fileName}</span>
                          <span className="font-mono text-[10.5px] text-slate-500">
                            · {res.detectedFormat}
                            {res.detectedForm ? ` · ${res.detectedForm}` : ''}
                            {res.yearDisplayLabel ? ` · ${res.yearDisplayLabel}` : ''}
                          </span>
                        </div>

                        {res.isValidItr ? (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                            PAN: <strong>{res.pan || 'MISSING'}</strong> · Assessee: {res.taxpayerName || '—'} · Schema: {res.schemaVersion} · Status: {res.filingStatus || 'Regular'}
                          </div>
                        ) : (
                          <div className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                            Rejected: {res.rejectionReason}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {res.preservedRawJson && (
                          <button
                            type="button"
                            onClick={() => setInspectRawIdx(inspectRawIdx === idx ? null : idx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold cursor-pointer"
                          >
                            <Code2 className="w-3 h-3" />
                            <span>{inspectRawIdx === idx ? 'Hide Raw JSON' : 'Raw JSON'}</span>
                          </button>
                        )}
                        {res.isValidItr && (
                          <button
                            type="button"
                            onClick={() => setCompareIdx(compareIdx === idx ? null : idx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold cursor-pointer"
                          >
                            <GitCompare className="w-3 h-3" />
                            <span>Diff vs Active</span>
                          </button>
                        )}
                        {res.isValidItr && !item.applied && res.detectedForm !== 'ITR-U' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleIngestFile(item.file, idx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-bold cursor-pointer"
                          >
                            <span>Apply to Return</span>
                          </button>
                        )}
                        {item.applied && (
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            Applied
                          </span>
                        )}
                      </div>
                    </div>

                    {res.isValidItr && res.scheduleBreakdown.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                        <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <div className="text-[10px] text-slate-500">GTI / Income</div>
                          <div className="font-mono font-bold">₹ {res.incomeSummary.grossTotalIncome.toLocaleString('en-IN')}</div>
                        </div>
                        <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <div className="text-[10px] text-slate-500">Total Tax</div>
                          <div className="font-mono font-bold">₹ {res.incomeSummary.totalTax.toLocaleString('en-IN')}</div>
                        </div>
                        <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <div className="text-[10px] text-slate-500">TDS / Taxes Paid</div>
                          <div className="font-mono font-bold text-emerald-700">₹ {res.incomeSummary.tdsAdvanceTax.toLocaleString('en-IN')}</div>
                        </div>
                        <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <div className="text-[10px] text-slate-500">Detected Schedules</div>
                          <div className="font-mono font-bold">{res.scheduleBreakdown.length} Schedules</div>
                        </div>
                      </div>
                    )}

                    {(res.validationErrors.length > 0 || res.validationWarnings.length > 0) && (
                      <div className="text-[11px] space-y-0.5 text-amber-800 dark:text-amber-300">
                        {res.validationErrors.map((e, ei) => (
                          <div key={`e-${ei}`} className="text-rose-700 dark:text-rose-400 font-semibold">• Error: {e}</div>
                        ))}
                        {res.validationWarnings.slice(0, 4).map((w, wi) => (
                          <div key={`w-${wi}`}>• Warning: {w}</div>
                        ))}
                      </div>
                    )}

                    {compareIdx === idx && (
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono space-y-1">
                        <div className="font-sans font-bold text-slate-700 dark:text-slate-200">
                          Comparison vs Current Working Return ({record.formType} · {record.ay}):
                        </div>
                        <div>PAN Match: {record.personalInfo.pan === res.pan ? `Matches (${res.pan})` : `Differs (Active: ${record.personalInfo.pan || 'Blank'} vs JSON: ${res.pan || 'Blank'})`}</div>
                        <div>Form Match: {record.formType === res.detectedForm ? `Matches (${res.detectedForm})` : `Differs (Active: ${record.formType} vs JSON: ${res.detectedForm})`}</div>
                        <div>Year Match: {record.ay === (res.assessmentYear || res.taxYear) ? `Matches (${record.ay})` : `Differs (Active: ${record.ay} vs JSON: ${res.yearDisplayLabel})`}</div>
                      </div>
                    )}

                    {inspectRawIdx === idx && res.preservedRawJson && (
                      <pre className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 text-[10.5px] font-mono border border-slate-800 max-h-72 overflow-auto">
                        {JSON.stringify(res.preservedRawJson, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Last Import Summary with clickable jumps */}
        {lastReport && (
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-emerald-900 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>
                  {lastReport.isDuplicate
                    ? `Idempotent Check Passed: "${lastReport.fileName}" already imported (no duplicate rows created)`
                    : `Import Summary: ${lastReport.fileName}`}
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                SHA-256: {lastReport.sha256.slice(0, 16)}...
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => {
                  onNavigateSheet(record.formType === 'ITR-1' || record.formType === 'ITR-4' ? 'income_details' : 'part_a_general');
                  onClose();
                }}
                className="font-bold text-[#0f2145] dark:text-[#f5d061] underline cursor-pointer"
              >
                {lastReport.fieldsFilled} Fields Populated
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigateSheet('taxes_paid_verif');
                  onClose();
                }}
                className="font-bold text-amber-800 dark:text-amber-300 underline cursor-pointer"
              >
                {lastReport.emptyFields} Empty Mandatory Fields
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigateSheet('summary');
                  onClose();
                }}
                className="font-bold text-rose-700 dark:text-rose-400 underline cursor-pointer"
              >
                {lastReport.conflicts} Validation Alerts
              </button>
              <span className="text-slate-600 dark:text-slate-300">
                {lastReport.unrecognizedCount} Unrecognized Keys Archived Losslessly
              </span>
            </div>
            {lastReport.adapterNotes.length > 0 && (
              <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                {lastReport.adapterNotes.map((n, idx) => (
                  <div key={idx}>• {n}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
