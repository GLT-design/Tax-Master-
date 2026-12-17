import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Calculator,
  CheckCircle2,
  Database,
  FileCheck2,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  AiAuditException,
  AiWorkingPaper,
  AppState,
  AppUser,
  CalculationTrace,
  DeptGAccountingReport,
  DeptIFinancialAnalysisReport,
  DeptMErpSyncReport,
} from '../../types';
import { isUserAuthorizedForAiDepartment } from '../../utils/accessGovernanceEngine';
import {
  runDeptGAccountingApi,
  runDeptIFinancialAnalysisApi,
  runDeptMErpSyncApi,
} from '../../utils/sync';
import { uploadFileToServerVault } from '../../utils/fileVaultClient';
import { registerRecognizedUploadIntoState } from '../../utils/documentRepositoryEngine';
import { fmtD, money } from '../../utils/tds';

interface AiAccountingFinancePanelProps {
  activeClient: string;
  clientName: string;
  activeFy: string;
  currentUser?: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

type AgentView = 'dept_g' | 'dept_m' | 'dept_i';
type ErpPreferredKind = 'auto' | 'xml' | 'tally' | 'zoho' | 'sap_b1' | 'sap_s4hana' | 'tb';

const MAX_ERP_FILE_BYTES = 14 * 1024 * 1024;

function isTextErpFile(file: File): boolean {
  return (
    /\.(xml|json|csv|txt)$/i.test(file.name) ||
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

const ExceptionList: React.FC<{ exceptions: AiAuditException[] }> = ({ exceptions }) => {
  if (exceptions.length === 0) {
    return (
      <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>Zero exceptions flagged by deterministic examination.</span>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {exceptions.map((ex) => (
        <div
          key={ex.id}
          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-1 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[#0f2145] dark:text-white flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[#881337]" />
              <span>{ex.title}</span>
            </div>
            <div className="flex items-center gap-2">
              {ex.exposureAmount > 0 && (
                <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                  Exposure: {money(ex.exposureAmount)}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                  ex.riskLevel === 'Critical' || ex.riskLevel === 'High'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                    : ex.riskLevel === 'Medium'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                    : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {ex.riskLevel}
              </span>
            </div>
          </div>
          <p className="text-slate-600 dark:text-slate-300">{ex.description}</p>
          <div className="text-[11px] text-slate-500">
            <span className="font-semibold">Provision:</span> {ex.statutoryProvision} ·{' '}
            <span className="font-semibold">Recommended:</span> {ex.recommendedAction}
          </div>
        </div>
      ))}
    </div>
  );
};

const WorkingPaperPreview: React.FC<{ wp: AiWorkingPaper }> = ({ wp }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
      <div className="font-bold text-[#0f2145] dark:text-white flex items-center gap-1.5">
        <FileCheck2 className="w-4 h-4 text-[#d4af37]" />
        <span>{wp.title}</span>
      </div>
      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold">
        Stage: {wp.approvalStage} · {wp.governingAct}
      </span>
    </div>
    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 font-medium text-slate-700 dark:text-slate-200">
      {wp.findingsSummary}
    </div>
    <div>
      <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Procedures Performed</div>
      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
        {wp.proceduresPerformed.map((p, idx) => (
          <li key={idx}>{p}</li>
        ))}
      </ul>
    </div>
    <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-start gap-2">
      <CheckCircle2 className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37] shrink-0 mt-0.5" />
      <div>
        <span className="font-bold">Partner / Reviewer Conclusion: </span>
        <span>{wp.conclusion}</span>
      </div>
    </div>
    <div className="text-[11px] font-mono text-slate-500">
      Prepared by: {wp.preparedBy} · Created: {fmtD(wp.createdAt.slice(0, 10))}
    </div>
  </div>
);

export const AiAccountingFinancePanel: React.FC<AiAccountingFinancePanelProps> = ({
  activeClient,
  clientName,
  activeFy,
  currentUser,
  onMutateState,
}) => {
  const canDeptG = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'G_ACCOUNTING'));
  const canDeptM = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'M_ERP_SYNC'));
  const canDeptI = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'I_FINANCIAL_ANALYSIS'));

  const initialView: AgentView = canDeptG ? 'dept_g' : canDeptM ? 'dept_m' : 'dept_i';
  const [view, setView] = useState<AgentView>(initialView);
  const [running, setRunning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Dept G
  const [deptGReport, setDeptGReport] = useState<DeptGAccountingReport | null>(null);

  // Dept M
  const [deptMReport, setDeptMReport] = useState<DeptMErpSyncReport | null>(null);
  const [erpPreferredKind, setErpPreferredKind] = useState<ErpPreferredKind>('auto');
  const [stagedErpFile, setStagedErpFile] = useState<{
    fileName: string;
    textContent?: string;
    base64Data?: string;
  } | null>(null);

  // Dept I
  const [deptIReport, setDeptIReport] = useState<DeptIFinancialAnalysisReport | null>(null);
  const [allowAiNarrative, setAllowAiNarrative] = useState<boolean>(true);

  // Trace modal
  const [activeTrace, setActiveTrace] = useState<CalculationTrace | null>(null);

  const effectiveClientCode = activeClient || 'GENERAL';

  const handleRunDeptG = async () => {
    setRunning(true);
    setErrorMsg('');
    const res = await runDeptGAccountingApi(effectiveClientCode, activeFy);
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department G accounting examination failed.');
      return;
    }
    setDeptGReport(res.report);
  };

  const handlePickErpFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const f = files[0];
    if (f.size > MAX_ERP_FILE_BYTES) {
      setErrorMsg(`File "${f.name}" exceeds 14 MB limit.`);
      return;
    }
    setErrorMsg('');
    if (isTextErpFile(f)) {
      const textContent = await f.text();
      setStagedErpFile({ fileName: f.name, textContent });
    } else {
      const base64Data = await fileToBase64(f);
      setStagedErpFile({ fileName: f.name, base64Data });
    }
    try {
      const rawBytes = new Uint8Array(await f.arrayBuffer());
      let serverFileId: string | undefined;
      try {
        const up = await uploadFileToServerVault({
          fileName: f.name,
          mimeType: f.type || 'application/octet-stream',
          bytes: rawBytes,
          suite: 'Accounting',
          clientCode: activeClient || 'GENERAL',
          fy: activeFy,
          remarks: 'Dept M AI ERP Sync Evidence',
        });
        if (up.ok) serverFileId = up.meta?.fileId;
      } catch {
        // offline fallback
      }
      onMutateState?.((prev) =>
        registerRecognizedUploadIntoState(prev, {
          fileName: f.name,
          mimeType: f.type || 'application/octet-stream',
          bytes: rawBytes,
          serverFileId,
          originSuiteId: 'accounting',
          sourceUploader: 'Dept M AI ERP Sync',
          clientCodeHint: activeClient && activeClient !== 'GENERAL' ? activeClient : undefined,
          fyHint: activeFy,
          actorName: currentUser?.name || 'Practice Operator',
          actorUserId: currentUser?.id,
          hints: { entityName: clientName || undefined },
          remarks: 'Dept M ERP Sync Evidence',
        }).nextState
      );
    } catch {
      // keep staging non-blocking
    }
  };

  const handleRunDeptM = async () => {
    setRunning(true);
    setErrorMsg('');
    const res = await runDeptMErpSyncApi({
      clientCode: effectiveClientCode,
      fy: activeFy,
      erpFilePayload: stagedErpFile
        ? {
            fileName: stagedErpFile.fileName,
            preferredKind: erpPreferredKind,
            textContent: stagedErpFile.textContent,
            base64Data: stagedErpFile.base64Data,
          }
        : undefined,
    });
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department M ERP sync inspection failed.');
      return;
    }
    setDeptMReport(res.report);
  };

  const handleRunDeptI = async () => {
    setRunning(true);
    setErrorMsg('');
    const res = await runDeptIFinancialAnalysisApi({
      clientCode: effectiveClientCode,
      fy: activeFy,
      allowAiNarrative,
    });
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department I financial analysis failed.');
      return;
    }
    setDeptIReport(res.report);
  };

  if (!canDeptG && !canDeptM && !canDeptI) {
    return (
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-3">
        <ShieldAlert className="w-5 h-5 text-[#881337] shrink-0" />
        <div>
          Your account is not currently authorized for Departments G, M, or I of the CA360 AI Workforce. Contact a Practice Administrator.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Header + Department Switcher */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0f2145] text-[#d4af37] flex items-center justify-center shrink-0">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#0f2145] dark:text-white">
                CA360 Accounting, ERP Sync &amp; Financial Analysis AI Workforce
              </h3>
              <p className="text-slate-500">
                Target Scope: <strong className="text-[#0f2145] dark:text-white">{clientName}</strong> ({effectiveClientCode}) · FY{' '}
                <span className="font-mono font-bold">{activeFy}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {canDeptG && (
              <button
                type="button"
                onClick={() => setView('dept_g')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                  view === 'dept_g'
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Activity className="w-3.5 h-3.5" /> Dept G · Accounting &amp; Scrutiny
              </button>
            )}
            {canDeptM && (
              <button
                type="button"
                onClick={() => setView('dept_m')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                  view === 'dept_m'
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Database className="w-3.5 h-3.5" /> Dept M · Tally/Zoho/SAP Sync
              </button>
            )}
            {canDeptI && (
              <button
                type="button"
                onClick={() => setView('dept_i')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                  view === 'dept_i'
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" /> Dept I · Ratios, Benford &amp; SA 520
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* DEPT G: ACCOUNTING & 18-CHECK SCRUTINY */}
      {view === 'dept_g' && canDeptG && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#0f2145] dark:text-white">
                Department G · General Ledger Equilibrium, 18-Check Scrutiny &amp; Cross-Suite Recon
              </div>
              <p className="text-slate-500">
                Verifies Trial Balance equilibrium, Sec 40A(3)/43B(h)/suspense/negative cash checks, GST &amp; TDS variance, and builds Schedule III working papers.
              </p>
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() => void handleRunDeptG()}
              className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Run Dept G Accounting Agent
            </button>
          </div>

          {deptGReport && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Trial Balance Equilibrium</div>
                  <div
                    className={`text-lg font-black mt-1 ${
                      deptGReport.financialSnapshot.trialBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700'
                    }`}
                  >
                    {deptGReport.financialSnapshot.trialBalanced ? 'BALANCED (Dr = Cr)' : 'OUT OF BALANCE'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                    Dr {money(deptGReport.financialSnapshot.totalClosingDr)} / Cr {money(deptGReport.financialSnapshot.totalClosingCr)}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Net Profit / (Loss)</div>
                  <div className="text-lg font-black font-mono tabular-nums mt-1 text-[#0f2145] dark:text-white">
                    {money(deptGReport.financialSnapshot.netProfitLoss)}
                  </div>
                  <div className="text-[11px] text-slate-500">{deptGReport.entityFramework}</div>
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">18-Check Scrutiny Alerts</div>
                  <div className="text-lg font-black font-mono tabular-nums mt-1 text-amber-700 dark:text-amber-400">
                    {deptGReport.scrutinySummary.totalFindings}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    High {deptGReport.scrutinySummary.highCount} · Med {deptGReport.scrutinySummary.mediumCount} · Low {deptGReport.scrutinySummary.lowCount}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Sec 43B(h) MSME At-Risk</div>
                  <div className="text-lg font-black font-mono tabular-nums mt-1 text-rose-700 dark:text-rose-400">
                    {money(deptGReport.statutoryRecon.msme43bhAtRisk)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    GST Variance: {money(deptGReport.statutoryRecon.gstVariance)}
                  </div>
                </div>
              </div>

              {/* Calculation Traces */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-500">Deterministic Audit Traces:</span>
                {deptGReport.calculationTraces.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setActiveTrace(tr)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-[#0f2145] dark:text-[#d4af37] inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Why This Number? · {tr.metricLabel}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Exceptions &amp; Statutory Flags ({deptGReport.exceptionsCreated.length})
                  </div>
                  <ExceptionList exceptions={deptGReport.exceptionsCreated} />
                </div>
                <WorkingPaperPreview wp={deptGReport.workingPaper} />
              </div>
            </>
          )}
        </div>
      )}

      {/* DEPT M: TALLY / ZOHO / SAP SYNC INTEGRITY */}
      {view === 'dept_m' && canDeptM && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#0f2145] dark:text-white">
                  Department M · TallyPrime, Zoho Books &amp; SAP Sync Integrity Agent
                </div>
                <p className="text-slate-500">
                  Audits ERP connectors, validates double-entry voucher payloads with XXE protection, detects FY cutoffs &amp; duplicate batches, and spots unmapped COA lines.
                </p>
              </div>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunDeptM()}
                className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Inspect ERP Sync Integrity
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="px-3 py-1.5 rounded-lg border border-dashed border-slate-400 dark:border-slate-600 cursor-pointer inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold">
                <Upload className="w-3.5 h-3.5 text-[#881337]" />
                <span>{stagedErpFile ? `Staged: ${stagedErpFile.fileName}` : 'Optional: Stage Tally/Zoho/SAP Payload'}</span>
                <input
                  type="file"
                  accept=".xml,.json,.csv,.xlsx,.xls,.txt"
                  className="hidden"
                  onChange={(e) => {
                    void handlePickErpFile(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>

              <select
                value={erpPreferredKind}
                onChange={(e) => setErpPreferredKind(e.target.value as ErpPreferredKind)}
                aria-label="ERP Payload Source"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
              >
                <option value="auto">Auto-Detect ERP Format</option>
                <option value="tally">TallyPrime XML</option>
                <option value="zoho">Zoho Books XML/JSON</option>
                <option value="sap_b1">SAP Business One</option>
                <option value="sap_s4hana">SAP S/4HANA</option>
                <option value="tb">Trial Balance CSV/XLSX</option>
              </select>

              {stagedErpFile && (
                <button
                  type="button"
                  onClick={() => setStagedErpFile(null)}
                  className="text-rose-700 dark:text-rose-300 font-semibold underline cursor-pointer"
                >
                  Clear File
                </button>
              )}
            </div>
          </div>

          {deptMReport && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">ERP Sync Integrity</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1 text-[#0f2145] dark:text-[#d4af37]">
                    {deptMReport.syncIntegrityPct}%
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTrace(deptMReport.calculationTrace)}
                    className="mt-1 text-[11px] font-semibold text-[#881337] dark:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <HelpCircle className="w-3 h-3" /> Why This Score?
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Vouchers Audited</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1">{deptMReport.vouchersChecked}</div>
                  <div className="text-[11px] text-slate-500">
                    Unbalanced: {deptMReport.unbalancedVouchersCount} · Out-of-FY: {deptMReport.outOfFyVouchersCount}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Unmapped COA Lines</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1 text-amber-700 dark:text-amber-400">
                    {deptMReport.unmappedVoucherLinesCount}
                  </div>
                  <div className="text-[11px] text-slate-500">Import Batches: {deptMReport.importBatchesCount}</div>
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Duplicate Batches</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1">
                    {deptMReport.duplicateBatchCount}
                  </div>
                  <div className="text-[11px] text-slate-500">Staged Total: {deptMReport.stagedImportsCount}</div>
                </div>
              </div>

              {deptMReport.uploadedPayloadExamined && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0f2145] dark:text-white">
                      Examined ERP Payload: {deptMReport.uploadedPayloadExamined.sourceSoftware}
                    </span>{' '}
                    · {deptMReport.uploadedPayloadExamined.fileName} ({deptMReport.uploadedPayloadExamined.detailSummary})
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    FY Detected: {deptMReport.uploadedPayloadExamined.fyDetected || 'Auto'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Sync Exceptions ({deptMReport.exceptionsCreated.length})
                  </div>
                  <ExceptionList exceptions={deptMReport.exceptionsCreated} />
                </div>
                <WorkingPaperPreview wp={deptMReport.workingPaper} />
              </div>
            </>
          )}
        </div>
      )}

      {/* DEPT I: FINANCIAL ANALYSIS, BENFORD & SA 520 */}
      {view === 'dept_i' && canDeptI && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#0f2145] dark:text-white">
                Department I · Schedule III Ratios, Benford&apos;s Law &amp; SA 520 Predictive Audit
              </div>
              <p className="text-slate-500">
                Computes statutory financial ratios, leading-digit Benford anomaly analysis, monthly posting Z-score spikes, and optional redacted SA 520 narrative.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAiNarrative}
                  onChange={(e) => setAllowAiNarrative(e.target.checked)}
                />
                <Sparkles className="w-3.5 h-3.5 text-[#881337]" />
                <span>Include Gemini SA 520 Narrative</span>
              </label>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunDeptI()}
                className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />}
                Run SA 520 Financial Analysis
              </button>
            </div>
          </div>

          {deptIReport && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Current Ratio</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1">{deptIReport.ratios.currentRatio}</div>
                  <div className="text-[11px] text-slate-500">Working Cap: {money(deptIReport.ratios.workingCapital)}</div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Debt-Equity Ratio</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1">{deptIReport.ratios.debtEquityRatio}</div>
                  <div className="text-[11px] text-slate-500">Borrowings: {money(deptIReport.ratios.borrowings)}</div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Net Profit Margin / ROE</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1">
                    {deptIReport.ratios.netProfitMarginPct}% / {deptIReport.ratios.returnOnEquityPct}%
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Debtor {deptIReport.ratios.debtorDaysProxy}d · Creditor {deptIReport.ratios.creditorDaysProxy}d
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Benford Sample (Chi²)</div>
                  <div className="text-xl font-black font-mono tabular-nums mt-1">
                    n={deptIReport.benfordAnalysis.sampleSize} ({deptIReport.benfordAnalysis.chiSquareProxy})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Anomalous Digits:{' '}
                    {deptIReport.benfordAnalysis.anomalousDigits.length
                      ? deptIReport.benfordAnalysis.anomalousDigits.join(', ')
                      : 'None'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-500">Deterministic Ratio Traces:</span>
                {deptIReport.calculationTraces.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setActiveTrace(tr)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-[#0f2145] dark:text-[#d4af37] inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Why This Number? · {tr.metricLabel}</span>
                  </button>
                ))}
              </div>

              {deptIReport.aiExecutiveNarrative && (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                  <div className="font-bold text-[#0f2145] dark:text-[#d4af37] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> AI SA 520 Analytical Narrative (Advisory Only)
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                    {deptIReport.aiExecutiveNarrative}
                  </p>
                </div>
              )}
              {deptIReport.aiUnavailableNotice && (
                <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                  {deptIReport.aiUnavailableNotice}
                </div>
              )}

              {/* Benford First-Digit Table */}
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">
                  Benford&apos;s Law First-Digit Frequency Distribution (SA 240 / SA 520)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-950 font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">Digit</th>
                        <th className="px-3 py-2">Observed Count</th>
                        <th className="px-3 py-2">Observed %</th>
                        <th className="px-3 py-2">Benford Expected %</th>
                        <th className="px-3 py-2">Deviation %</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                      {deptIReport.benfordAnalysis.digits.map((d) => (
                        <tr key={d.digit} className={d.flagged ? 'bg-rose-50/70 dark:bg-rose-950/20' : ''}>
                          <td className="px-3 py-1.5 font-bold">{d.digit}</td>
                          <td className="px-3 py-1.5">{d.observedCount}</td>
                          <td className="px-3 py-1.5">{d.observedPct}%</td>
                          <td className="px-3 py-1.5">{d.expectedPct}%</td>
                          <td className="px-3 py-1.5">{d.deviationPct > 0 ? `+${d.deviationPct}%` : `${d.deviationPct}%`}</td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                d.flagged
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                              }`}
                            >
                              {d.flagged ? 'DEVIATION FLAG' : 'NORMAL'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Analytical Exceptions ({deptIReport.exceptionsCreated.length})
                  </div>
                  <ExceptionList exceptions={deptIReport.exceptionsCreated} />
                </div>
                <WorkingPaperPreview wp={deptIReport.workingPaper} />
              </div>
            </>
          )}
        </div>
      )}

      {/* Interactive "Why This Number?" CalculationTrace Modal */}
      {activeTrace && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
            <div className="bg-[#0f2145] text-white px-4 py-3 flex items-center justify-between">
              <div className="font-bold text-xs flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#d4af37]" />
                <span>Why This Number? · {activeTrace.metricLabel}</span>
              </div>
              <button type="button" onClick={() => setActiveTrace(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <div>
                  <span className="font-semibold">Final Value:</span>{' '}
                  <span className="font-mono font-bold text-[#881337] dark:text-rose-300">
                    {String(activeTrace.finalValue)}
                  </span>
                </div>
                <div>
                  <span className="font-semibold">Formula:</span>{' '}
                  <span className="font-mono">{activeTrace.formulaDescription}</span>
                </div>
                <div>
                  <span className="font-semibold">Statutory Ref:</span> {activeTrace.statutoryProvision}
                </div>
                <div>
                  <span className="font-semibold">Deterministic Engine:</span>{' '}
                  <span className="font-mono text-[11px]">
                    {activeTrace.deterministicEngineRef} ({activeTrace.ruleVersion})
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">Step-by-Step Provenance</div>
                {activeTrace.steps.map((step) => (
                  <div
                    key={step.stepNumber}
                    className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold">
                        Step {step.stepNumber}: {step.label}
                      </div>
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
