import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Lock,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  TracesConsolidatedCorrectionProposal,
  TracesConsolidatedFileRecord,
} from '../../types';
import { money, todayISO, uid } from '../../utils/tds';
import {
  exportConsolidatedReportExcel,
  exportConsolidatedReportPdf,
  processConsolidatedUploadFile,
} from '../../utils/tracesConsolidatedEngine';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { hasSuiteFeaturePermission } from '../../utils/accessGovernanceEngine';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { useUiFeedback } from '../UiFeedback';

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState: (updater: (prev: AppState) => AppState) => void;
}

type ConsoTabId =
  | 'summary'
  | 'deductor'
  | 'challans'
  | 'deductees'
  | 'section_summary'
  | 'transactions'
  | 'correction_history'
  | 'pan_errors'
  | 'challan_mismatch'
  | 'defaults'
  | 'correction_prep'
  | 'recon_report';

const CONSO_TABS: Array<{ id: ConsoTabId; label: string }> = [
  { id: 'summary', label: '1. Statement Summary' },
  { id: 'deductor', label: '2. Deductor Details' },
  { id: 'challans', label: '3. Challan Details' },
  { id: 'deductees', label: '4. Deductee Details' },
  { id: 'section_summary', label: '5. Section-wise Summary' },
  { id: 'transactions', label: '6. Transaction Details' },
  { id: 'correction_history', label: '7. Previous Correction History' },
  { id: 'pan_errors', label: '8. Missing / Invalid PAN' },
  { id: 'challan_mismatch', label: '9. Challan Mismatch' },
  { id: 'defaults', label: '10. Outstanding Defaults' },
  { id: 'correction_prep', label: '11. Correction Preparation' },
  { id: 'recon_report', label: '12. Reconciliation Report' },
];

export const ConsolidatedFileWorkspace: React.FC<Props> = ({
  state,
  currentUser,
  onMutateState,
}) => {
  const feedback = useUiFeedback();
  const { ui, deductors, fvuRecords, justificationReports } = state;
  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';
  const canPrepareCorrections = hasSuiteFeaturePermission(currentUser, 'tds', 'prepareCorrections');

  const records = useMemo(() => {
    const all = state.tracesConsolidatedFiles || [];
    return all.filter((r) => {
      if (ui.client && r.code !== ui.client) return false;
      if (ui.fy && r.fy !== ui.fy) return false;
      return true;
    });
  }, [state.tracesConsolidatedFiles, ui.client, ui.fy]);

  const [selectedId, setSelectedId] = useState<string>('');
  const activeConso: TracesConsolidatedFileRecord | null = useMemo(() => {
    if (records.length === 0) return null;
    return records.find((r) => r.id === selectedId) || records[0];
  }, [records, selectedId]);

  const [activeTab, setActiveTab] = useState<ConsoTabId>('summary');
  const [searchTerm, setSearchTerm] = useState('');
  const [pageSize, setPageSize] = useState<number>(50);
  const [page, setPage] = useState<number>(1);

  // Upload & Volatile ZIP decryption state (zero persistence!)
  const [uploading, setUploading] = useState(false);
  const [pendingProtectedFile, setPendingProtectedFile] = useState<{
    file: File;
    bytes: Uint8Array;
    vaultFileId?: string;
    wrongPassword?: boolean;
  } | null>(null);
  const [volatilePwd, setVolatilePwd] = useState('');

  // Custom correction proposal draft
  const [showAddProposal, setShowAddProposal] = useState(false);
  const [newTarget, setNewTarget] =
    useState<TracesConsolidatedCorrectionProposal['targetType']>('PAN');
  const [newRef, setNewRef] = useState('');
  const [newField, setNewField] = useState('');
  const [newOrig, setNewOrig] = useState('');
  const [newProp, setNewProp] = useState('');
  const [newReason, setNewReason] = useState('');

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
          remarks: `TRACES Consolidated File Archive (${file.name})`,
        });
        if (up.ok && up.meta) vaultFileId = up.meta.fileId;
      }

      const res = await processConsolidatedUploadFile({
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
          'Consolidated File Extraction Failed',
          'error',
          res.error || 'Unable to parse consolidated statement.'
        );
        return;
      }

      const saved = res.record;
      setPendingProtectedFile(null);
      setVolatilePwd('');
      setSelectedId(saved.id);
      setActiveTab('summary');
      setPage(1);

      onMutateState((prev) => {
        const withConso: AppState = {
          ...prev,
          tracesConsolidatedFiles: [saved, ...(prev.tracesConsolidatedFiles || [])],
          auditLogs: [
            {
              id: uid(),
              timestamp: new Date().toISOString(),
              module: 'TDS Control' as const,
              summary: `Imported TRACES Consolidated File ${saved.fileName} (${saved.formCode} ${saved.fy} ${saved.quarter}, ${saved.summary.deducteeCount} deductees) by ${actorName}`,
              code: saved.code,
            },
            ...(prev.auditLogs || []),
          ].slice(0, 200),
        };
        return registerRecognizedUploadIntoState(withConso, {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          serverFileId: vaultFileId,
          originSuiteId: 'tds',
          sourceUploader: 'TRACES Consolidated File',
          clientCodeHint: saved.code && saved.code !== 'GENERAL' ? saved.code : undefined,
          fyHint: saved.fy || ui.fy,
          actorName,
          actorUserId: currentUser?.id,
          hints: {
            tan: saved.tan || undefined,
            entityName: saved.deductorName || undefined,
          },
          remarks: `TRACES Conso ${saved.formCode} ${saved.quarter} (${saved.summary.deducteeCount} deductees)`,
        }).nextState;
      });

      feedback.notify(
        'Consolidated File Extracted',
        'success',
        `${saved.summary.challanCount} challan(s) and ${saved.summary.deducteeCount} deductee row(s) extracted cleanly.`
      );
    } catch (err: any) {
      feedback.notify(
        'Extraction Error',
        'error',
        err?.message || 'Unexpected error processing Consolidated File.'
      );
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

  const handleDeleteConso = (rec: TracesConsolidatedFileRecord) => {
    onMutateState((prev) => ({
      ...prev,
      tracesConsolidatedFiles: (prev.tracesConsolidatedFiles || []).filter(
        (x) => x.id !== rec.id
      ),
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'TDS Control' as const,
          summary: `Removed Consolidated File ${rec.fileName} (${rec.formCode} ${rec.fy} ${rec.quarter}) by ${actorName}`,
          code: rec.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
    if (selectedId === rec.id) setSelectedId('');
    feedback.notify('Record Removed', 'info', `Deleted ${rec.fileName} from Conso Register.`);
  };

  const handleUpdateProposal = (
    proposalId: string,
    patch: Partial<TracesConsolidatedCorrectionProposal>
  ) => {
    if (!activeConso) return;
    if (!canPrepareCorrections) {
      feedback.notify(
        'Permission Required',
        'error',
        'You do not have "Prepare Corrections" permission for TDS Suite.'
      );
      return;
    }
    onMutateState((prev) => ({
      ...prev,
      tracesConsolidatedFiles: (prev.tracesConsolidatedFiles || []).map((rec) =>
        rec.id !== activeConso.id
          ? rec
          : {
              ...rec,
              correctionProposals: rec.correctionProposals.map((p) =>
                p.id === proposalId
                  ? {
                      ...p,
                      ...patch,
                      preparedBy: actorName,
                      preparedAt: new Date().toISOString(),
                    }
                  : p
              ),
            }
      ),
    }));
  };

  const handleCreateCustomProposal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConso || !canPrepareCorrections) return;
    const item: TracesConsolidatedCorrectionProposal = {
      id: `cp-${uid()}`,
      targetType: newTarget,
      recordRef: newRef.trim() || 'Manual Row Ref',
      fieldLabel: newField.trim() || newTarget,
      originalValue: newOrig.trim() || '—',
      proposedValue: newProp.trim(),
      reason: newReason.trim() || 'CA correction working note',
      status: newProp.trim() ? 'Prepared for Correction' : 'Suggested',
      preparedBy: actorName,
      preparedAt: new Date().toISOString(),
    };
    onMutateState((prev) => ({
      ...prev,
      tracesConsolidatedFiles: (prev.tracesConsolidatedFiles || []).map((rec) =>
        rec.id !== activeConso.id
          ? rec
          : {
              ...rec,
              correctionProposals: [item, ...rec.correctionProposals],
            }
      ),
    }));
    setShowAddProposal(false);
    setNewRef('');
    setNewField('');
    setNewOrig('');
    setNewProp('');
    setNewReason('');
    feedback.notify('Proposal Added', 'success', 'Added non-mutating correction proposal.');
  };

  // Filtered rows & computed views for activeConso
  const filteredDeductees = useMemo(() => {
    if (!activeConso) return [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeConso.deductees;
    return activeConso.deductees.filter(
      (d) =>
        d.pan.toLowerCase().includes(q) ||
        d.deducteeName.toLowerCase().includes(q) ||
        d.sectionCode.toLowerCase().includes(q) ||
        String(d.srNo).includes(q)
    );
  }, [activeConso, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredDeductees.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDeductees = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredDeductees.slice(start, start + pageSize);
  }, [filteredDeductees, safePage, pageSize]);

  const sectionSummaryRows = useMemo(() => {
    if (!activeConso) return [];
    const map = new Map<
      string,
      {
        sectionCode: string;
        count: number;
        amountPaid: number;
        tdsDeducted: number;
        tdsDeposited: number;
        invalidPanCount: number;
      }
    >();
    for (const d of activeConso.deductees) {
      const sec = d.sectionCode || 'UNSPECIFIED';
      const cur = map.get(sec) || {
        sectionCode: sec,
        count: 0,
        amountPaid: 0,
        tdsDeducted: 0,
        tdsDeposited: 0,
        invalidPanCount: 0,
      };
      cur.count += 1;
      cur.amountPaid += d.amountPaid;
      cur.tdsDeducted += d.tdsDeducted;
      cur.tdsDeposited += d.tdsDeposited;
      if (d.panStatus !== 'Valid') cur.invalidPanCount += 1;
      map.set(sec, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.tdsDeducted - a.tdsDeducted);
  }, [activeConso]);

  const transactionRows = useMemo(() => {
    if (!activeConso) return [];
    const challanMap = new Map(activeConso.challans.map((c) => [c.srNo, c]));
    return pagedDeductees.map((d) => {
      const ch = challanMap.get(d.challanSrNo);
      return {
        ...d,
        cin: ch?.cin || `Challan #${d.challanSrNo}`,
        challanDate: ch?.challanDate || '—',
        oltasStatus: ch?.oltasMatchStatus || 'Unmatched',
      };
    });
  }, [activeConso, pagedDeductees]);

  const panIssueRows = useMemo(() => {
    if (!activeConso) return [];
    return activeConso.deductees.filter((d) => d.panStatus !== 'Valid');
  }, [activeConso]);

  const challanMismatchRows = useMemo(() => {
    if (!activeConso) return [];
    return activeConso.challans.filter((c) => c.oltasMatchStatus !== 'Matched');
  }, [activeConso]);

  const reconComparison = useMemo(() => {
    if (!activeConso) return null;
    const matchedFvu = (fvuRecords || []).find(
      (f) =>
        f.tan?.toUpperCase() === activeConso.tan.toUpperCase() &&
        f.fy === activeConso.fy &&
        f.quarter === activeConso.quarter
    );
    const matchedJust = (justificationReports || []).filter(
      (j) =>
        j.tan?.toUpperCase() === activeConso.tan.toUpperCase() &&
        j.fy === activeConso.fy &&
        j.quarter === activeConso.quarter
    );
    const justOutstanding = matchedJust.reduce((s, j) => s + j.totalOutstandingAmount, 0);
    return {
      matchedFvu,
      matchedJust,
      justOutstanding,
      fvuTdsDiff: matchedFvu
        ? activeConso.summary.totalTdsDeducted - matchedFvu.totalTds
        : null,
      fvuChallanDiff: matchedFvu
        ? activeConso.summary.totalChallanAmount - (matchedFvu.totalChallanAmount ?? 0)
        : null,
    };
  }, [activeConso, fvuRecords, justificationReports]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Archive className="w-5 h-5" />
            <span>TRACES CONSOLIDATED FILE – EXTRACTION &amp; CORRECTION MANAGEMENT</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Upload encrypted TRACES ZIP archives, .txt, .conso or .fvu files. Original archives stay immutable in Vault; passwords are decrypted strictly in volatile memory and never saved.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white text-xs font-semibold cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Decrypting & Parsing...' : 'Upload Conso ZIP / TXT'}</span>
            <input
              type="file"
              multiple
              accept=".zip,.txt,.conso,.fvu,.rpu"
              className="hidden"
              onChange={(e) => {
                handleFileSelect(e.target.files);
                e.target.value = '';
              }}
            />
          </label>

          {activeConso && (
            <>
              <button
                type="button"
                onClick={() => exportConsolidatedReportExcel(activeConso, actorName)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportConsolidatedReportPdf(activeConso, actorName)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-rose-600" />
                <span>Export PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Consolidated File Selector Strip */}
      {records.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Loaded Conso Files ({records.length}):
            </span>
            <select
              value={activeConso?.id || ''}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 max-w-md"
            >
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.formCode} · {r.fy} {r.quarter} · {r.tan} · {r.fileName} ({r.summary.deducteeCount} rows)
                </option>
              ))}
            </select>
          </div>

          {activeConso && (
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono">SHA-256: {activeConso.originalSha256.slice(0, 14)}…</span>
              {activeConso.sourceArchiveEncrypted && (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                  <Lock className="w-3 h-3" />
                  Encrypted ZIP Verified
                </span>
              )}
              <button
                type="button"
                onClick={() => handleDeleteConso(activeConso)}
                className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
                title="Remove imported Consolidated record"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Honest Spec Notice if TY 2026-27 */}
      {activeConso?.officialSpecNotice && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <div className="font-semibold">Departmental Binary Specification Notice</div>
            <p className="mt-0.5">{activeConso.officialSpecNotice}</p>
          </div>
        </div>
      )}

      {!activeConso ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Archive className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No TRACES Consolidated File Loaded for This Client / Period
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto mt-1">
            Upload a TRACES Consolidated File (.zip protected with TAN+Request No password, .conso, .txt, or .fvu) to inspect all 12 extraction tabs, validate 1,000–10,000+ deductee lines, and prepare non-mutating correction working sheets.
          </p>
        </div>
      ) : (
        <>
          {/* 12-Tab Strip */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-1.5 overflow-x-auto">
            <div className="flex items-center gap-1 min-w-max">
              {CONSO_TABS.map((t) => {
                const active = activeTab === t.id;
                let badgeCount: number | null = null;
                if (t.id === 'pan_errors') badgeCount = activeConso.summary.missingOrInvalidPanCount;
                if (t.id === 'challan_mismatch') badgeCount = activeConso.summary.challanMismatchCount;
                if (t.id === 'correction_prep') badgeCount = activeConso.correctionProposals.length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.id);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#0f2145] text-white dark:bg-[#f5d061] dark:text-[#0f2145]'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{t.label}</span>
                    {badgeCount !== null && badgeCount > 0 && (
                      <span
                        className={`text-[10px] font-mono px-1 rounded ${
                          active
                            ? 'bg-white/20 text-current'
                            : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: Statement Summary */}
          {activeTab === 'summary' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Form &amp; Regime</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    Form {activeConso.formCode} ({activeConso.governingAct === 'ACT_2025' ? 'Act 2025' : 'Act 1961'})
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Period &amp; Type</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeConso.fy} {activeConso.quarter} · {activeConso.statementType}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Challans</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {activeConso.summary.challanCount}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Deductee Lines</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {activeConso.summary.deducteeCount.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Challan Deposited</div>
                  <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {money(activeConso.summary.totalChallanAmount)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Total TDS Deducted</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {money(activeConso.summary.totalTdsDeducted)}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100">Extraction &amp; Custody Metadata</div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Original File Name</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">{activeConso.fileName}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Format &amp; Encryption</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {activeConso.fileFormat} ({activeConso.extractionStatus})
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">SHA-256 Digest</span>
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">{activeConso.originalSha256}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Latest RRR / Token No.</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">{activeConso.latestTokenNo || 'Not Specified'}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100">Health &amp; Pre-Correction Diagnostic</div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Missing / Invalid PAN Lines</span>
                    <span className={`font-mono font-bold ${activeConso.summary.missingOrInvalidPanCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {activeConso.summary.missingOrInvalidPanCount}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Challan / OLTAS Mismatches</span>
                    <span className={`font-mono font-bold ${activeConso.summary.challanMismatchCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {activeConso.summary.challanMismatchCount}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Short Deposit Gap (Deducted vs Dep.)</span>
                    <span className={`font-mono font-bold ${activeConso.summary.outstandingDefaultAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {money(activeConso.summary.outstandingDefaultAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Correction Proposals Staged</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                      {activeConso.correctionProposals.length}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Deductor Details */}
          {activeTab === 'deductor' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                Deductor Master Snapshot from Consolidated Statement
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Deductor Name</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{activeConso.deductorName}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">TAN</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{activeConso.tan}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Client Master Code</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{activeConso.code}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Governing Statute &amp; Form</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeConso.governingAct === 'ACT_2025' ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'} · Form {activeConso.formCode}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Original Token No.</div>
                  <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5">{activeConso.originalTokenNo || '—'}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Imported By / Date</div>
                  <div className="text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeConso.importedBy} · {activeConso.importedAt.slice(0, 10)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Challan Details */}
          {activeTab === 'challans' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Sr</th>
                      <th className="px-3 py-2 text-left">BSR Code</th>
                      <th className="px-3 py-2 text-left">Challan Date</th>
                      <th className="px-3 py-2 text-left">Serial No</th>
                      <th className="px-3 py-2 text-left">Section</th>
                      <th className="px-3 py-2 text-right">Total Deposited</th>
                      <th className="px-3 py-2 text-right">Consumed</th>
                      <th className="px-3 py-2 text-right">Available</th>
                      <th className="px-3 py-2 text-left">OLTAS Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeConso.challans.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono">{c.srNo}</td>
                        <td className="px-3 py-2 font-mono">{c.bsrCode || '—'}</td>
                        <td className="px-3 py-2">{c.challanDate || '—'}</td>
                        <td className="px-3 py-2 font-mono">{c.challanSerialNo || '—'}</td>
                        <td className="px-3 py-2">{c.sectionCode}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">{money(c.totalAmount)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(c.consumedAmount)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{money(c.availableBalance)}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-semibold ${
                              c.oltasMatchStatus === 'Matched'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {c.oltasMatchStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: Deductee Details (Paginated for 1k-10k+ scale) */}
          {activeTab === 'deductees' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Filter by PAN, Deductee Name, Section, or Sr No..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">
                    Showing {pagedDeductees.length} of {filteredDeductees.length.toLocaleString('en-IN')} rows
                  </span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value={25}>25 / page</option>
                    <option value={50}>50 / page</option>
                    <option value={100}>100 / page</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Sr</th>
                      <th className="px-3 py-2 text-left">Challan #</th>
                      <th className="px-3 py-2 text-left">PAN</th>
                      <th className="px-3 py-2 text-left">PAN Check</th>
                      <th className="px-3 py-2 text-left">Deductee Name</th>
                      <th className="px-3 py-2 text-left">Section</th>
                      <th className="px-3 py-2 text-left">Pay Date</th>
                      <th className="px-3 py-2 text-right">Amount Paid</th>
                      <th className="px-3 py-2 text-right">TDS Deducted</th>
                      <th className="px-3 py-2 text-right">Deposited</th>
                      <th className="px-3 py-2 text-right">Rate %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedDeductees.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono">{d.srNo}</td>
                        <td className="px-3 py-2 font-mono">{d.challanSrNo}</td>
                        <td className="px-3 py-2 font-mono font-semibold">{d.pan}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-semibold ${
                              d.panStatus === 'Valid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {d.panStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{d.deducteeName}</td>
                        <td className="px-3 py-2">{d.sectionCode}</td>
                        <td className="px-3 py-2">{d.paymentDate || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(d.amountPaid)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">{money(d.tdsDeducted)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(d.tdsDeposited)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{d.rate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-mono">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: Section-wise Summary */}
          {activeTab === 'section_summary' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Section Code</th>
                      <th className="px-3 py-2 text-right">Deductee Lines</th>
                      <th className="px-3 py-2 text-right">Amount Paid / Credited</th>
                      <th className="px-3 py-2 text-right">TDS Deducted</th>
                      <th className="px-3 py-2 text-right">TDS Deposited</th>
                      <th className="px-3 py-2 text-right">Invalid / Missing PANs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sectionSummaryRows.map((s) => (
                      <tr key={s.sectionCode}>
                        <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-slate-100">{s.sectionCode}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{s.count.toLocaleString('en-IN')}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(s.amountPaid)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">{money(s.tdsDeducted)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(s.tdsDeposited)}</td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${s.invalidPanCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {s.invalidPanCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: Transaction Details (Combined Deductee + Challan CIN Ledger) */}
          {activeTab === 'transactions' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Linked Deductee × Challan Transaction Ledger (Page {safePage} / {totalPages})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Line #</th>
                      <th className="px-3 py-2 text-left">Deductee PAN &amp; Name</th>
                      <th className="px-3 py-2 text-left">Section &amp; Pay Date</th>
                      <th className="px-3 py-2 text-left">Mapped Challan (BSR-Date-Serial)</th>
                      <th className="px-3 py-2 text-left">OLTAS</th>
                      <th className="px-3 py-2 text-right">Amount Paid</th>
                      <th className="px-3 py-2 text-right">TDS Deposited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {transactionRows.map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2 font-mono">{t.srNo}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{t.deducteeName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{t.pan}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span>{t.sectionCode}</span> · <span className="text-slate-500">{t.paymentDate || '—'}</span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">{t.cin}</td>
                        <td className="px-3 py-2">
                          <span className={t.oltasStatus === 'Matched' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-600 font-semibold'}>
                            {t.oltasStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(t.amountPaid)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">{money(t.tdsDeposited)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: Previous Correction History */}
          {activeTab === 'correction_history' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                Previous Correction Tokens &amp; TRACES History
              </h3>
              {activeConso.previousCorrections.length === 0 ? (
                <div className="text-xs text-slate-500 py-6 text-center">
                  No prior correction history segments (C1–C9 / CR) detected in this statement header.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Correction Type</th>
                      <th className="px-3 py-2 text-left">Token No.</th>
                      <th className="px-3 py-2 text-left">Filed Date</th>
                      <th className="px-3 py-2 text-left">Status</th>
                      <th className="px-3 py-2 text-left">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeConso.previousCorrections.map((h) => (
                      <tr key={h.id}>
                        <td className="px-3 py-2 font-semibold">{h.correctionType}</td>
                        <td className="px-3 py-2 font-mono">{h.tokenNo}</td>
                        <td className="px-3 py-2">{h.filedDate || '—'}</td>
                        <td className="px-3 py-2">{h.status}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{h.remarks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* TAB 8: Missing / Invalid PAN */}
          {activeTab === 'pan_errors' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-rose-700 dark:text-rose-400">
                Missing / Invalid PAN Lines ({panIssueRows.length}) — Section 206AA / Act 2025 Higher Rate Exposure
              </div>
              {panIssueRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                  All {activeConso.deductees.length} deductee rows have structurally valid 10-character PANs.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left">Sr</th>
                        <th className="px-3 py-2 text-left">Reported PAN</th>
                        <th className="px-3 py-2 text-left">Issue</th>
                        <th className="px-3 py-2 text-left">Deductee Name</th>
                        <th className="px-3 py-2 text-left">Section</th>
                        <th className="px-3 py-2 text-right">Amount Paid</th>
                        <th className="px-3 py-2 text-right">TDS Deducted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {panIssueRows.slice(0, 500).map((d) => (
                        <tr key={d.id}>
                          <td className="px-3 py-2 font-mono">{d.srNo}</td>
                          <td className="px-3 py-2 font-mono font-bold text-rose-600">{d.pan}</td>
                          <td className="px-3 py-2">{d.panStatus}</td>
                          <td className="px-3 py-2">{d.deducteeName}</td>
                          <td className="px-3 py-2">{d.sectionCode}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{money(d.amountPaid)}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{money(d.tdsDeducted)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 9: Challan Mismatch */}
          {activeTab === 'challan_mismatch' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-amber-800 dark:text-amber-300">
                Challan Allocation &amp; OLTAS Status Exceptions ({challanMismatchRows.length})
              </div>
              {challanMismatchRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                  All {activeConso.challans.length} challans match consumed allocations cleanly.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Challan #</th>
                      <th className="px-3 py-2 text-left">CIN (BSR-Date-Serial)</th>
                      <th className="px-3 py-2 text-right">Deposited</th>
                      <th className="px-3 py-2 text-right">Consumed</th>
                      <th className="px-3 py-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {challanMismatchRows.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2 font-mono">{c.srNo}</td>
                        <td className="px-3 py-2 font-mono">{c.cin}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(c.totalAmount)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{money(c.consumedAmount)}</td>
                        <td className="px-3 py-2 font-semibold text-rose-600">{c.oltasMatchStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* TAB 10: Outstanding Defaults */}
          {activeTab === 'defaults' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Defaults Detected Inside Consolidated Statement
              </h3>
              {activeConso.defaultsDetected.length === 0 ? (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold py-4">
                  No automatic statement-level defaults flagged in this Conso extract.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeConso.defaultsDetected.map((d) => (
                    <div
                      key={d.id}
                      className="p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-amber-900 dark:text-amber-300">{d.code}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-800 dark:text-slate-200">{d.description}</span>
                        <span className="ml-2 text-slate-500">({d.reference})</span>
                      </div>
                      {d.amount > 0 && (
                        <span className="font-mono font-bold text-rose-600">{money(d.amount)}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 11: Correction Preparation (Non-Mutating Proposal Workspace) */}
          {activeTab === 'correction_prep' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Wrench className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                    <span>Non-Mutating Correction Preparation Sheet</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Original Conso values stay untouched. Enter proposed corrected values &amp; reasons before TRACES C1–C9 / RPU export.
                    {!activeConso.officialSpecAvailable &&
                      ' (Official TY 2026-27 RPU binary utility not yet notified by department — binary generation disabled.)'}
                  </p>
                </div>
                {canPrepareCorrections && (
                  <button
                    type="button"
                    onClick={() => setShowAddProposal(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Correction Line</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">Target Type</th>
                      <th className="px-3 py-2 text-left">Record Ref</th>
                      <th className="px-3 py-2 text-left">Field</th>
                      <th className="px-3 py-2 text-left">Original Conso Value (Immutable)</th>
                      <th className="px-3 py-2 text-left">Proposed Corrected Value</th>
                      <th className="px-3 py-2 text-left">Reason / Working Note</th>
                      <th className="px-3 py-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeConso.correctionProposals.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 font-semibold">{p.targetType}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">{p.recordRef}</td>
                        <td className="px-3 py-2">{p.fieldLabel}</td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400">{p.originalValue}</td>
                        <td className="px-3 py-2">
                          <input
                            disabled={!canPrepareCorrections}
                            value={p.proposedValue}
                            onChange={(e) =>
                              handleUpdateProposal(p.id, {
                                proposedValue: e.target.value,
                                status: e.target.value.trim() ? 'Prepared for Correction' : 'Suggested',
                              })
                            }
                            placeholder="Enter proposed value..."
                            className="w-full min-w-[140px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2 max-w-xs text-[11px] text-slate-600 dark:text-slate-300">
                          {p.reason}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={!canPrepareCorrections}
                            value={p.status}
                            onChange={(e) =>
                              handleUpdateProposal(p.id, {
                                status: e.target.value as TracesConsolidatedCorrectionProposal['status'],
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                          >
                            <option value="Suggested">Suggested</option>
                            <option value="Prepared for Correction">Prepared for Correction</option>
                            <option value="Verified">Verified</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 12: Reconciliation Report */}
          {activeTab === 'recon_report' && reconComparison && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Consolidated File vs FVU Filing History &amp; Justification Defaults
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Cross-check for TAN {activeConso.tan} · {activeConso.fy} {activeConso.quarter}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportConsolidatedReportExcel(activeConso, actorName)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportConsolidatedReportPdf(activeConso, actorName)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Matched Local FVU Batch</div>
                  {reconComparison.matchedFvu ? (
                    <div className="mt-1 space-y-1">
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {reconComparison.matchedFvu.fileName}
                      </div>
                      <div>
                        TDS Variance:{' '}
                        <span className="font-mono font-bold">
                          {money(Math.abs(reconComparison.fvuTdsDiff || 0))}
                        </span>
                      </div>
                      <div>
                        Challan Variance:{' '}
                        <span className="font-mono font-bold">
                          {money(Math.abs(reconComparison.fvuChallanDiff || 0))}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-amber-700 dark:text-amber-400">
                      No matching local FVU batch found for {activeConso.tan} ({activeConso.fy} {activeConso.quarter}).
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Linked Justification Reports</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">
                    {reconComparison.matchedJust.length} report(s)
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">
                    Outstanding Default: <span className="font-mono font-semibold">{money(reconComparison.justOutstanding)}</span>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Correction Readiness</div>
                  <div className="text-lg font-bold font-mono tabular-nums mt-1">
                    {activeConso.correctionProposals.filter((p) => p.status !== 'Suggested').length} / {activeConso.correctionProposals.length}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">Proposals prepared or verified</div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Volatile Password Modal for Encrypted Conso ZIP */}
      {pendingProtectedFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0f2145] dark:text-[#f5d061]">
                <KeyRound className="w-4 h-4" />
                <span>Encrypted TRACES Consolidated ZIP</span>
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
              File <span className="font-mono font-semibold">{pendingProtectedFile.file.name}</span> is encrypted (usually <span className="font-mono">TAN_RequestNo</span>). Password is used strictly in volatile memory for extraction and never saved or logged.
            </p>
            {pendingProtectedFile.wrongPassword && (
              <div className="text-xs font-semibold text-rose-600">
                Incorrect ZIP password — please re-enter carefully.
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
                placeholder="Enter TRACES archive password..."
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
                  Decrypt &amp; Extract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Correction Proposal Modal */}
      {showAddProposal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomProposal}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-[#0f2145] dark:text-[#f5d061]">
                Add Non-Mutating Correction Proposal
              </div>
              <button
                type="button"
                onClick={() => setShowAddProposal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Target Category</label>
                <select
                  value={newTarget}
                  onChange={(e) =>
                    setNewTarget(e.target.value as TracesConsolidatedCorrectionProposal['targetType'])
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="PAN">PAN</option>
                  <option value="Deductee Name">Deductee Name</option>
                  <option value="Section">Section</option>
                  <option value="Amount">Amount</option>
                  <option value="TDS Amount">TDS Amount</option>
                  <option value="Date">Date</option>
                  <option value="Challan Allocation">Challan Allocation</option>
                  <option value="Missing Challan">Missing Challan</option>
                  <option value="Duplicate Entry">Duplicate Entry</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Record Reference</label>
                <input
                  required
                  value={newRef}
                  onChange={(e) => setNewRef(e.target.value)}
                  placeholder="e.g. DD Line #42 / Challan #3"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Field Label</label>
                <input
                  required
                  value={newField}
                  onChange={(e) => setNewField(e.target.value)}
                  placeholder="e.g. Deductee PAN / BSR Code"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Original Conso Value</label>
                <input
                  required
                  value={newOrig}
                  onChange={(e) => setNewOrig(e.target.value)}
                  placeholder="Existing value in Conso"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Proposed Corrected Value</label>
                <input
                  value={newProp}
                  onChange={(e) => setNewProp(e.target.value)}
                  placeholder="New value for C-Correction working"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">CA Justification / Reason</label>
                <input
                  required
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder="Reason supported by voucher / challan evidence"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddProposal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
              >
                Save Proposal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
