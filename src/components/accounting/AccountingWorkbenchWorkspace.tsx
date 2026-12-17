import React, { useMemo, useState } from 'react';
import {
  AccountGroup,
  AccountingWorkbenchState,
  AiAccountingSuggestion,
  AppState,
  AppUser,
  CostCentre,
  LedgerAccount,
  LedgerMappingRule,
  LedgerScrutinyFinding,
  UniversalAccountingDatasetType,
  WorkbenchAuditWorkpaper,
  YearEndAdjustmentCategory,
  YearEndAdjustmentEntry,
} from '../../types';
import { isUserAuthorizedForAiDepartment } from '../../utils/accessGovernanceEngine';
import { AiAccountingFinancePanel } from './AiAccountingFinancePanel';
import {
  buildApprovedAdjustmentVoucher,
  buildExtendedTrialBalanceViews,
  buildInitialFinalizationState,
  computeAccountingRatiosAndFundsFlow,
  computeCrossSuiteStatutoryRecon,
  exportWorkbenchDocx,
  exportWorkbenchPdf,
  exportWorkbenchXlsx,
  generateDeterministicLedgerMappingSuggestions,
  parseAccountingSpreadsheetUpload,
  run18CheckLedgerScrutiny,
  UNIVERSAL_ACCOUNTING_DATASETS,
  WORKBENCH_13_AUDIT_AREAS,
  YEAR_END_17_CATEGORIES,
} from '../../utils/accountingWorkbenchEngine';
import {
  exportVouchersToTallyXml,
  FinancialStatementsResult,
} from '../../utils/accountingEngine';
import { exportNormalizedVouchersToErpJson } from '../../utils/erpConnectorsEngine';
import { buildAuthHeaders } from '../../utils/sync';
import { fmtD, money, todayISO, uid } from '../../utils/tds';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { useUiFeedback } from '../UiFeedback';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Filter,
  Landmark,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';

interface AccountingWorkbenchWorkspaceProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  actorName: string;
  currentUser?: AppUser | null;
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
  costCentres: CostCentre[];
  financials: FinancialStatementsResult;
  onMutateAccounting: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onOpenBankingSuite?: () => void;
}

type WorkbenchTabId =
  | 'overview'
  | 'import'
  | 'mapping'
  | 'scrutiny'
  | 'brs'
  | 'extended_tb'
  | 'adjustments'
  | 'ratios_recon'
  | 'workpapers'
  | 'ai_assistant'
  | 'finalization'
  | 'ai_workforce';

const EMPTY_WORKBENCH: AccountingWorkbenchState = {
  stagedImports: [],
  mappingRules: [],
  mappingTemplates: [],
  scrutinyFindings: [],
  yearEndAdjustments: [],
  auditWorkpapers: [],
  aiSuggestions: [],
  finalizations: {},
};

export const AccountingWorkbenchWorkspace: React.FC<AccountingWorkbenchWorkspaceProps> = ({
  state,
  activeClient,
  activeFy,
  actorName,
  currentUser,
  groups,
  ledgers,
  costCentres,
  financials,
  onMutateAccounting,
}) => {
  const { notify } = useUiFeedback();
  const [wbTab, setWbTab] = useState<WorkbenchTabId>('overview');
  const canUseAccountingAi = Boolean(
    currentUser &&
      (isUserAuthorizedForAiDepartment(currentUser, 'G_ACCOUNTING') ||
        isUserAuthorizedForAiDepartment(currentUser, 'M_ERP_SYNC') ||
        isUserAuthorizedForAiDepartment(currentUser, 'I_FINANCIAL_ANALYSIS'))
  );

  // Import state
  const [importDatasetType, setImportDatasetType] = useState<UniversalAccountingDatasetType>('Trial Balance');
  const [importing, setImporting] = useState(false);

  // Extended TB view selector
  const [tbViewMode, setTbViewMode] = useState<'group' | 'detailed' | 'comparative' | 'monthly' | 'branch' | 'consolidated'>('detailed');

  // Scrutiny severity filter
  const [scrutinyFilter, setScrutinyFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');

  // Year-end adjustment form
  const [adjForm, setAdjForm] = useState<{
    category: YearEndAdjustmentCategory;
    debitLedger: string;
    creditLedger: string;
    amount: number;
    narration: string;
    statutoryImpact: string;
  }>({
    category: 'Outstanding Expenses',
    debitLedger: ledgers[0]?.name || 'Office Rent & Utilities',
    creditLedger: 'Outstanding Expenses Payable',
    amount: 0,
    narration: '',
    statutoryImpact: 'Sec 43B / Accrual Cut-off',
  });

  // AI Assistant state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysisNarrative, setAiAnalysisNarrative] = useState<{
    executiveNarrative: string;
    keyVariances: string[];
    statutoryActionItems: string[];
    modelName: string;
  } | null>(null);

  const wb: AccountingWorkbenchState = state.accountingWorkbench || EMPTY_WORKBENCH;
  const finKey = `${activeClient || 'DEFAULT'}::${activeFy}`;
  const finState = wb.finalizations[finKey] || buildInitialFinalizationState(activeClient || 'DEFAULT', activeFy);

  const clientVouchers = useMemo(
    () =>
      (state.accountingVouchers || []).filter(
        (v) => v.fy === activeFy && (!activeClient || v.code === activeClient)
      ),
    [state.accountingVouchers, activeFy, activeClient]
  );

  const clientScrutiny = useMemo(
    () => wb.scrutinyFindings.filter((f) => f.fy === activeFy && (!activeClient || f.clientCode === activeClient)),
    [wb.scrutinyFindings, activeFy, activeClient]
  );

  const clientAdjustments = useMemo(
    () => wb.yearEndAdjustments.filter((a) => a.fy === activeFy && (!activeClient || a.clientCode === activeClient)),
    [wb.yearEndAdjustments, activeFy, activeClient]
  );

  const clientWorkpapers = useMemo(
    () => wb.auditWorkpapers.filter((w) => w.fy === activeFy && (!activeClient || w.clientCode === activeClient)),
    [wb.auditWorkpapers, activeFy, activeClient]
  );

  const extendedTb = useMemo(
    () => buildExtendedTrialBalanceViews(financials, clientVouchers, costCentres),
    [financials, clientVouchers, costCentres]
  );

  const ratiosAndFunds = useMemo(
    () => computeAccountingRatiosAndFundsFlow(financials),
    [financials]
  );

  const statutoryRecon = useMemo(
    () => computeCrossSuiteStatutoryRecon(state, financials, activeClient, activeFy),
    [state, financials, activeClient, activeFy]
  );

  const bankAccounts = useMemo(
    () => (state.bankAccounts || []).filter((b) => !activeClient || b.code === activeClient),
    [state.bankAccounts, activeClient]
  );
  const bankLines = useMemo(
    () => (state.bankStatementLines || []).filter((l) => l.fy === activeFy && (!activeClient || l.code === activeClient)),
    [state.bankStatementLines, activeFy, activeClient]
  );

  const updateWorkbench = (
    updater: (cur: AccountingWorkbenchState) => AccountingWorkbenchState,
    auditSummary?: string
  ) => {
    onMutateAccounting((prev) => {
      const cur = prev.accountingWorkbench || EMPTY_WORKBENCH;
      return {
        ...prev,
        accountingWorkbench: updater(cur),
      };
    }, auditSummary);
  };

  /* --- HANDLERS --- */
  const handleUploadSpreadsheet = async (file: File) => {
    if (finState.locked) {
      notify('Books for this FY are locked. Unlock Finalization before importing new data.', 'warning');
      return;
    }
    setImporting(true);
    try {
      const hashes = wb.stagedImports.map((s) => s.fileHashSha256);
      const { staged, isDuplicateFile } = await parseAccountingSpreadsheetUpload({
        file,
        clientCode: activeClient || 'DEFAULT',
        fy: activeFy,
        datasetType: importDatasetType,
        actor: actorName,
        existingBatchHashes: hashes,
      });
      if (isDuplicateFile) {
        notify(`Duplicate upload prevented: SHA-256 hash matches an already staged "${file.name}" batch.`, 'warning');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      let serverFileId: string | undefined;
      try {
        const vault = await uploadFileToServerVault({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          suite: 'Accounting',
          clientCode: activeClient || 'GENERAL',
          fy: activeFy,
          remarks: `Accounting Workbench (${staged.datasetType})`,
        });
        if (vault.ok) serverFileId = vault.meta?.fileId;
      } catch {
        // non-blocking offline fallback
      }
      onMutateAccounting((prev) => {
        const cur = prev.accountingWorkbench || EMPTY_WORKBENCH;
        const withStaged: AppState = {
          ...prev,
          accountingWorkbench: {
            ...cur,
            stagedImports: [staged, ...cur.stagedImports].slice(0, 100),
          },
        };
        return registerRecognizedUploadIntoState(withStaged, {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          bytes,
          sha256Hash: staged.fileHashSha256,
          serverFileId,
          originSuiteId: 'accounting',
          sourceUploader: 'Accounting Ledger Workbench',
          clientCodeHint: activeClient && activeClient !== 'DEFAULT' ? activeClient : undefined,
          fyHint: activeFy,
          actorName,
          actorUserId: currentUser?.id,
          remarks: `Staged ${staged.datasetType} (${staged.validRows} valid rows)`,
        }).nextState;
      }, `Staged ${staged.datasetType} (${staged.validRows} valid rows, ${staged.duplicateRowsSkipped} duplicates skipped)`);
      notify(`Staged ${staged.validRows} rows from ${file.name} (${staged.duplicateRowsSkipped} duplicate rows skipped).`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Spreadsheet upload parsing failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleGenerateMappingSuggestions = () => {
    const newRules = generateDeterministicLedgerMappingSuggestions({
      ledgers,
      groups,
      existingRules: wb.mappingRules,
    });
    if (newRules.length === 0) {
      notify('All active ledgers already have mapping rules.', 'info');
      return;
    }
    updateWorkbench(
      (cur) => ({ ...cur, mappingRules: [...newRules, ...cur.mappingRules] }),
      `Generated ${newRules.length} deterministic Schedule III & statutory ledger mapping suggestions (Pending Approval)`
    );
    notify(`Generated ${newRules.length} mapping suggestions awaiting human CA approval.`, 'success');
  };

  const handleApproveMappingRule = (ruleId: string, decision: 'Approved' | 'Rejected') => {
    updateWorkbench(
      (cur) => ({
        ...cur,
        mappingRules: cur.mappingRules.map((r) =>
          r.id === ruleId
            ? { ...r, approvalStatus: decision, approvedBy: actorName, approvedAt: new Date().toISOString() }
            : r
        ),
      }),
      `${decision} ledger mapping rule ${ruleId}`
    );
  };

  const handleSaveMappingTemplate = () => {
    const approved = wb.mappingRules.filter((r) => r.approvalStatus === 'Approved');
    if (approved.length === 0) {
      notify('Approve at least one mapping rule before saving a reusable template.', 'warning');
      return;
    }
    updateWorkbench(
      (cur) => ({
        ...cur,
        mappingTemplates: [
          {
            id: `tmpl-${Date.now().toString(36)}`,
            name: `${activeClient || 'Practice'} Schedule III Template (${approved.length} rules)`,
            sourceSoftware: 'Universal Workbench',
            createdAt: new Date().toISOString(),
            rules: approved,
          },
          ...cur.mappingTemplates,
        ],
      }),
      `Saved reusable mapping template (${approved.length} approved rules)`
    );
    notify(`Saved reusable mapping template with ${approved.length} approved rules.`, 'success');
  };

  const handleRunScrutiny = () => {
    const findings = run18CheckLedgerScrutiny({
      ledgers,
      groups,
      vouchers: clientVouchers,
      msmeEntries: (state.msmeEntries || []).filter((m) => !activeClient || m.code === activeClient),
      financials,
      clientCode: activeClient || 'DEFAULT',
      fy: activeFy,
    });
    updateWorkbench(
      (cur) => ({
        ...cur,
        scrutinyFindings: [
          ...findings,
          ...cur.scrutinyFindings.filter((f) => !(f.fy === activeFy && (!activeClient || f.clientCode === activeClient))),
        ],
      }),
      `Executed 18-Check Ledger Scrutiny Engine (${findings.length} findings flagged)`
    );
    notify(`18-Check Scrutiny completed: ${findings.length} alert(s) generated.`, findings.length > 0 ? 'warning' : 'success');
  };

  const handleUpdateScrutinyStatus = (
    id: string,
    status: LedgerScrutinyFinding['reviewerStatus'],
    remarks?: string
  ) => {
    updateWorkbench(
      (cur) => ({
        ...cur,
        scrutinyFindings: cur.scrutinyFindings.map((f) =>
          f.id === id
            ? {
                ...f,
                reviewerStatus: status,
                reviewerRemarks: remarks ?? f.reviewerRemarks,
                reviewedBy: actorName,
                reviewedAt: new Date().toISOString(),
              }
            : f
        ),
      }),
      `Updated scrutiny finding ${id} -> ${status}`
    );
  };

  const handleCreateAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (finState.locked) {
      notify('Books are locked. Unlock finalization to create year-end adjustments.', 'warning');
      return;
    }
    if (adjForm.amount <= 0) {
      notify('Adjustment amount must be greater than zero.', 'warning');
      return;
    }
    const entry: YearEndAdjustmentEntry = {
      id: `adj-${Date.now().toString(36)}`,
      clientCode: activeClient || 'DEFAULT',
      fy: activeFy,
      category: adjForm.category,
      entryDate: todayISO(),
      debitLedger: adjForm.debitLedger,
      creditLedger: adjForm.creditLedger,
      amount: Number(adjForm.amount),
      narration: adjForm.narration || `${adjForm.category} year-end closing adjustment`,
      statutoryImpact: adjForm.statutoryImpact,
      preparedBy: actorName,
      preparedAt: new Date().toISOString(),
      approvalStatus: 'Pending Checker',
    };
    updateWorkbench(
      (cur) => ({ ...cur, yearEndAdjustments: [entry, ...cur.yearEndAdjustments] }),
      `Staged ${entry.category} adjustment (₹${entry.amount}) awaiting Checker approval`
    );
    setAdjForm({ ...adjForm, amount: 0, narration: '' });
    notify('Year-end adjustment staged for Maker-Checker approval.', 'success');
  };

  const handleApproveAndPostAdjustment = (adj: YearEndAdjustmentEntry) => {
    const approvedAdj: YearEndAdjustmentEntry = {
      ...adj,
      approvalStatus: 'Approved & Posted',
      checkedBy: actorName,
      checkedAt: new Date().toISOString(),
    };
    const postedVoucher = buildApprovedAdjustmentVoucher(approvedAdj, ledgers);
    onMutateAccounting((prev) => {
      const cur = prev.accountingWorkbench || EMPTY_WORKBENCH;
      return {
        ...prev,
        accountingVouchers: [postedVoucher, ...(prev.accountingVouchers || [])],
        accountingWorkbench: {
          ...cur,
          yearEndAdjustments: cur.yearEndAdjustments.map((a) => (a.id === adj.id ? approvedAdj : a)),
        },
      };
    }, `Checker approved & posted ${adj.category} voucher ${postedVoucher.voucherNo}`);
    notify(`Approved & posted balanced journal ${postedVoucher.voucherNo} to Books.`, 'success');
  };

  const handleSeed13AuditWorkpapers = () => {
    const existingAreas = new Set(clientWorkpapers.map((w) => w.area));
    const missing: WorkbenchAuditWorkpaper[] = WORKBENCH_13_AUDIT_AREAS.filter((a) => !existingAreas.has(a)).map(
      (area) => ({
        id: `wp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        clientCode: activeClient || 'DEFAULT',
        fy: activeFy,
        area,
        proceduresSummary: `ICAI SA verification procedures for ${area} (FY ${activeFy})`,
        sampleTestedCount: 15,
        exceptionsFound: 0,
        workingNote: '',
        preparedBy: actorName,
        signOffStatus: 'In Progress',
        updatedAt: new Date().toISOString(),
      })
    );
    if (missing.length === 0) {
      notify('All 13 audit working paper areas are already initialized.', 'info');
      return;
    }
    updateWorkbench(
      (cur) => ({ ...cur, auditWorkpapers: [...cur.auditWorkpapers, ...missing] }),
      `Initialized ${missing.length} audit working paper areas`
    );
    notify(`Initialized ${missing.length} audit working paper area(s).`, 'success');
  };

  const handleSignOffWorkpaper = (wpId: string, nextStatus: WorkbenchAuditWorkpaper['signOffStatus']) => {
    updateWorkbench(
      (cur) => ({
        ...cur,
        auditWorkpapers: cur.auditWorkpapers.map((w) =>
          w.id === wpId
            ? {
                ...w,
                signOffStatus: nextStatus,
                reviewedBy: nextStatus === 'Partner Signed Off' ? actorName : w.reviewedBy,
                updatedAt: new Date().toISOString(),
              }
            : w
        ),
      }),
      `Workpaper ${wpId} marked ${nextStatus}`
    );
  };

  const handleAskAiSuggestions = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const clientName = state.clients?.find((c) => c.code === activeClient)?.name || activeClient || 'Client';
      const [sugRes, anaRes] = await Promise.all([
        fetch('/api/ai/accounting-suggestions', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            clientCode: activeClient,
            clientName,
            fy: activeFy,
            ledgersJson: JSON.stringify(ledgers.slice(0, 40)),
            scrutinyJson: JSON.stringify(clientScrutiny.slice(0, 30)),
            focusPrompt: aiPrompt || undefined,
          }),
        }),
        fetch('/api/ai/accounting-analysis', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            clientCode: activeClient,
            clientName,
            fy: activeFy,
            financialSummaryJson: JSON.stringify({
              totalIncome: financials.totalIncome,
              totalExpense: financials.totalExpense,
              netProfitLoss: financials.netProfitLoss,
              ratios: ratiosAndFunds,
              statutoryRecon,
            }),
            question: aiPrompt || 'Analyze ratios, P&L variances, and GST/IT/TDS reconciliation risks.',
          }),
        }),
      ]);

      const sugJson = await sugRes.json();
      const anaJson = await anaRes.json();
      if (!sugRes.ok || !sugJson.success) {
        setAiError(sugJson.error || `AI Suggestions failed (HTTP ${sugRes.status})`);
        return;
      }

      const stamped: AiAccountingSuggestion[] = (sugJson.suggestions || []).map((s: any) => ({
        id: `aisug-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        kind: s.kind,
        title: s.title,
        suggestionText: s.suggestionText,
        confidence: s.confidence,
        isAiSuggestion: true,
        requiresHumanApproval: true,
        humanDecision: 'Pending Review',
      }));

      updateWorkbench(
        (cur) => ({ ...cur, aiSuggestions: [...stamped, ...cur.aiSuggestions].slice(0, 60) }),
        `Generated ${stamped.length} Gemini AI accounting suggestions (Pending Human Review)`
      );
      if (anaRes.ok && anaJson.success) {
        setAiAnalysisNarrative(anaJson);
      }
      notify(`Received ${stamped.length} AI suggestion(s) flagged for CA review.`, 'success');
    } catch (err: any) {
      setAiError(err?.message || 'AI service unreachable.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleToggleFinalizationStage = (stageNumber: number) => {
    updateWorkbench((cur) => {
      const existing = cur.finalizations[finKey] || buildInitialFinalizationState(activeClient || 'DEFAULT', activeFy);
      const nextStages = existing.stages.map((st) =>
        st.stageNumber === stageNumber
          ? {
              ...st,
              completed: !st.completed,
              completedBy: !st.completed ? actorName : undefined,
              completedAt: !st.completed ? new Date().toISOString() : undefined,
            }
          : st
      );
      const allDone = nextStages.every((s) => s.completed);
      return {
        ...cur,
        finalizations: {
          ...cur.finalizations,
          [finKey]: {
            ...existing,
            stages: nextStages,
            locked: stageNumber === 9 ? !existing.locked && allDone : existing.locked,
            lockedBy: stageNumber === 9 && allDone ? actorName : existing.lockedBy,
            lockedAt: stageNumber === 9 && allDone ? new Date().toISOString() : existing.lockedAt,
          },
        },
      };
    }, `Updated Finalization Stage #${stageNumber} (${finKey})`);
  };

  const clientDisplayName = state.clients?.find((c) => c.code === activeClient)?.name || activeClient || 'Client Entity';

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap gap-1.5 text-xs">
        {(
          [
            ['overview', '1. Workbench Hub'],
            ['import', '2. Universal Import (18)'],
            ['mapping', '3. Ledger Mapping'],
            ['scrutiny', '4. 18-Check Scrutiny'],
            ['brs', '5. Bank Recon Link'],
            ['extended_tb', '6. Extended TB (6 Views)'],
            ['adjustments', '7. Year-End Adj (17)'],
            ['ratios_recon', '8. Ratios & GST/IT/TDS'],
            ['workpapers', '9. Audit Workpapers (13)'],
            ['ai_assistant', '10. AI Accounting Assistant'],
            ['finalization', '11. 9-Stage Finalization'],
            ...(canUseAccountingAi
              ? ([['ai_workforce', '12. AI Dept G/M/I Workforce']] as Array<[WorkbenchTabId, string]>)
              : []),
          ] as Array<[WorkbenchTabId, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setWbTab(id)}
            className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
              wbTab === id
                ? 'bg-[#881337] text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW */}
      {wbTab === 'overview' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                Accounting Data Preparation &amp; Finalization Workbench — {clientDisplayName} (FY {activeFy})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                End-to-end audit-grade preparation pipeline from external ERP/Excel ingestion through 9-stage Schedule III lock.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`px-3 py-1.5 rounded-lg font-bold border ${financials.trialBalanced ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                {financials.trialBalanced ? 'Dr = Cr Balanced' : 'TB Imbalanced'}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold">
                {finState.stages.filter((s) => s.completed).length}/9 Stages Complete
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-slate-500">Staged Imports</div>
              <div className="text-xl font-black font-mono tabular-nums mt-1">{wb.stagedImports.length}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-slate-500">Open Scrutiny Alerts</div>
              <div className="text-xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                {clientScrutiny.filter((f) => f.reviewerStatus === 'Open').length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-slate-500">Approved Year-End Adj</div>
              <div className="text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {clientAdjustments.filter((a) => a.approvalStatus === 'Approved & Posted').length}/{clientAdjustments.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-slate-500">Workpapers Signed</div>
              <div className="text-xl font-black font-mono tabular-nums text-[#881337] dark:text-[#fda4af] mt-1">
                {clientWorkpapers.filter((w) => w.signOffStatus === 'Partner Signed Off').length}/13
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. UNIVERSAL IMPORT CENTRE (18 TYPES) */}
      {wbTab === 'import' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const f = e.dataTransfer?.files?.[0];
            if (f) void handleUploadSpreadsheet(f);
          }}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold">Universal Accounting Data Import Centre (18 Registers)</h3>
              <p className="text-slate-500">Drop or upload XLSX, CSV, Tally XML, or Zoho JSON — auto-maps columns, computes SHA-256 hash, skips duplicate rows, and stages preview before commit.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={importDatasetType}
                onChange={(e) => setImportDatasetType(e.target.value as UniversalAccountingDatasetType)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
              >
                {UNIVERSAL_ACCOUNTING_DATASETS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <label className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> {importing ? 'Parsing...' : 'Upload XLSX / CSV / XML / JSON'}
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,.xml,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadSpreadsheet(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            {wb.stagedImports.length === 0 ? (
              <p className="text-slate-500">No staged spreadsheets yet. Select any of the 18 accounting dataset types above and upload an Excel/CSV sheet.</p>
            ) : (
              wb.stagedImports.slice(0, 10).map((imp) => (
                <div key={imp.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold">
                      [{imp.datasetType}] {imp.fileName}
                    </div>
                    <div className="font-mono text-[11px]">
                      Valid: {imp.validRows} · Dup Skipped: {imp.duplicateRowsSkipped} · Errors: {imp.errorRowsCount}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Column Map: {Object.entries(imp.columnMapping).map(([k, v]) => `${k}→${v}`).join(' · ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. LEDGER MAPPING STUDIO */}
      {wbTab === 'mapping' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Ledger Mapping Studio (Schedule III + GST / TDS / Income Tax)</h3>
              <p className="text-slate-500">Deterministic rule engine suggests mappings requiring explicit human approval before template reuse.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleGenerateMappingSuggestions} className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                Auto-Suggest Rules ({ledgers.length} Ledgers)
              </button>
              <button type="button" onClick={handleSaveMappingTemplate} className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer">
                Save Reusable Template ({wb.mappingTemplates.length})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                  <th className="py-2 pr-3">Source Ledger</th>
                  <th className="py-2 pr-3">Schedule III Head</th>
                  <th className="py-2 pr-3">GST / TDS / IT Tag</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {wb.mappingRules.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 pr-3 font-semibold">{r.sourceLedgerName}</td>
                    <td className="py-2 pr-3">{r.scheduleIIIHead}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">
                      GST: {r.gstTag || 'N/A'} · TDS: {r.tdsSectionTag || '—'} · IT: {r.itAllowabilityTag || 'Allowable'}
                    </td>
                    <td className="py-2 pr-3 font-bold">{r.approvalStatus}</td>
                    <td className="py-2 text-right space-x-2">
                      {r.approvalStatus !== 'Approved' && (
                        <button type="button" onClick={() => handleApproveMappingRule(r.id, 'Approved')} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                          Approve
                        </button>
                      )}
                      {r.approvalStatus !== 'Rejected' && (
                        <button type="button" onClick={() => handleApproveMappingRule(r.id, 'Rejected')} className="text-rose-700 font-bold hover:underline cursor-pointer">
                          Reject
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. 18-CHECK LEDGER SCRUTINY */}
      {wbTab === 'scrutiny' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Automated 18-Check Ledger Scrutiny Engine</h3>
              <p className="text-slate-500">Flags negative cash/bank, abnormal Dr/Cr, suspense, Sec 40A(3) cash &gt; ₹10k, TDS/GST gaps, duplicates &amp; spikes.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scrutinyFilter}
                onChange={(e) => setScrutinyFilter(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Severities</option>
                <option value="High">High Risk Only</option>
                <option value="Medium">Medium Risk</option>
                <option value="Low">Low Risk</option>
              </select>
              <button type="button" onClick={handleRunScrutiny} className="px-4 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" /> Run 18-Check Scrutiny
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {clientScrutiny
              .filter((f) => scrutinyFilter === 'All' || f.severity === scrutinyFilter)
              .map((f) => (
                <div key={f.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold">
                      [{f.severity}] {f.checkTitle} · <span className="text-[#0f2145] dark:text-[#f5d061]">{f.ledgerName}</span>
                    </div>
                    <div className="font-mono font-bold">{money(f.amount)}</div>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{f.description}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    <span className="text-slate-500">Statutory Ref: {f.statutoryRef}</span>
                    <div className="flex flex-wrap gap-2">
                      <span className="font-bold">Status: {f.reviewerStatus}</span>
                      <button type="button" onClick={() => handleUpdateScrutinyStatus(f.id, 'Cleared')} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                        Clear
                      </button>
                      <button type="button" onClick={() => handleUpdateScrutinyStatus(f.id, 'Accepted Exception')} className="text-amber-700 font-bold hover:underline cursor-pointer">
                        Accept Exception
                      </button>
                      <button type="button" onClick={() => handleUpdateScrutinyStatus(f.id, 'Adjustment Proposed')} className="text-[#881337] font-bold hover:underline cursor-pointer">
                        Propose Adjustment
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            {clientScrutiny.length === 0 && (
              <p className="text-slate-500">Click &quot;Run 18-Check Scrutiny&quot; to inspect all ledgers and vouchers for FY {activeFy}.</p>
            )}
          </div>
        </div>
      )}

      {/* 5. BANK RECONCILIATION LINK */}
      {wbTab === 'brs' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" /> Bank Reconciliation Workbench Summary
              </h3>
              <p className="text-slate-500">Live synchronization with Banking &amp; BRS Suite for FY {activeFy}.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Linked Bank Accounts</div>
              <div className="text-lg font-black font-mono mt-1">{bankAccounts.length}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Matched Statement Lines</div>
              <div className="text-lg font-black font-mono text-emerald-700 mt-1">
                {bankLines.filter((l) => l.reconStatus !== 'Unmatched').length}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Unmatched Statement Lines</div>
              <div className="text-lg font-black font-mono text-rose-700 mt-1">
                {bankLines.filter((l) => l.reconStatus === 'Unmatched').length}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. EXTENDED TRIAL BALANCE (6 VIEWS) */}
      {wbTab === 'extended_tb' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Extended Trial Balance (6 Analytical Views)</h3>
              <p className="text-slate-500">
                Opening Dr/Cr · Period Dr/Cr · Closing Dr/Cr · {extendedTb.consolidated.isBalanced ? 'Dr = Cr Balanced' : 'Imbalanced'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['group', 'Group-wise'],
                  ['detailed', 'Detailed Ledger-wise'],
                  ['comparative', 'Comparative YoY'],
                  ['monthly', 'Monthly Movement'],
                  ['branch', 'Branch / Cost Centre'],
                  ['consolidated', 'Consolidated Totals'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTbViewMode(k)}
                  className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                    tbViewMode === k ? 'bg-[#0f2145] text-white' : 'border border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {tbViewMode === 'detailed' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2">Ledger</th>
                    <th className="py-2 text-right">Opening Dr</th>
                    <th className="py-2 text-right">Opening Cr</th>
                    <th className="py-2 text-right">Period Dr</th>
                    <th className="py-2 text-right">Period Cr</th>
                    <th className="py-2 text-right">Closing Dr</th>
                    <th className="py-2 text-right">Closing Cr</th>
                  </tr>
                </thead>
                <tbody>
                  {extendedTb.detailedLedgerWise.map((r) => (
                    <tr key={r.ledgerId} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 font-semibold">{r.ledgerName}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{money(r.openingDr)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{money(r.openingCr)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{money(r.periodDr)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{money(r.periodCr)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-bold">{money(r.closingDr)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-bold">{money(r.closingCr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tbViewMode === 'group' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2">Account Group</th>
                    <th className="py-2">Nature</th>
                    <th className="py-2 text-right">Period Dr</th>
                    <th className="py-2 text-right">Period Cr</th>
                    <th className="py-2 text-right">Closing Dr</th>
                    <th className="py-2 text-right">Closing Cr</th>
                  </tr>
                </thead>
                <tbody>
                  {extendedTb.groupWise.map((g) => (
                    <tr key={g.groupName} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 font-semibold">{g.groupName}</td>
                      <td className="py-1.5">{g.nature}</td>
                      <td className="py-1.5 text-right font-mono">{money(g.periodDr)}</td>
                      <td className="py-1.5 text-right font-mono">{money(g.periodCr)}</td>
                      <td className="py-1.5 text-right font-mono font-bold">{money(g.closingDr)}</td>
                      <td className="py-1.5 text-right font-mono font-bold">{money(g.closingCr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tbViewMode === 'comparative' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2">Ledger</th>
                    <th className="py-2 text-right">Prior / Opening Net</th>
                    <th className="py-2 text-right">Current Closing Net</th>
                    <th className="py-2 text-right">Variance</th>
                    <th className="py-2 text-right">Variance %</th>
                  </tr>
                </thead>
                <tbody>
                  {extendedTb.comparativeYoY.map((c) => (
                    <tr key={c.ledgerName} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 font-semibold">{c.ledgerName}</td>
                      <td className="py-1.5 text-right font-mono">{money(c.priorYearProxyNet)}</td>
                      <td className="py-1.5 text-right font-mono font-bold">{money(c.currentYearNet)}</td>
                      <td className="py-1.5 text-right font-mono">{money(c.variance)}</td>
                      <td className="py-1.5 text-right font-mono">{c.variancePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tbViewMode === 'monthly' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2">Month</th>
                    <th className="py-2 text-right">Vouchers</th>
                    <th className="py-2 text-right">Total Debit</th>
                    <th className="py-2 text-right">Total Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {extendedTb.monthlyMovement.map((m) => (
                    <tr key={m.monthLabel} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 font-mono font-semibold">{m.monthLabel}</td>
                      <td className="py-1.5 text-right font-mono">{m.voucherCount}</td>
                      <td className="py-1.5 text-right font-mono">{money(m.totalDebit)}</td>
                      <td className="py-1.5 text-right font-mono">{money(m.totalCredit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tbViewMode === 'branch' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2">Branch / Cost Centre</th>
                    <th className="py-2 text-right">Total Debit</th>
                    <th className="py-2 text-right">Total Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {extendedTb.branchCostCentreWise.map((b) => (
                    <tr key={b.costCentreName} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-1.5 font-semibold">{b.costCentreName}</td>
                      <td className="py-1.5 text-right font-mono">{money(b.totalDebit)}</td>
                      <td className="py-1.5 text-right font-mono">{money(b.totalCredit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tbViewMode === 'consolidated' && (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div>Total Opening (Dr / Cr)</div>
                <div className="font-mono font-bold mt-1">{money(extendedTb.consolidated.totalOpeningDr)} / {money(extendedTb.consolidated.totalOpeningCr)}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div>Total Period Movement (Dr / Cr)</div>
                <div className="font-mono font-bold mt-1">{money(extendedTb.consolidated.totalPeriodDr)} / {money(extendedTb.consolidated.totalPeriodCr)}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div>Total Closing (Dr / Cr)</div>
                <div className="font-mono font-bold mt-1">{money(extendedTb.consolidated.totalClosingDr)} / {money(extendedTb.consolidated.totalClosingCr)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. YEAR-END ADJUSTMENTS (17 CATEGORIES + MAKER-CHECKER) */}
      {wbTab === 'adjustments' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleCreateAdjustment} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Year-End Closing Adjustments (17 Categories · Maker-Checker Gate)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Adjustment Category (17 Types)</span>
                <select
                  value={adjForm.category}
                  onChange={(e) => setAdjForm({ ...adjForm, category: e.target.value as YearEndAdjustmentCategory })}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {YEAR_END_17_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Debit Ledger *</span>
                <input
                  required
                  value={adjForm.debitLedger}
                  onChange={(e) => setAdjForm({ ...adjForm, debitLedger: e.target.value })}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Credit Ledger *</span>
                <input
                  required
                  value={adjForm.creditLedger}
                  onChange={(e) => setAdjForm({ ...adjForm, creditLedger: e.target.value })}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Amount (₹) *</span>
                <input
                  required
                  type="number"
                  min={1}
                  value={adjForm.amount || ''}
                  onChange={(e) => setAdjForm({ ...adjForm, amount: Number(e.target.value) })}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Statutory Impact</span>
                <input
                  value={adjForm.statutoryImpact}
                  onChange={(e) => setAdjForm({ ...adjForm, statutoryImpact: e.target.value })}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Narration</span>
                <input
                  value={adjForm.narration}
                  onChange={(e) => setAdjForm({ ...adjForm, narration: e.target.value })}
                  placeholder="Supporting working & reference"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                Stage Adjustment (Maker)
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            {clientAdjustments.length === 0 ? (
              <p className="text-slate-500">No year-end adjustment entries staged yet for FY {activeFy}.</p>
            ) : (
              clientAdjustments.map((a) => (
                <div key={a.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{a.category} · {money(a.amount)}</div>
                    <div className="text-slate-500">
                      Dr {a.debitLedger} / Cr {a.creditLedger} · {a.narration}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{a.approvalStatus}</span>
                    {a.approvalStatus === 'Pending Checker' && (
                      <button
                        type="button"
                        onClick={() => handleApproveAndPostAdjustment(a)}
                        className="px-3 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        Checker Approve &amp; Post JV
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 8. RATIOS, FUNDS FLOW & CROSS-SUITE STATUTORY RECON */}
      {wbTab === 'ratios_recon' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Financial Ratios &amp; Funds Flow Summary</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Current Ratio</div>
                <div className="text-base font-black font-mono mt-0.5">
                  {ratiosAndFunds.currentRatioStrict !== null ? `${ratiosAndFunds.currentRatioStrict}x` : 'Not Available'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Debt-Equity Ratio</div>
                <div className="text-base font-black font-mono mt-0.5">
                  {ratiosAndFunds.debtEquityRatioStrict !== null ? `${ratiosAndFunds.debtEquityRatioStrict}x` : 'Not Available'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Gross Profit Margin</div>
                <div className="text-base font-black font-mono mt-0.5">
                  {ratiosAndFunds.grossProfitMarginPctStrict !== null ? `${ratiosAndFunds.grossProfitMarginPctStrict}%` : 'Not Available'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Net Profit Margin</div>
                <div className="text-base font-black font-mono mt-0.5">
                  {ratiosAndFunds.netProfitMarginPctStrict !== null ? `${ratiosAndFunds.netProfitMarginPctStrict}%` : 'Not Available'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Return on Equity (ROE)</div>
                <div className="text-base font-black font-mono mt-0.5">
                  {ratiosAndFunds.returnOnEquityPctStrict !== null ? `${ratiosAndFunds.returnOnEquityPctStrict}%` : 'Not Available'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Net Working Capital</div>
                <div className="text-base font-black font-mono mt-0.5">{money(ratiosAndFunds.workingCapital)}</div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Cross-Suite Statutory Reconciliation (GST · IT · TDS · Payroll)</h3>
            <div className="space-y-2">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex justify-between">
                <span>GST Sales (Books vs Portal Variance)</span>
                <strong className="font-mono">{money(statutoryRecon.gstVariance)}</strong>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex justify-between">
                <span>TDS Books Payable vs Challans Deposited Variance</span>
                <strong className="font-mono">{money(statutoryRecon.tdsVariance)}</strong>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex justify-between">
                <span>Book Dep vs IT Act Dep Timing Diff (DTA/DTL Base)</span>
                <strong className="font-mono">{money(statutoryRecon.deferredTaxTimingDiff)}</strong>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex justify-between">
                <span>MSME Sec 43B(h) Overdue &gt; 45 Days Exposure</span>
                <strong className="font-mono text-rose-700">{money(statutoryRecon.msme43bhAtRisk)}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 9. 13-AREA AUDIT WORKPAPERS */}
      {wbTab === 'workpapers' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">13-Area Audit &amp; Working Paper Management</h3>
              <p className="text-slate-500">Cash, Bank, Debtors, Creditors, Inventory, Fixed Assets, Borrowings, Statutory Dues, Revenue, Expenses, TDS &amp; GST Audits.</p>
            </div>
            <button type="button" onClick={handleSeed13AuditWorkpapers} className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
              Initialize All 13 Areas
            </button>
          </div>
          <div className="space-y-2">
            {clientWorkpapers.map((w) => (
              <div key={w.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{w.area}</div>
                  <div className="text-slate-500">{w.proceduresSummary} · Samples: {w.sampleTestedCount}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">{w.signOffStatus}</span>
                  {w.signOffStatus !== 'Partner Signed Off' && (
                    <button type="button" onClick={() => handleSignOffWorkpaper(w.id, 'Partner Signed Off')} className="px-2.5 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer">
                      Partner Sign Off
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10. AI ACCOUNTING ASSISTANT */}
      {wbTab === 'ai_assistant' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#881337]" /> AI Accounting Assistant (Human-Approval Gated)
              </h3>
              <p className="text-slate-500">
                Every AI output is explicitly flagged as an advisory suggestion and requires Chartered Accountant verification—never auto-posts entries.
              </p>
            </div>
          </div>

          {aiError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-semibold">
              {aiError}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <input
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Ask about ledger mapping, Sec 40A(3)/43B(h) risks, year-end accruals, or ratio variances..."
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleAskAiSuggestions()}
              className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {aiLoading ? 'Analyzing with Gemini...' : 'Generate AI Review Suggestions'}
            </button>
          </div>

          {aiAnalysisNarrative && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                AI Financial Statement Analysis ({aiAnalysisNarrative.modelName}) · Advisory Only
              </div>
              <p>{aiAnalysisNarrative.executiveNarrative}</p>
            </div>
          )}

          <div className="space-y-2">
            {wb.aiSuggestions.map((s) => (
              <div key={s.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">[{s.kind}] {s.title}</span>
                  <span className="font-mono text-[11px] font-bold text-[#881337]">
                    AI Suggestion ({Math.round(s.confidence * 100)}%) · {s.humanDecision}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{s.suggestionText}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11. 9-STAGE FINALIZATION & MULTI-FORMAT EXPORT */}
      {wbTab === 'finalization' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-[#881337]" /> 9-Stage Accounting Finalization &amp; Multi-Format Export
              </h3>
              <p className="text-slate-500">
                Lock status: <strong>{finState.locked ? `Locked by ${finState.lockedBy}` : 'Open for Preparation'}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  exportWorkbenchXlsx({
                    clientName: clientDisplayName,
                    fy: activeFy,
                    financials,
                    scrutiny: clientScrutiny,
                    adjustments: clientAdjustments,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportWorkbenchPdf({
                    clientName: clientDisplayName,
                    fy: activeFy,
                    firmName: state.firm?.name || 'TaxMaster Pro',
                    financials,
                    scrutiny: clientScrutiny,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> PDF Pack
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportWorkbenchDocx({
                    clientName: clientDisplayName,
                    fy: activeFy,
                    firmName: state.firm?.name || 'TaxMaster Pro',
                    financials,
                    workpapers: clientWorkpapers,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Word (.docx)
              </button>
              <button
                type="button"
                onClick={() => {
                  const xml = exportVouchersToTallyXml({
                    companyName: clientDisplayName,
                    vouchers: clientVouchers,
                    ledgers,
                  });
                  const blob = new Blob([xml], { type: 'text/xml' });
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = u;
                  a.download = `${activeClient}_${activeFy}_Tally.xml`;
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                Tally XML
              </button>
              <button
                type="button"
                onClick={() => {
                  const json = exportNormalizedVouchersToErpJson({
                    vouchers: clientVouchers,
                    targetErp: 'zoho_books',
                    clientCode: activeClient,
                    fy: activeFy,
                  });
                  const blob = new Blob([json], { type: 'application/json' });
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = u;
                  a.download = `${activeClient}_${activeFy}_Zoho.json`;
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                Zoho JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const json = exportNormalizedVouchersToErpJson({
                    vouchers: clientVouchers,
                    targetErp: 'sap_b1',
                    clientCode: activeClient,
                    fy: activeFy,
                  });
                  const blob = new Blob([json], { type: 'application/json' });
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = u;
                  a.download = `${activeClient}_${activeFy}_SAP.json`;
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                SAP JSON
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {finState.stages.map((st) => (
              <label
                key={st.key}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={st.completed}
                    onChange={() => handleToggleFinalizationStage(st.stageNumber)}
                  />
                  <span className="font-bold">{st.title}</span>
                </div>
                {st.completed && st.completedBy && (
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                    {st.completedBy} · {fmtD((st.completedAt || '').slice(0, 10))}
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* 12. CA360 AI WORKFORCE (DEPARTMENTS G, M & I) */}
      {wbTab === 'ai_workforce' && canUseAccountingAi && (
        <AiAccountingFinancePanel
          activeClient={activeClient}
          clientName={clientDisplayName}
          activeFy={activeFy}
          currentUser={currentUser}
          onMutateState={onMutateAccounting}
        />
      )}
    </div>
  );
};
