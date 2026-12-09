import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  CheckCircle2,
  FileCheck2,
  Gavel,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AiDepartmentCode,
  AppUser,
  CalculationTrace,
  DeptAIncomeTaxReport,
  DeptBGstComplianceReport,
  DeptCTdsTcsReport,
  DeptKTaxNoticeReport,
  DeptLCorporateComplianceReport,
} from '../../types';
import { isUserAuthorizedForAiDepartment } from '../../utils/accessGovernanceEngine';
import {
  runDeptAIncomeTaxApi,
  runDeptBGstApi,
  runDeptCTdsTcsApi,
  runDeptKTaxNoticeApi,
  runDeptLCorporateApi,
} from '../../utils/sync';
import { getAuraCardProps } from '../../utils/aura3d';

interface SuiteAiSpecialistBannerProps {
  suiteKind: 'incometax' | 'gst' | 'tds' | 'corporate';
  clientCode: string;
  fy: string;
  currentUser?: AppUser | null;
}

const SUITE_META: Record<
  SuiteAiSpecialistBannerProps['suiteKind'],
  {
    dept: AiDepartmentCode;
    title: string;
    subtitle: string;
    noticeDomain?: 'GST' | 'Income Tax' | 'TDS/TCS';
  }
> = {
  incometax: {
    dept: 'A_INCOME_TAX',
    title: 'Dept A · Income Tax & Dual-Act AI Specialist',
    subtitle: 'Old vs New Regime, 234A/B/C Interest, Advance Tax & ITR Reconciliation',
    noticeDomain: 'Income Tax',
  },
  gst: {
    dept: 'B_GST',
    title: 'Dept B · GST & ITC Reconciliation AI Specialist',
    subtitle: 'GSTR-1 vs 3B vs Books, GSTR-2B Rule 36(4), Sec 17(5) & GSTR-9 Readiness',
    noticeDomain: 'GST',
  },
  tds: {
    dept: 'C_TDS_TCS',
    title: 'Dept C · TDS / TCS Compliance AI Specialist',
    subtitle: 'Section Rate Check (1961 & 2025), 206AA 20% PAN Floor, Challan 281 & 234E',
    noticeDomain: 'TDS/TCS',
  },
  corporate: {
    dept: 'L_CORPORATE',
    title: 'Dept L · Corporate Law, MAT & MCA/ROC AI Specialist',
    subtitle: 'MAT 115JB vs 115BAA Optimizer, AOC-4 / MGT-7 / MSME-1 & Late Fee Audit',
  },
};

export const SuiteAiSpecialistBanner: React.FC<SuiteAiSpecialistBannerProps> = ({
  suiteKind,
  clientCode,
  fy,
  currentUser,
}) => {
  const meta = SUITE_META[suiteKind];
  const canRunPrimary = isUserAuthorizedForAiDepartment(currentUser, meta.dept);
  const canRunNotice = meta.noticeDomain
    ? isUserAuthorizedForAiDepartment(currentUser, 'K_TAX_NOTICE')
    : false;

  const [busy, setBusy] = useState<'primary' | 'notice' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [deptAReport, setDeptAReport] = useState<DeptAIncomeTaxReport | null>(null);
  const [deptBReport, setDeptBReport] = useState<DeptBGstComplianceReport | null>(null);
  const [deptCReport, setDeptCReport] = useState<DeptCTdsTcsReport | null>(null);
  const [deptLReport, setDeptLReport] = useState<DeptLCorporateComplianceReport | null>(null);
  const [deptKReport, setDeptKReport] = useState<DeptKTaxNoticeReport | null>(null);
  const [activeTrace, setActiveTrace] = useState<CalculationTrace | null>(null);

  if (!canRunPrimary && !canRunNotice) {
    return null;
  }

  const effectiveClient = clientCode || 'GENERAL';

  const handleRunPrimary = async () => {
    setBusy('primary');
    setErrorMsg('');
    try {
      if (suiteKind === 'incometax') {
        const res = await runDeptAIncomeTaxApi({ clientCode: effectiveClient, fy });
        if (!res.success || !res.report) setErrorMsg(res.error || 'Income Tax AI analysis failed');
        else setDeptAReport(res.report);
      } else if (suiteKind === 'gst') {
        const res = await runDeptBGstApi({ clientCode: effectiveClient, fy });
        if (!res.success || !res.report) setErrorMsg(res.error || 'GST AI analysis failed');
        else setDeptBReport(res.report);
      } else if (suiteKind === 'tds') {
        const res = await runDeptCTdsTcsApi({ clientCode: effectiveClient, fy });
        if (!res.success || !res.report) setErrorMsg(res.error || 'TDS/TCS AI analysis failed');
        else setDeptCReport(res.report);
      } else {
        const res = await runDeptLCorporateApi({ clientCode: effectiveClient, fy });
        if (!res.success || !res.report) setErrorMsg(res.error || 'Corporate/MCA AI analysis failed');
        else setDeptLReport(res.report);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRunNotice = async () => {
    if (!meta.noticeDomain) return;
    setBusy('notice');
    setErrorMsg('');
    try {
      const res = await runDeptKTaxNoticeApi({
        clientCode: effectiveClient,
        fy,
        domain: meta.noticeDomain,
        generateDraftReply: true,
      });
      if (!res.success || !res.report) setErrorMsg(res.error || 'Notice AI analysis failed');
      else setDeptKReport(res.report);
    } finally {
      setBusy(null);
    }
  };

  const primaryTraces: CalculationTrace[] =
    deptAReport?.calculationTraces ||
    deptBReport?.calculationTraces ||
    deptCReport?.calculationTraces ||
    deptLReport?.calculationTraces ||
    [];

  const primaryExceptions =
    deptAReport?.exceptionsCreated ||
    deptBReport?.exceptionsCreated ||
    deptCReport?.exceptionsCreated ||
    deptLReport?.exceptionsCreated ||
    [];

  return (
    <div
      {...getAuraCardProps(1.2, -1.5, 1.001)}
      className="aura-suite-card bg-gradient-to-r from-[#f8fafc] via-white to-[#fffdf7] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-slate-200 dark:border-slate-800 border-l-4 border-l-[#0f2145] rounded-xl p-4 shadow-xs space-y-3"
    >
      <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0f2145] text-[#f5d061] flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
              <span>{meta.title}</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                {effectiveClient} · FY {fy}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {canRunPrimary && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleRunPrimary}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>{busy === 'primary' ? 'Examining...' : 'Run Specialist Audit'}</span>
            </button>
          )}
          {canRunNotice && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleRunNotice}
              className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>{busy === 'notice' ? 'Checking Notices...' : `Dept K · ${meta.noticeDomain} Notices`}</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Dept A Result Strip */}
      {deptAReport && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-500">Recommended Return</div>
              <div className="font-black text-[#0f2145] dark:text-white mt-0.5">
                {deptAReport.recommendedItr} · {deptAReport.recommendedRegime}
              </div>
              <div className="text-[10px] text-slate-500">{deptAReport.governingAct}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-500">Taxable Income</div>
              <div className="font-black text-slate-900 dark:text-white mt-0.5">
                ₹{deptAReport.headSummary.taxableIncome.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-emerald-700">
                Regime Savings: ₹{deptAReport.regimeComparison.regimeSavings.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-500">Active Regime Tax</div>
              <div className="font-black text-[#881337] dark:text-rose-400 mt-0.5">
                ₹{deptAReport.regimeComparison.activeRegimeTax.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-500">
                Net Payable: ₹{deptAReport.advanceTaxAndInterest.netPayableOrRefund.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-500">Sec 234A/B/C Int</div>
              <div className="font-black text-amber-700 mt-0.5">
                ₹{(deptAReport.advanceTaxAndInterest.sec234A + deptAReport.advanceTaxAndInterest.sec234B + deptAReport.advanceTaxAndInterest.sec234C).toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-500">
                Workpaper #{deptAReport.workingPaper.id.slice(-6)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dept B Result Strip */}
      {deptBReport && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">GSTR-1 vs 3B Var</div>
            <div className="font-black text-[#0f2145] dark:text-white mt-0.5">
              ₹{deptBReport.turnoverRecon.variance1vs3B.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-slate-500">
              GSTR-1 ₹{deptBReport.turnoverRecon.gstr1Taxable.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Excess ITC vs 2B</div>
            <div className="font-black text-[#881337] mt-0.5">
              ₹{deptBReport.itcRecon.excessOrIneligibleItc.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-slate-500">
              Missing in 2B: {deptBReport.itcRecon.missingIn2BCount}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Sec 17(5) Blocked</div>
            <div className="font-black text-amber-700 mt-0.5">{deptBReport.itcRecon.blockedSec17_5Count} Lines</div>
            <div className="text-[10px] text-slate-500">IRN Gen: {deptBReport.eInvoiceAndEwbSummary.irnGenerated}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">GSTR-9/9C Readiness</div>
            <div className="font-black text-emerald-700 mt-0.5">{deptBReport.gstr9ReadinessScorePct}%</div>
            <div className="text-[10px] text-slate-500">Workpaper #{deptBReport.workingPaper.id.slice(-6)}</div>
          </div>
        </div>
      )}

      {/* Dept C Result Strip */}
      {deptCReport && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Statements / Deductees</div>
            <div className="font-black text-[#0f2145] dark:text-white mt-0.5">
              {deptCReport.filingSummary.totalRecords} / {deptCReport.filingSummary.totalDeductees}
            </div>
            <div className="text-[10px] text-slate-500">
              TDS ₹{deptCReport.filingSummary.totalTdsDeducted.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Challan 281 Shortfall</div>
            <div className="font-black text-[#881337] mt-0.5">
              ₹{deptCReport.filingSummary.shortDeductionOrDeposit.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-slate-500">
              201 Int: ₹{deptCReport.interestAndLateFee.sec201InterestEstimate.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Sec 206AA Non-PAN</div>
            <div className="font-black text-amber-700 mt-0.5">
              {deptCReport.sec206AaMissingPanCount} Rows
            </div>
            <div className="text-[10px] text-slate-500">
              20% Floor: ₹{deptCReport.sec206AaAdditionalDemand.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Sec 234E Late Fee</div>
            <div className="font-black text-slate-900 dark:text-white mt-0.5">
              ₹{deptCReport.interestAndLateFee.sec234ELateFeeEstimate.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-slate-500">
              Delayed: {deptCReport.interestAndLateFee.delayedFilingsCount} Stmts
            </div>
          </div>
        </div>
      )}

      {/* Dept L Result Strip */}
      {deptLReport && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Active Corporate Tax</div>
            <div className="font-black text-[#0f2145] dark:text-white mt-0.5">
              ₹{deptLReport.taxAndMatEvaluation.finalTaxPayable.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-slate-500">{deptLReport.companyType}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">MAT (115JB) Triggered</div>
            <div className="font-black text-slate-900 dark:text-white mt-0.5">
              {deptLReport.taxAndMatEvaluation.matApplicable ? 'YES' : 'No (115BAA / Exempt)'}
            </div>
            <div className="text-[10px] text-emerald-700 truncate" title={deptLReport.taxAndMatEvaluation.optimalRegimeNote}>
              {deptLReport.taxAndMatEvaluation.optimalRegimeNote}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Pending Mandatory MCA</div>
            <div className="font-black text-[#881337] mt-0.5">
              {deptLReport.pendingMandatoryForms.length} Form(s)
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {deptLReport.pendingMandatoryForms.join(', ') || 'All filed'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500">Est. MCA Late Fees</div>
            <div className="font-black text-amber-700 mt-0.5">
              ₹{deptLReport.rocFilingsAudit.reduce((s, r) => s + r.estAdditionalFee, 0).toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-slate-500">Workpaper #{deptLReport.workingPaper.id.slice(-6)}</div>
          </div>
        </div>
      )}

      {/* Trace Buttons & Exceptions */}
      {(primaryTraces.length > 0 || primaryExceptions.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {primaryTraces.map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => setActiveTrace(tr)}
                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[#0f2145] dark:text-[#f5d061] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Calculator className="w-3 h-3" />
                <span>Why This Number? · {tr.metricKey}</span>
              </button>
            ))}
          </div>
          {primaryExceptions.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {primaryExceptions.length} Exception(s) staged for CA review
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Zero statutory discrepancies flagged
            </span>
          )}
        </div>
      )}

      {/* Dept K Notice Result */}
      {deptKReport && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-black text-[#881337] dark:text-rose-400 flex items-center gap-1.5">
              <Gavel className="w-3.5 h-3.5" />
              <span>
                Dept K · {deptKReport.domain} Notices ({deptKReport.noticesEvaluated.length}) · Total Demand ₹
                {deptKReport.totalDemandExposure.toLocaleString('en-IN')}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {deptKReport.savingClauseNote.slice(0, 90)}...
            </span>
          </div>
          {deptKReport.aiUnavailableNotice && (
            <div className="text-[11px] px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
              {deptKReport.aiUnavailableNotice}
            </div>
          )}
          {deptKReport.draftReplyPreview && (
            <div className="p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                  {deptKReport.draftReplyPreview.subjectLine}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-[10px] font-bold">
                  {deptKReport.draftReplyPreview.source}
                </span>
              </div>
              <pre className="text-[11px] whitespace-pre-wrap font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-700 max-h-72 overflow-auto">
                {deptKReport.draftReplyPreview.fullDraftText}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Calculation Trace Modal */}
      {activeTrace && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-xl w-full p-5 space-y-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
              <div>
                <div className="text-xs font-black text-[#0f2145] dark:text-[#f5d061]">
                  Deterministic Calculation Trace · {activeTrace.metricLabel}
                </div>
                <div className="text-[11px] text-slate-500">
                  {activeTrace.statutoryProvision} · Engine: {activeTrace.deterministicEngineRef}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTrace(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300">
              <strong>Formula:</strong> {activeTrace.formulaDescription}
            </div>
            <div className="space-y-1.5">
              {activeTrace.steps.map((s) => (
                <div
                  key={s.stepNumber}
                  className="p-2 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex justify-between gap-2"
                >
                  <div>
                    <div className="font-bold">
                      Step {s.stepNumber}: {s.label}
                    </div>
                    <div className="text-[11px] text-slate-500">{s.operation}</div>
                  </div>
                  <div className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">
                    {String(s.outputValue)}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <span className="inline-flex items-center gap-1 text-slate-500">
                <FileCheck2 className="w-3.5 h-3.5" /> Rule {activeTrace.ruleVersion}
              </span>
              <span className="font-black text-emerald-700">
                Final Value: {typeof activeTrace.finalValue === 'number' ? `₹${activeTrace.finalValue.toLocaleString('en-IN')}` : activeTrace.finalValue}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
