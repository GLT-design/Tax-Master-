import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  JustificationDefaultLineItem,
  JustificationReportRecord,
  JustificationResolutionStage,
} from '../../types';
import { money, uid } from '../../utils/tds';
import {
  JUSTIFICATION_STAGES,
  exportJustificationReportCsv,
  exportJustificationReportExcel,
  exportJustificationReportPdf,
  processJustificationUploadFile,
  updateJustificationDefaultStage,
} from '../../utils/justificationReportEngine';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { hasSuiteFeaturePermission } from '../../utils/accessGovernanceEngine';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { useUiFeedback } from '../UiFeedback';

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState: (updater: (prev: AppState) => AppState) => void;
}

export const JustificationReportWorkspace: React.FC<Props> = ({
  state,
  currentUser,
  onMutateState,
}) => {
  const feedback = useUiFeedback();
  const { ui, deductors, appUsers } = state;
  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';
  const canManage = hasSuiteFeaturePermission(currentUser, 'tds', 'manageJustificationDefaults');

  const reports = useMemo(() => {
    return (state.justificationReports || []).filter((r) => {
      if (ui.client && r.code !== ui.client) return false;
      if (ui.fy && r.fy !== ui.fy) return false;
      return true;
    });
  }, [state.justificationReports, ui.client, ui.fy]);

  const [selectedId, setSelectedId] = useState('');
  const activeReport: JustificationReportRecord | null = useMemo(() => {
    if (reports.length === 0) return null;
    return reports.find((r) => r.id === selectedId) || reports[0];
  }, [reports, selectedId]);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Volatile password & upload state
  const [uploading, setUploading] = useState(false);
  const [pendingProtectedFile, setPendingProtectedFile] = useState<{
    file: File;
    bytes: Uint8Array;
    vaultFileId?: string;
    wrongPassword?: boolean;
  } | null>(null);
  const [volatilePwd, setVolatilePwd] = useState('');

  // Modal for completing evidence/verification when moving stage or marking Resolved
  const [editingItem, setEditingItem] = useState<{
    item: JustificationDefaultLineItem;
    targetStage: JustificationResolutionStage;
    assignedStaff: string;
    evidenceRef: string;
    verificationNote: string;
    resolutionNotes: string;
  } | null>(null);

  const handleUploadProcess = async (
    file: File,
    bytes: Uint8Array,
    password?: string,
    existingVaultId?: string
  ) => {
    setUploading(true);
    try {
      let vaultFileId = existingVaultId;
      if (!vaultFileId) {
        const up = await uploadFileToServerVault({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          suite: 'TDS/TCS',
          clientCode: ui.client || deductors[0]?.code || 'GENERAL',
          fy: ui.fy || '2026-27',
          remarks: `TRACES Justification Report (${file.name})`,
        });
        if (up.ok && up.meta) vaultFileId = up.meta.fileId;
      }

      const res = await processJustificationUploadFile({
        bytes,
        fileName: file.name,
        volatilePassword: password,
        vaultFileId,
        defaultClientCode: ui.client || deductors[0]?.code || 'GENERAL',
        defaultFy: ui.fy || '2026-27',
        actor: actorName,
        state,
      });

      if (res.needsPassword) {
        setPendingProtectedFile({
          file,
          bytes,
          vaultFileId,
          wrongPassword: res.wrongPassword,
        });
        return;
      }

      if (!res.ok || !res.record) {
        feedback.notify(
          'Justification Extraction Error',
          'error',
          res.error || 'Unable to parse Justification Report.'
        );
        return;
      }

      const saved = res.record;
      setPendingProtectedFile(null);
      setVolatilePwd('');
      setSelectedId(saved.id);

      onMutateState((prev) => {
        const withJust: AppState = {
          ...prev,
          justificationReports: [saved, ...(prev.justificationReports || [])],
          auditLogs: [
            {
              id: uid(),
              timestamp: new Date().toISOString(),
              module: 'TDS Control' as const,
              summary: `Imported TRACES Justification Report ${saved.fileName} (${saved.totalDefaults} defaults, ${money(saved.totalOutstandingAmount)}) by ${actorName}`,
              code: saved.code,
            },
            ...(prev.auditLogs || []),
          ].slice(0, 200),
        };
        return registerRecognizedUploadIntoState(withJust, {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          serverFileId: vaultFileId,
          originSuiteId: 'tds',
          sourceUploader: 'TRACES Justification Report',
          clientCodeHint: saved.code && saved.code !== 'GENERAL' ? saved.code : undefined,
          fyHint: saved.fy || ui.fy,
          actorName,
          actorUserId: currentUser?.id,
          hints: {
            tan: saved.tan || undefined,
            entityName: saved.deductorName || undefined,
          },
          remarks: `TRACES Justification (${saved.totalDefaults} defaults)`,
        }).nextState;
      });

      feedback.notify(
        'Justification Report Parsed',
        'success',
        `Extracted ${saved.totalDefaults} default line(s) totaling ${money(saved.totalOutstandingAmount)}.`
      );
    } catch (err: any) {
      feedback.notify('Upload Error', 'error', err?.message || 'Unexpected upload failure.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await handleUploadProcess(file, bytes);
    }
  };

  const handleStageChangeQuick = (
    item: JustificationDefaultLineItem,
    nextStage: JustificationResolutionStage
  ) => {
    if (!activeReport) return;
    if (!canManage) {
      feedback.notify(
        'Permission Denied',
        'error',
        'You do not have permission to update Justification Default resolution stages.'
      );
      return;
    }

    if (nextStage === 'Resolved' && !item.evidenceRef && !item.verificationNote) {
      setEditingItem({
        item,
        targetStage: 'Resolved',
        assignedStaff: item.assignedStaff || actorName,
        evidenceRef: item.evidenceRef || '',
        verificationNote: item.verificationNote || '',
        resolutionNotes: item.resolutionNotes || '',
      });
      return;
    }

    const res = updateJustificationDefaultStage({
      record: activeReport,
      defaultId: item.id,
      nextStage,
      actor: actorName,
    });
    if (!res.ok || !res.updated) {
      feedback.notify('Stage Update Blocked', 'error', res.error || 'Cannot change stage.');
      return;
    }

    onMutateState((prev) => ({
      ...prev,
      justificationReports: (prev.justificationReports || []).map((r) =>
        r.id === activeReport.id ? res.updated! : r
      ),
    }));
  };

  const handleSaveEvidenceModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReport || !editingItem) return;
    const res = updateJustificationDefaultStage({
      record: activeReport,
      defaultId: editingItem.item.id,
      nextStage: editingItem.targetStage,
      assignedStaff: editingItem.assignedStaff,
      evidenceRef: editingItem.evidenceRef,
      verificationNote: editingItem.verificationNote,
      resolutionNotes: editingItem.resolutionNotes,
      actor: actorName,
    });
    if (!res.ok || !res.updated) {
      feedback.notify('Resolution Blocked', 'error', res.error || 'Verification required.');
      return;
    }
    onMutateState((prev) => ({
      ...prev,
      justificationReports: (prev.justificationReports || []).map((r) =>
        r.id === activeReport.id ? res.updated! : r
      ),
    }));
    setEditingItem(null);
    feedback.notify('Default Line Updated', 'success', `Updated to "${editingItem.targetStage}".`);
  };

  const handleDeleteReport = (rec: JustificationReportRecord) => {
    onMutateState((prev) => ({
      ...prev,
      justificationReports: (prev.justificationReports || []).filter((r) => r.id !== rec.id),
    }));
    if (selectedId === rec.id) setSelectedId('');
    feedback.notify('Report Removed', 'info', `Deleted ${rec.fileName}.`);
  };

  const filteredDefaults = useMemo(() => {
    if (!activeReport) return [];
    const q = search.trim().toLowerCase();
    return activeReport.defaults.filter((d) => {
      if (categoryFilter !== 'ALL' && d.defaultCategory !== categoryFilter) return false;
      if (stageFilter !== 'ALL' && d.resolutionStage !== stageFilter) return false;
      if (!q) return true;
      return (
        d.defaultCode.toLowerCase().includes(q) ||
        d.defaultDescription.toLowerCase().includes(q) ||
        (d.deducteePan || '').toLowerCase().includes(q) ||
        (d.deducteeName || '').toLowerCase().includes(q) ||
        (d.challanCinOrRef || '').toLowerCase().includes(q)
      );
    });
  }, [activeReport, categoryFilter, stageFilter, search]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <ShieldAlert className="w-5 h-5" />
            <span>TDS/TCS JUSTIFICATION REPORT – DEFAULT ANALYSIS &amp; RECTIFICATION CENTRE</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Upload TRACES Justification Reports (.zip, .xlsx, .xls, .csv, .txt, .pdf). Departmental computations stay strictly separated from independent TAXMASTER PRO recalculations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white text-xs font-semibold cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Analysing Report...' : 'Upload Justification File'}</span>
            <input
              type="file"
              multiple
              accept=".zip,.xlsx,.xls,.csv,.txt,.pdf"
              className="hidden"
              onChange={(e) => {
                handleFileSelect(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          {activeReport && (
            <>
              <button
                type="button"
                onClick={() => exportJustificationReportExcel(activeReport, actorName)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportJustificationReportCsv(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-sky-600" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportJustificationReportPdf(activeReport, actorName)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-rose-600" />
                <span>PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Selector Bar */}
      {reports.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-400">
              Loaded Reports ({reports.length}):
            </span>
            <select
              value={activeReport?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium max-w-md"
            >
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  Form {r.formCode} · {r.fy} {r.quarter} · {r.tan} · {r.fileName} ({r.totalDefaults} defaults)
                </option>
              ))}
            </select>
          </div>

          {activeReport && (
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Overall Status: {activeReport.rectificationStatus}
              </span>
              <button
                type="button"
                onClick={() => handleDeleteReport(activeReport)}
                className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!activeReport ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No Justification Report Imported Yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto mt-1">
            Upload a TRACES Justification Report (.zip protected or plain, .xlsx, .xls, .csv, .txt, or .pdf) to isolate Short Deduction, Short Payment, 201(1A) Interest, 234E Fee, Challan Mismatch &amp; PAN Errors with independent recalculations.
          </p>
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Default Lines</div>
              <div className="text-lg font-bold font-mono tabular-nums">{activeReport.totalDefaults}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Short Deduction / Pay</div>
              <div className="text-base font-bold font-mono tabular-nums text-rose-600">
                {money(activeReport.totalShortDeduction + activeReport.totalShortPayment)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Interest u/s 201(1A)</div>
              <div className="text-base font-bold font-mono tabular-nums text-amber-600">
                {money(activeReport.totalInterest)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Late Fee u/s 234E</div>
              <div className="text-base font-bold font-mono tabular-nums text-amber-600">
                {money(activeReport.totalLateFee)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">PAN / Challan Issues</div>
              <div className="text-lg font-bold font-mono tabular-nums">
                {activeReport.panDefaultsCount + activeReport.challanDefaultsCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Dept Payable</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061]">
                {money(activeReport.totalOutstandingAmount)}
              </div>
            </div>
          </div>

          {/* Filter Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PAN, code, description, or challan..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All Categories</option>
              <option value="Short Deduction">Short Deduction</option>
              <option value="Short Payment">Short Payment</option>
              <option value="Interest u/s 201(1A)">Interest u/s 201(1A)</option>
              <option value="Late Filing Fee u/s 234E">Late Filing Fee u/s 234E</option>
              <option value="Penalty">Penalty</option>
              <option value="Challan Mismatch">Challan Mismatch</option>
              <option value="PAN Error">PAN Error</option>
              <option value="Section / Date Error">Section / Date Error</option>
              <option value="Duplicate Entry">Duplicate Entry</option>
            </select>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All 9 Workflow Stages</option>
              {JUSTIFICATION_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Defaults Table: Strictly Separating Departmental vs TAXMASTER PRO Recalculation */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left">Default Category &amp; Ref</th>
                    <th className="px-3 py-2 text-left">PAN / Sec / Challan</th>
                    <th className="px-3 py-2 text-right">Dept Base (Orig / Req)</th>
                    <th className="px-3 py-2 text-right">Departmental Demand</th>
                    <th className="px-3 py-2 text-left">TAXMASTER PRO Recalc (Independent)</th>
                    <th className="px-3 py-2 text-left">9-Stage Resolution &amp; Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDefaults.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No default lines match your filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredDefaults.map((d) => {
                      const tmVal =
                        d.recalculatedShortDeduction ??
                        d.recalculatedInterest ??
                        d.recalculatedFee234e;
                      return (
                        <tr key={d.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5 max-w-[230px]">
                            <div className="font-bold text-slate-900 dark:text-slate-100">{d.defaultCategory}</div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{d.defaultDescription}</div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">{d.transactionRef}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-semibold">{d.deducteePan || 'Not Available'}</div>
                            {d.deducteeName && <div className="text-[11px] text-slate-600 dark:text-slate-400">{d.deducteeName}</div>}
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Sec: {d.sectionCode || '—'} · Challan: {d.challanCinOrRef || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[11px]">
                            <div>
                              Orig:{' '}
                              {d.originalReportedAmount === null ? (
                                <span className="text-slate-400">Not Available</span>
                              ) : (
                                money(d.originalReportedAmount)
                              )}
                            </div>
                            <div>
                              Req:{' '}
                              {d.departmentalCorrectAmount === null ? (
                                <span className="text-slate-400">Not Available</span>
                              ) : (
                                money(d.departmentalCorrectAmount)
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="font-bold text-rose-600">{money(d.amountPayableDepartment)}</div>
                            <div className="text-[10px] text-slate-500">
                              Tax {money(d.taxInvolved)} · Int{' '}
                              {d.departmentalInterest === null ? 'Not Available' : money(d.departmentalInterest)} · Fee{' '}
                              {d.departmentalFee234e === null ? 'Not Available' : money(d.departmentalFee234e)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 max-w-[240px]">
                            <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {tmVal === null ? 'Not Available' : money(tmVal)}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              {d.recalculationBasis}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 min-w-[210px] space-y-1.5">
                            <select
                              disabled={!canManage}
                              value={d.resolutionStage}
                              onChange={(e) =>
                                handleStageChangeQuick(d, e.target.value as JustificationResolutionStage)
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold"
                            >
                              {JUSTIFICATION_STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-slate-500">
                                {d.evidenceRef ? `Ref: ${d.evidenceRef}` : 'No evidence attached'}
                              </span>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingItem({
                                      item: d,
                                      targetStage: d.resolutionStage,
                                      assignedStaff: d.assignedStaff || actorName,
                                      evidenceRef: d.evidenceRef || '',
                                      verificationNote: d.verificationNote || '',
                                      resolutionNotes: d.resolutionNotes || '',
                                    })
                                  }
                                  className="text-[#0f2145] dark:text-[#f5d061] font-semibold hover:underline cursor-pointer"
                                >
                                  Attach Evidence
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Revision History */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-2">
              Rectification Audit &amp; Revision Trail ({activeReport.revisionHistory.length})
            </h3>
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
              {activeReport.revisionHistory.map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{h.action}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-400">{h.note}</span>
                  </div>
                  <span className="font-mono text-slate-400 whitespace-nowrap">
                    {h.actor} · {h.timestamp.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Volatile Password Modal */}
      {pendingProtectedFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0f2145] dark:text-[#f5d061]">
                <KeyRound className="w-4 h-4" />
                <span>Password Required — Justification Report</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingProtectedFile(null);
                  setVolatilePwd('');
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Archive/PDF <span className="font-mono font-semibold">{pendingProtectedFile.file.name}</span> is encrypted. Enter password once to decrypt in volatile memory (never saved).
            </p>
            {pendingProtectedFile.wrongPassword && (
              <div className="text-xs font-semibold text-rose-600">
                Incorrect password — please try again.
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const target = pendingProtectedFile;
                const pwd = volatilePwd;
                setVolatilePwd('');
                handleUploadProcess(target.file, target.bytes, pwd, target.vaultFileId);
              }}
              className="space-y-3"
            >
              <input
                type="password"
                autoFocus
                required
                value={volatilePwd}
                onChange={(e) => setVolatilePwd(e.target.value)}
                placeholder="Enter report password..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingProtectedFile(null);
                    setVolatilePwd('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
                >
                  Unlock &amp; Extract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Evidence & Verification Gate Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEvidenceModal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4" />
                <span>Default Resolution &amp; Evidence Verification Gate</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg">
              <div className="font-semibold">{editingItem.item.defaultCategory}</div>
              <div className="text-slate-600 dark:text-slate-400">{editingItem.item.defaultDescription}</div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Target Stage</label>
                <select
                  value={editingItem.targetStage}
                  onChange={(e) =>
                    setEditingItem((prev) =>
                      prev ? { ...prev, targetStage: e.target.value as JustificationResolutionStage } : prev
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {JUSTIFICATION_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Assigned Staff</label>
                <select
                  value={editingItem.assignedStaff}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, assignedStaff: e.target.value } : prev))
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value={actorName}>{actorName}</option>
                  {(appUsers || []).map((u) => (
                    <option key={u.id} value={u.name}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">
                  Evidence Reference (Challan CIN / Correction Token / RRR) {editingItem.targetStage === 'Resolved' && '*'}
                </label>
                <input
                  value={editingItem.evidenceRef}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, evidenceRef: e.target.value } : prev))
                  }
                  placeholder="e.g. CIN 0510002-10072026-00412 or TRACES Token 88441231"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">
                  CA Verification Note {editingItem.targetStage === 'Resolved' && '*'}
                </label>
                <textarea
                  rows={2}
                  value={editingItem.verificationNote}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, verificationNote: e.target.value } : prev))
                  }
                  placeholder="Confirm challan tag, C3/C5 correction filed & demand verified nil..."
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
              >
                Save &amp; Update Stage
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
