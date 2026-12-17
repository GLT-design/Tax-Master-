import React, { useMemo, useState } from 'react';
import { AccountingCompletionMeta, AppState } from '../../types';
import { computeAccountingCompletionSummary } from '../../utils/enterpriseAccountingEngine';
import { useUiFeedback } from '../UiFeedback';
import { CheckCircle2, ClipboardCheck, ShieldCheck } from 'lucide-react';

interface AccountingCompletionPanelProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  currentUser: string;
  trialBalancedApproved: boolean;
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNavigateTab: (tab: string) => void;
}

export const AccountingCompletionPanel: React.FC<AccountingCompletionPanelProps> = ({
  state,
  activeClient,
  activeFy,
  currentUser,
  trialBalancedApproved,
  onMutateState,
  onNavigateTab,
}) => {
  const { notify } = useUiFeedback();
  const summary = useMemo(
    () =>
      computeAccountingCompletionSummary({
        state,
        clientCode: activeClient,
        fy: activeFy,
        trialBalancedApproved,
      }),
    [state, activeClient, activeFy, trialBalancedApproved]
  );

  const clientObj = (state.clients || []).find((c) => c.code === activeClient);
  const existing = summary.completionMeta;

  const [form, setForm] = useState<{
    entityBusinessNature: AccountingCompletionMeta['entityBusinessNature'];
    enableInventory: boolean;
    fiscalYearStart: string;
    fiscalYearEnd: string;
    preparerStaff: string;
    reviewerCa: string;
    signoffStatus: AccountingCompletionMeta['signoffStatus'];
    notes: string;
  }>({
    entityBusinessNature: existing?.entityBusinessNature || 'Service / Professional',
    enableInventory: existing?.enableInventory ?? false,
    fiscalYearStart: existing?.fiscalYearStart || `${activeFy.slice(0, 4)}-04-01`,
    fiscalYearEnd: existing?.fiscalYearEnd || `20${activeFy.slice(5, 7)}-03-31`,
    preparerStaff: existing?.preparerStaff || currentUser,
    reviewerCa: existing?.reviewerCa || 'Principal CA',
    signoffStatus: existing?.signoffStatus || 'In Progress',
    notes: existing?.notes || '',
  });

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const record: AccountingCompletionMeta = {
      id: existing?.id || `acm-${activeClient}-${activeFy}`,
      code: activeClient,
      fy: activeFy,
      clientSetupComplete: true,
      entityBusinessNature: form.entityBusinessNature,
      enableInventory:
        form.enableInventory ||
        form.entityBusinessNature === 'Trading / Retail' ||
        form.entityBusinessNature === 'Manufacturing',
      fiscalYearStart: form.fiscalYearStart,
      fiscalYearEnd: form.fiscalYearEnd,
      preparerStaff: form.preparerStaff.trim(),
      reviewerCa: form.reviewerCa.trim(),
      signoffStatus: form.signoffStatus,
      signedAt: form.signoffStatus === 'Finalized & Locked' ? new Date().toISOString() : existing?.signedAt,
      updatedAt: new Date().toISOString(),
      notes: form.notes.trim(),
    };
    onMutateState(
      (prev) => ({
        ...prev,
        accountingCompletionMetas: [
          record,
          ...(prev.accountingCompletionMetas || []).filter(
            (m) => !(m.code === activeClient && m.fy === activeFy)
          ),
        ],
      }),
      `Saved Client Accounting Setup & Completion Signoff for ${activeClient} (FY ${activeFy})`
    );
    notify('Client Accounting Setup Saved', 'success', `${record.entityBusinessNature} · ${record.signoffStatus}`);
  };

  const completionRows: Array<{ label: string; value: string; status: string; targetTab: string }> = [
    {
      label: 'Bank Statements Received & Processed',
      value: `${summary.bankStatementsProcessed} / ${summary.bankStatementsReceived} batch(es) · ${summary.bankTxnsTotal} lines`,
      status: summary.bankTxnsTotal > 0 ? 'Processed' : 'Pending Upload',
      targetTab: 'uploader',
    },
    {
      label: 'Bank Reconciliation Progress',
      value: `${summary.reconciliationPct}% (${summary.reconciledCount} matched · ${summary.unmatchedBankCount} unmatched)`,
      status: summary.unmatchedBankCount === 0 && summary.bankTxnsTotal > 0 ? 'Complete' : 'Action Required',
      targetTab: 'statements',
    },
    {
      label: 'Ledger Auto-Classification & Unmapped Entries',
      value: `${summary.ledgerMappingPendingCount} pending / unmapped`,
      status: summary.ledgerMappingPendingCount === 0 ? 'Cleared' : 'Review Pending',
      targetTab: 'ledger_mapping',
    },
    {
      label: 'Sales, Purchase & Journal Vouchers (Draft Queue)',
      value: `Sales ${summary.salesVouchersPending} · Purchase ${summary.purchaseVouchersPending} · JV ${summary.journalVouchersPending}`,
      status:
        summary.salesVouchersPending + summary.purchaseVouchersPending + summary.journalVouchersPending === 0
          ? 'All Approved'
          : 'Drafts Pending Approval',
      targetTab: 'vouchers',
    },
    {
      label: 'Pending Invoice Proposals (OCR → Voucher)',
      value: `${summary.invoiceProposalsPending} proposal(s) awaiting approval`,
      status: summary.invoiceProposalsPending === 0 ? 'Cleared' : 'Pending CA Approval',
      targetTab: 'uploader',
    },
    {
      label: 'Trial Balance (Approved-Only Basis)',
      value: summary.trialBalancedApproved ? 'Dr = Cr Balanced' : 'Out of Balance / Empty',
      status: summary.trialBalancedApproved ? 'Balanced' : 'Check Needed',
      targetTab: 'statements',
    },
    {
      label: '14-Class AI Accounting Audit Findings',
      value: `${summary.openAuditFindings} open finding(s)`,
      status: summary.openAuditFindings === 0 ? 'Clean Audit' : 'Exceptions Open',
      targetTab: 'ai_agent',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
            Client Accounting Completion Dashboard &amp; Setup
          </h3>
          <p className="text-xs text-slate-500">
            {clientObj?.name || activeClient} · PAN {clientObj?.pan || 'NA'} · FY {activeFy} · Tracks staff preparation &amp; CA reviewer signoff.
          </p>
        </div>
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Status: <span className="font-mono">{existing?.signoffStatus || form.signoffStatus}</span>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] text-slate-500">Statements Processed</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
            {summary.bankStatementsProcessed} / {summary.bankStatementsReceived}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] text-slate-500">Recon Completion</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-emerald-700 dark:text-emerald-400">
            {summary.reconciliationPct}%
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] text-slate-500">Mapping Pending</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-amber-700 dark:text-amber-400">
            {summary.ledgerMappingPendingCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] text-slate-500">Open Audit Issues</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5 text-rose-700 dark:text-rose-400">
            {summary.openAuditFindings}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Completion Tracker Table */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            CA Practice Readiness Matrix (Client {activeClient} · FY {activeFy})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                  <th className="p-2.5">Accounting Stage</th>
                  <th className="p-2.5">Live Practice Metric</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5 text-right">Go</th>
                </tr>
              </thead>
              <tbody>
                {completionRows.map((row) => (
                  <tr key={row.label} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="p-2.5 font-medium">{row.label}</td>
                    <td className="p-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">{row.value}</td>
                    <td className="p-2.5 font-semibold">
                      <span
                        className={
                          row.status.includes('Pending') || row.status.includes('Required') || row.status.includes('Open') || row.status.includes('Check')
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigateTab(row.targetTab)}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Client Accounting Setup & Conditional Inventory */}
        <form onSubmit={handleSaveMeta} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
            Client Accounting Profile &amp; Signoff
          </div>
          <div>
            <label className="block font-semibold mb-1">Entity Business Nature</label>
            <select
              value={form.entityBusinessNature}
              onChange={(e) => {
                const val = e.target.value as AccountingCompletionMeta['entityBusinessNature'];
                setForm((p) => ({
                  ...p,
                  entityBusinessNature: val,
                  enableInventory: val === 'Trading / Retail' || val === 'Manufacturing' ? true : p.enableInventory,
                }));
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="Service / Professional">Service / Professional (No Inventory)</option>
              <option value="Trading / Retail">Trading / Retail (Inventory Enabled)</option>
              <option value="Manufacturing">Manufacturing (Inventory Enabled)</option>
              <option value="Trust / NPO">Trust / NPO (Income &amp; Expenditure)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer py-1">
            <input
              type="checkbox"
              checked={form.enableInventory}
              onChange={(e) => setForm((p) => ({ ...p, enableInventory: e.target.checked }))}
            />
            <span>Enable Stock / Inventory Register (FIFO / Weighted Avg)</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold mb-1">Period Start</label>
              <input
                type="date"
                value={form.fiscalYearStart}
                onChange={(e) => setForm((p) => ({ ...p, fiscalYearStart: e.target.value }))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Period End</label>
              <input
                type="date"
                value={form.fiscalYearEnd}
                onChange={(e) => setForm((p) => ({ ...p, fiscalYearEnd: e.target.value }))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold mb-1">Prepared By (Staff)</label>
              <input
                value={form.preparerStaff}
                onChange={(e) => setForm((p) => ({ ...p, preparerStaff: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Reviewer CA</label>
              <input
                value={form.reviewerCa}
                onChange={(e) => setForm((p) => ({ ...p, reviewerCa: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Signoff Status</label>
            <select
              value={form.signoffStatus}
              onChange={(e) => setForm((p) => ({ ...p, signoffStatus: e.target.value as any }))}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="In Progress">In Progress</option>
              <option value="Ready for Review">Ready for Review</option>
              <option value="Finalized & Locked">Finalized &amp; Locked</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-[#0f2145] hover:bg-[#1e3a8a] text-white font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Save Client Setup &amp; Signoff
          </button>
        </form>
      </div>
    </div>
  );
};
