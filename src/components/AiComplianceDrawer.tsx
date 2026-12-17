import React, { useEffect, useState } from 'react';
import { AppState, AppUser } from '../types';
import {
  aiAskComplianceAssistant,
  aiAuditAnomalies,
  fetchAiServiceStatus,
} from '../utils/sync';
import { useUiFeedback } from './UiFeedback';
import { AiWorkforceCommandCenter } from './ai/AiWorkforceCommandCenter';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { todayISO } from '../utils/tds';

interface AiComplianceDrawerProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
}

const STARTER_PROMPTS = [
  'Check MSME Sec 43B(h) 45-day disallowance rules & Schedule III disclosure impact.',
  'Compare Old vs New Tax Regime u/s 115BAC for FY 2025-26 & TY 2026-27.',
  'Explain GST ITC reversal rules (Rule 36(4) / 37 / 42) & 2B mismatch handling.',
  'Summarize TDS Sec 194J / 194C / 194Q threshold & Act 1961 to Act 2025 mapping.',
];

export const AiComplianceDrawer: React.FC<AiComplianceDrawerProps> = ({
  open,
  onClose,
  state,
  currentUser = null,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const [tab, setTab] = useState<'workforce' | 'qa' | 'audit'>('workforce');
  const [aiStatus, setAiStatus] = useState<{ available: boolean; model: string; message: string } | null>(null);

  const [question, setQuestion] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaResponse, setQaResponse] = useState<{
    answer: string;
    disclaimer?: string;
  } | null>(null);

  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState<{
    riskScoreLabel: 'Low' | 'Moderate' | 'Elevated';
    summary: string;
    findings: Array<{
      severity: 'High' | 'Medium' | 'Low';
      title: string;
      recommendation: string;
    }>;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    fetchAiServiceStatus().then((s) =>
      setAiStatus({
        available: s.configured,
        model: s.model,
        message: s.configured ? 'Configured on server' : 'GEMINI_API_KEY not configured on server',
      })
    );
  }, [open]);

  if (!open) return null;

  const activeSuite = state.ui.suite || 'welcome';
  const fy = state.ui.fy || '2025-26';

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q) return;
    if (promptText) setQuestion(promptText);
    setQaLoading(true);
    const res = await aiAskComplianceAssistant({
      clientCode: state.ui.client || undefined,
      question: q,
      activeSuite,
      fy,
      contextSummary: JSON.stringify({
        yearMode: state.ui.yearMode || 'fy',
        clientsCount: (state.clients || []).length,
        tdsRecordsFy: (state.records || []).filter((r) => r.fy === fy).length,
        gstReturnsFy: (state.gstReturns || []).filter((g) => g.fy === fy).length,
        itrFilingsFy: (state.itrFilings || []).filter((i) => i.fy === fy).length,
        accountingVouchersFy: (state.accountingVouchers || []).filter((v) => v.fy === fy).length,
        bankAccountsCount: (state.bankAccounts || []).length,
        unreconciledBankLines: (state.bankStatementLines || []).filter((b) => b.reconStatus === 'Unmatched').length,
      }),
    });
    setQaLoading(false);
    if (!res.success || !res.answer) {
      notify(res.error || 'AI Assistant could not respond.', 'warning');
      return;
    }
    setQaResponse({ answer: res.answer, disclaimer: res.disclaimer });
  };

  const handleRunAudit = async () => {
    setAuditLoading(true);
    const fyRecords = (state.records || []).filter((r) => r.fy === fy);
    const fyGst = (state.gstReturns || []).filter((g) => g.fy === fy);
    const fyRecon = (state.gstRecon || []).filter((r) => r.fy === fy);
    const fyItr = (state.itrFilings || []).filter((i) => i.fy === fy);
    const fyVouchers = (state.accountingVouchers || []).filter((v) => v.fy === fy);
    const fyMsme = (state.msmeEntries || []).filter((m) => m.fy === fy);
    const today = todayISO();

    const snapshot = {
      fy,
      tdsSummary: {
        total: fyRecords.length,
        overdue: fyRecords.filter((r) => r.status === 'Pending' || r.status === 'Not Started').length,
        highLateFeeCount: fyRecords.filter(
          (r) => Number(r.x?.fee || r.x?.lateFee234e || 0) > 0 || Number(r.x?.challanInt || 0) > 0
        ).length,
      },
      gstSummary: {
        returnsTotal: fyGst.length,
        notFiled: fyGst.filter((g) => g.status !== 'Filed' && g.status !== 'Nil Filed').length,
        reconMismatches: fyRecon.filter((r) => r.status !== 'Matched').length,
      },
      incomeTaxSummary: {
        itrCount: fyItr.length,
        pendingVerification: fyItr.filter((i) => !['e-Verified', 'Processed u/s 143(1)'].includes(i.status)).length,
        openNotices: (state.itNotices || []).filter((n) => n.status !== 'Closed / Dropped').length,
      },
      accountingAndBanking: {
        vouchersTotal: fyVouchers.length,
        unbalancedVouchers: fyVouchers.filter((v) => Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)) > 0.01).length,
        unmatchedBankLines: (state.bankStatementLines || []).filter((l) => l.reconStatus === 'Unmatched').length,
        msmeOverdueRisks: fyMsme.filter((m) => m.dueDate && (m.paymentDate || today) > m.dueDate).length,
      },
    };

    const res = await aiAuditAnomalies({
      clientCode: state.ui.client || undefined,
      suite: activeSuite,
      fy,
      snapshotJson: JSON.stringify(snapshot),
    });
    setAuditLoading(false);
    if (!res.success || !res.summary) {
      notify(res.error || 'AI Anomaly Audit failed.', 'warning');
      return;
    }
    setAuditResult({
      riskScoreLabel: res.riskScoreLabel || 'Moderate',
      summary: res.summary,
      findings: res.findings || [],
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex justify-end">
      <div
        className={`w-full ${
          tab === 'workforce' ? 'max-w-4xl' : 'max-w-xl'
        } bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col transition-all`}
      >
        {/* Top bar */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0f2145] text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-[#d4af37]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">AI Compliance Assistant</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {aiStatus
                  ? aiStatus.available
                    ? `Server AI Ready · ${aiStatus.model}`
                    : 'Server AI Offline (GEMINI_API_KEY not configured)'
                  : 'Checking server AI status...'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close AI Compliance Assistant"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Human-in-the-loop disclaimer */}
        <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <span>
            <strong>Assistive Guidance Only:</strong> Human CA/tax professional review is required before filing returns, posting accounting journals, or sending notice replies. No raw PAN/TAN/account numbers are transmitted.
          </span>
        </div>

        {/* Segmented Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 bg-slate-50 dark:bg-slate-950/40">
          <button
            onClick={() => setTab('workforce')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'workforce'
                ? 'bg-[#0f2145] text-[#f5d061]'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>CA360 AI Workforce</span>
          </button>
          <button
            onClick={() => setTab('qa')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition whitespace-nowrap ${
              tab === 'qa'
                ? 'bg-[#0f2145] text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Statutory Q&amp;A
          </button>
          <button
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition whitespace-nowrap ${
              tab === 'audit'
                ? 'bg-[#0f2145] text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Cross-Suite Anomaly Audit
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 p-5 space-y-4 text-xs">
          {tab === 'workforce' && (
            <AiWorkforceCommandCenter
              state={state}
              currentUser={currentUser}
              onMutateState={onMutateState}
              onNotify={(msg, type) => notify(msg, type)}
            />
          )}

          {tab === 'qa' && (
            <>
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Quick Compliance Prompts (FY {fy})
                </div>
                <div className="flex flex-col gap-1.5">
                  {STARTER_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => void handleAsk(p)}
                      disabled={qaLoading}
                      className="text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-[#0f2145] dark:hover:border-[#d4af37] hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer font-medium text-slate-700 dark:text-slate-200"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAsk();
                }}
                className="space-y-2"
              >
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Ask Statutory, Tax, GST, Accounting or Bank Recon Question
                </label>
                <div className="flex gap-2">
                  <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g. How to treat Sec 194C sub-contractor threshold in TY 2026-27?"
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0f2145]"
                  />
                  <button
                    type="submit"
                    disabled={qaLoading || !question.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] disabled:opacity-50 text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {qaLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>Ask</span>
                  </button>
                </div>
              </form>

              {qaResponse && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
                  <div className="font-bold text-[#0f2145] dark:text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>Compliance Guidance (FY {fy})</span>
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {qaResponse.answer}
                  </p>
                  {qaResponse.disclaimer && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-[11px] text-amber-900 dark:text-amber-200">
                      {qaResponse.disclaimer}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'audit' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50 dark:bg-slate-950/60 space-y-3">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-slate-100">
                    Scan Active FY ({fy}) Across All Suites
                  </h3>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                    Analyzes aggregate compliance counts across TDS/TCS, GST 2B Recon, ITR verification, Unbalanced Vouchers, Unmatched Bank Lines, and MSME Sec 43B(h) overdue risks.
                  </p>
                </div>
                <button
                  onClick={() => void handleRunAudit()}
                  disabled={auditLoading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {auditLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#d4af37]" />}
                  <span>{auditLoading ? 'Scanning Workspace Anomalies...' : 'Run AI Cross-Suite Anomaly Audit'}</span>
                </button>
              </div>

              {auditResult && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 dark:text-slate-100">Executive Summary</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                        Risk: {auditResult.riskScoreLabel}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{auditResult.summary}</p>
                  </div>

                  {auditResult.findings.map((f, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-slate-100">{f.title}</span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                            f.severity === 'High'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-slate-300'
                              : f.severity === 'Medium'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {f.severity}
                        </span>
                      </div>
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-start gap-1.5 pt-0.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>Recommendation: {f.recommendation}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
