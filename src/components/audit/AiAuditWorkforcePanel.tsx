import React, { useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  HelpCircle,
  Loader2,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AiAuditException,
  AiWorkingPaper,
  AppUser,
  CalculationTrace,
  DeptDTaxAuditReport,
  DeptEStatutoryAuditReport,
  DeptFInternalAuditReport,
} from '../../types';
import { isUserAuthorizedForAiDepartment } from '../../utils/accessGovernanceEngine';
import {
  runDeptDTaxAuditApi,
  runDeptEStatutoryAuditApi,
  runDeptFInternalAuditApi,
} from '../../utils/sync';
import { fmtD, money } from '../../utils/tds';

interface AiAuditWorkforcePanelProps {
  activeClient: string;
  clientName: string;
  activeFy: string;
  currentUser?: AppUser | null;
}

type AuditAgentView = 'dept_d' | 'dept_e' | 'dept_f';

const ExceptionBlock: React.FC<{ exceptions: AiAuditException[] }> = ({ exceptions }) => {
  if (exceptions.length === 0) {
    return (
      <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>Zero exceptions flagged by audit verification engine.</span>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {exceptions.map((ex) => (
        <div
          key={ex.id}
          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1 text-xs"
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

const WorkingPaperCard: React.FC<{ wp: AiWorkingPaper }> = ({ wp }) => (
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
        <span className="font-bold">Conclusion: </span>
        <span>{wp.conclusion}</span>
      </div>
    </div>
    <div className="text-[11px] font-mono text-slate-500">
      Prepared by: {wp.preparedBy} · Date: {fmtD(wp.createdAt.slice(0, 10))}
    </div>
  </div>
);

export const AiAuditWorkforcePanel: React.FC<AiAuditWorkforcePanelProps> = ({
  activeClient,
  clientName,
  activeFy,
  currentUser,
}) => {
  const canDeptD = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'D_TAX_AUDIT'));
  const canDeptE = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'E_STATUTORY_AUDIT'));
  const canDeptF = Boolean(currentUser && isUserAuthorizedForAiDepartment(currentUser, 'F_INTERNAL_AUDIT'));

  const initialView: AuditAgentView = canDeptD ? 'dept_d' : canDeptE ? 'dept_e' : 'dept_f';
  const [view, setView] = useState<AuditAgentView>(initialView);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Dept D
  const [turnoverOverride, setTurnoverOverride] = useState<string>('');
  const [deptDReport, setDeptDReport] = useState<DeptDTaxAuditReport | null>(null);

  // Dept E
  const [materialityBasis, setMaterialityBasis] = useState<'pbt' | 'turnover' | 'assets'>('pbt');
  const [deptEReport, setDeptEReport] = useState<DeptEStatutoryAuditReport | null>(null);

  // Dept F
  const [deptFReport, setDeptFReport] = useState<DeptFInternalAuditReport | null>(null);

  // Trace modal
  const [activeTrace, setActiveTrace] = useState<CalculationTrace | null>(null);

  const effectiveClient = activeClient || 'GENERAL';

  const handleRunDeptD = async () => {
    setRunning(true);
    setErrorMsg('');
    const numOverride = turnoverOverride.trim() ? Number(turnoverOverride) : undefined;
    const res = await runDeptDTaxAuditApi({
      clientCode: effectiveClient,
      fy: activeFy,
      turnoverOverride: Number.isFinite(numOverride) && (numOverride as number) >= 0 ? numOverride : undefined,
    });
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department D Tax Audit examination failed.');
      return;
    }
    setDeptDReport(res.report);
  };

  const handleRunDeptE = async () => {
    setRunning(true);
    setErrorMsg('');
    const res = await runDeptEStatutoryAuditApi({
      clientCode: effectiveClient,
      fy: activeFy,
      materialityBasis,
    });
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department E Statutory Audit failed.');
      return;
    }
    setDeptEReport(res.report);
  };

  const handleRunDeptF = async () => {
    setRunning(true);
    setErrorMsg('');
    const res = await runDeptFInternalAuditApi({
      clientCode: effectiveClient,
      fy: activeFy,
    });
    setRunning(false);
    if (!res.success || !res.report) {
      setErrorMsg(res.error || 'Department F Internal Audit / IFC testing failed.');
      return;
    }
    setDeptFReport(res.report);
  };

  if (!canDeptD && !canDeptE && !canDeptF) {
    return (
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-3">
        <ShieldAlert className="w-5 h-5 text-[#881337] shrink-0" />
        <span>
          Your account is not authorized for Audit Departments D, E, or F of the CA360 AI Workforce.
        </span>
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
                CA360 Tax, Statutory &amp; Internal Audit AI Workforce
              </h3>
              <p className="text-slate-500">
                Engagement: <strong className="text-[#0f2145] dark:text-white">{clientName}</strong> ({effectiveClient}) · FY{' '}
                <span className="font-mono font-bold">{activeFy}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {canDeptD && (
              <button
                type="button"
                onClick={() => setView('dept_d')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                  view === 'dept_d'
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" /> Dept D · Tax Audit (3CD / Form 26)
              </button>
            )}
            {canDeptE && (
              <button
                type="button"
                onClick={() => setView('dept_e')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                  view === 'dept_e'
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Dept E · Statutory Audit (SA / CARO)
              </button>
            )}
            {canDeptF && (
              <button
                type="button"
                onClick={() => setView('dept_f')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                  view === 'dept_f'
                    ? 'bg-[#0f2145] text-white'
                    : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Lock className="w-3.5 h-3.5" /> Dept F · Internal Audit &amp; IFC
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

      {/* DEPT D: TAX AUDIT */}
      {view === 'dept_d' && canDeptD && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#0f2145] dark:text-white">
                Department D · Sec 44AB / Clause 63 Tax Audit Examination (Form 3CA-3CB-3CD &amp; Form 26)
              </div>
              <p className="text-slate-500">
                Executes 5% cash threshold test, clause-by-clause disallowances (18, 21(a), 22/26 43B(h), 31, 34, 40, 44), and Dual-Act clause mapping.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                value={turnoverOverride}
                onChange={(e) => setTurnoverOverride(e.target.value)}
                placeholder="Optional turnover override (INR)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono w-52"
              />
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunDeptD()}
                className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Run Tax Audit Agent
              </button>
            </div>
          </div>

          {deptDReport && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Applicable Audit Form</div>
                  <div className="text-base font-black mt-1 text-[#0f2145] dark:text-white">
                    {deptDReport.recommendedAuditForm}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {deptDReport.governingAct} · AY {deptDReport.ay}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Sec 44AB Threshold</div>
                  <div className="text-lg font-black font-mono mt-1">
                    {money(deptDReport.sec44AbAssessment.applicableLimitRupees)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {deptDReport.sec44AbAssessment.auditMandatory ? 'Audit Mandatory' : 'Below Threshold'}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Cash Rcpt / Pmt %</div>
                  <div className="text-lg font-black font-mono mt-1">
                    {deptDReport.sec44AbAssessment.cashReceiptsPct}% / {deptDReport.sec44AbAssessment.cashPaymentsPct}%
                  </div>
                  <div className="text-[11px] text-slate-500">5% Cash Test Proviso</div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Potential Disallowance</div>
                  <div className="text-lg font-black font-mono mt-1 text-rose-700 dark:text-rose-400">
                    {money(deptDReport.totalPotentialDisallowance)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    271B Cap: {money(deptDReport.sec44AbAssessment.penalty271BMax)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-500">Deterministic Audit Traces:</span>
                {deptDReport.calculationTraces.map((tr) => (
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

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">
                  Form 3CD / Form 26 Clause-by-Clause Examination
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-950 font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">1961 Clause</th>
                        <th className="px-3 py-2">2025 Ref</th>
                        <th className="px-3 py-2">Particulars</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Flagged</th>
                        <th className="px-3 py-2">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {deptDReport.clauses.map((c) => (
                        <tr key={c.clauseNo}>
                          <td className="px-3 py-2 font-mono font-bold whitespace-nowrap">{c.clauseNo}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">{c.clause2025Ref}</td>
                          <td className="px-3 py-2 font-semibold">{c.title}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                                c.status === 'Compliant'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                  : c.status === 'Exception'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono">{c.amountFlagged > 0 ? money(c.amountFlagged) : '—'}</td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{c.findingSummary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Tax Audit Exceptions ({deptDReport.exceptionsCreated.length})
                  </div>
                  <ExceptionBlock exceptions={deptDReport.exceptionsCreated} />
                </div>
                <WorkingPaperCard wp={deptDReport.workingPaper} />
              </div>
            </>
          )}
        </div>
      )}

      {/* DEPT E: STATUTORY AUDIT */}
      {view === 'dept_e' && canDeptE && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#0f2145] dark:text-white">
                Department E · Statutory Audit Agent (SA 200–700, SA 320 Materiality &amp; CARO 2020)
              </div>
              <p className="text-slate-500">
                Audits 23 ICAI engagement areas, computes SA 320 materiality thresholds, verifies CARO 2020 clauses &amp; Schedule III assertions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={materialityBasis}
                onChange={(e) => setMaterialityBasis(e.target.value as any)}
                aria-label="Materiality Benchmark"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
              >
                <option value="pbt">5% of PBT (Profit-Oriented)</option>
                <option value="turnover">0.75% of Turnover</option>
                <option value="assets">1% of Total Assets</option>
              </select>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunDeptE()}
                className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Run Statutory Audit Agent
              </button>
            </div>
          </div>

          {deptEReport && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">SA 320 Overall Materiality</div>
                  <div className="text-lg font-black font-mono mt-1 text-[#0f2145] dark:text-[#d4af37]">
                    {money(deptEReport.materiality.overallMateriality)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Perf: {money(deptEReport.materiality.performanceMateriality)}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">23-Area Matrix Readiness</div>
                  <div className="text-lg font-black font-mono mt-1">
                    {deptEReport.engagementProgress.documentedAreas}/23 ({deptEReport.engagementProgress.completionPct}%)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Approved: {deptEReport.engagementProgress.approvedAreas}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">CARO 2020 Applicability</div>
                  <div className="text-lg font-black mt-1">
                    {deptEReport.caroApplicable ? 'APPLICABLE' : 'NOT APPLICABLE'}
                  </div>
                  <div className="text-[11px] text-slate-500">{deptEReport.entityCategory}</div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">ICAI UDIN Count</div>
                  <div className="text-lg font-black font-mono mt-1">
                    {deptEReport.engagementProgress.udinLoggedCount}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Open Findings: {deptEReport.engagementProgress.openExceptions}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-500">Deterministic Audit Traces:</span>
                {deptEReport.calculationTraces.map((tr) => (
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

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">CARO 2020 Summary Matrix</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-950 font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">Clause</th>
                        <th className="px-3 py-2">CARO Heading</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {deptEReport.caro2020Summary.map((c) => (
                        <tr key={c.clauseNo}>
                          <td className="px-3 py-2 font-mono font-bold">{c.clauseNo}</td>
                          <td className="px-3 py-2 font-semibold">{c.heading}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                                c.status === 'Clean'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                  : c.status === 'Not Applicable'
                                  ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{c.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Statutory Audit Exceptions ({deptEReport.exceptionsCreated.length})
                  </div>
                  <ExceptionBlock exceptions={deptEReport.exceptionsCreated} />
                </div>
                <WorkingPaperCard wp={deptEReport.workingPaper} />
              </div>
            </>
          )}
        </div>
      )}

      {/* DEPT F: INTERNAL AUDIT & IFC */}
      {view === 'dept_f' && canDeptF && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#0f2145] dark:text-white">
                Department F · Internal Audit, IFC &amp; Segregation of Duties Control Testing
              </div>
              <p className="text-slate-500">
                Tests P2P split-cash circumventors, O2C period cutoffs, Bank BRS controls, Payroll dual-approvals &amp; Maker-Checker Segregation of Duties.
              </p>
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() => void handleRunDeptF()}
              className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Run Internal Audit &amp; IFC Agent
            </button>
          </div>

          {deptFReport && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">IFC Effectiveness Score</div>
                  <div className="text-xl font-black font-mono mt-1 text-[#0f2145] dark:text-[#d4af37]">
                    {deptFReport.ifcEffectivenessScorePct}%
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTrace(deptFReport.calculationTraces[0])}
                    className="mt-1 text-[11px] font-semibold text-[#881337] dark:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <HelpCircle className="w-3 h-3" /> Why This Score?
                  </button>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Overall IFC Rating</div>
                  <div className="text-lg font-black mt-1">{deptFReport.overallControlRating}</div>
                  <div className="text-[11px] text-slate-500">Sec 134(5)(e) Controls</div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">SoD Conflicts / Drafts</div>
                  <div className="text-lg font-black font-mono mt-1 text-rose-700 dark:text-rose-400">
                    {deptFReport.segregationOfDutiesConflicts.length}
                  </div>
                  <div className="text-[11px] text-slate-500">Maker ≠ Checker Audit</div>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Split-Cash Clusters</div>
                  <div className="text-lg font-black font-mono mt-1 text-amber-700 dark:text-amber-400">
                    {deptFReport.splitInvoiceAlerts.length}
                  </div>
                  <div className="text-[11px] text-slate-500">Same-day &gt; ₹10k threshold</div>
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-white">5-Process IFC Control Testing Results</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-950 font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2">Process Area</th>
                        <th className="px-3 py-2">Control Objective</th>
                        <th className="px-3 py-2">Outcome</th>
                        <th className="px-3 py-2">Deviations</th>
                        <th className="px-3 py-2">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {deptFReport.controlsTested.map((c) => (
                        <tr key={c.controlCode}>
                          <td className="px-3 py-2 font-mono font-bold whitespace-nowrap">{c.controlCode}</td>
                          <td className="px-3 py-2">{c.processArea}</td>
                          <td className="px-3 py-2 font-semibold">{c.controlName}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                                c.testOutcome === 'Effective'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                  : c.testOutcome === 'Material Weakness'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                              }`}
                            >
                              {c.testOutcome}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono">
                            {c.deviationCount}/{c.sampleTested} ({c.deviationPct}%)
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{c.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-white">
                    Internal Control Exceptions ({deptFReport.exceptionsCreated.length})
                  </div>
                  <ExceptionBlock exceptions={deptFReport.exceptionsCreated} />
                </div>
                <WorkingPaperCard wp={deptFReport.workingPaper} />
              </div>
            </>
          )}
        </div>
      )}

      {/* CalculationTrace Modal */}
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
                  <span className="font-semibold">Engine Ref:</span>{' '}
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
