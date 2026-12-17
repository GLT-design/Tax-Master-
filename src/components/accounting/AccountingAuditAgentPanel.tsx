import React, { useMemo, useState } from 'react';
import {
  AccountGroup,
  AccountingAuditFinding,
  AccountingAuditIssueClass,
  AccountingVoucher,
  AppState,
  BankStatementLine,
  LedgerAccount,
} from '../../types';
import { money } from '../../utils/tds';
import {
  approveAuditFindingProposedJv,
  runAccounting14IssueAudit,
} from '../../utils/enterpriseAccountingEngine';
import { useUiFeedback } from '../UiFeedback';
import { AlertTriangle, CheckCircle2, Play, ShieldAlert, XCircle } from 'lucide-react';

interface AccountingAuditAgentPanelProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  currentUser: string;
  vouchers: AccountingVoucher[];
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  bankLines: BankStatementLine[];
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

const ALL_14_CLASSES: AccountingAuditIssueClass[] = [
  'Duplicate Transaction',
  'Unbalanced Entry',
  'Unmapped Ledger',
  'Suspense Balance',
  'Negative Cash / Bank Balance',
  'Duplicate Vendor Bill',
  'Missing GST Classification',
  'Missing TDS Deduction',
  'Personal Expense Mix',
  'Wrong Accounting Group',
  'Fixed Asset Expensed',
  'Bank Statement vs Ledger Mismatch',
  'MSME 43B(h) Overdue Payable',
  'Sec 40A(3) Cash Threshold',
];

export const AccountingAuditAgentPanel: React.FC<AccountingAuditAgentPanelProps> = ({
  state,
  activeClient,
  activeFy,
  currentUser,
  vouchers,
  ledgers,
  groups,
  bankLines,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const [severityFilter, setSeverityFilter] = useState<'All' | AccountingAuditFinding['severity']>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | AccountingAuditFinding['approvalStatus']>('All');

  const clientFindings = useMemo(
    () =>
      (state.accountingAuditFindings || []).filter(
        (f) => (!activeClient || f.code === activeClient) && f.fy === activeFy
      ),
    [state.accountingAuditFindings, activeClient, activeFy]
  );

  const filteredFindings = useMemo(
    () =>
      clientFindings.filter(
        (f) =>
          (severityFilter === 'All' || f.severity === severityFilter) &&
          (statusFilter === 'All' || f.approvalStatus === statusFilter)
      ),
    [clientFindings, severityFilter, statusFilter]
  );

  const handleRunAudit = () => {
    const newFindings = runAccounting14IssueAudit({
      clientCode: activeClient,
      fy: activeFy,
      vouchers,
      ledgers,
      groups,
      bankLines,
      existingFindings: clientFindings,
    });
    onMutateState(
      (prev) => ({
        ...prev,
        accountingAuditFindings: [
          ...newFindings,
          ...(prev.accountingAuditFindings || []).filter(
            (f) => !(f.code === activeClient && f.fy === activeFy)
          ),
        ],
      }),
      `Ran 14-Class Accounting Audit Agent for ${activeClient} (${newFindings.length} findings)`
    );
    notify(
      '14-Issue Accounting Audit Complete',
      newFindings.length === 0 ? 'success' : 'info',
      `${newFindings.length} finding(s) scanned across ${activeClient} books`
    );
  };

  const handleApproveAndPostJv = (finding: AccountingAuditFinding) => {
    const res = approveAuditFindingProposedJv({
      finding,
      reviewerName: currentUser,
    });
    if (!res.ok || !res.voucher || !res.updatedFinding) {
      notify('Cannot Post Audit JV', 'warning', res.error || 'No balanced proposed JV available.');
      return;
    }

    onMutateState(
      (prev) => ({
        ...prev,
        accountingVouchers: [res.voucher!, ...(prev.accountingVouchers || [])],
        accountingAuditFindings: (prev.accountingAuditFindings || []).map((f) =>
          f.id === finding.id ? res.updatedFinding! : f
        ),
        bankStatementLines: (prev.bankStatementLines || []).map((b) =>
          b.id === finding.sourceRef
            ? {
                ...b,
                reviewStatus: 'Posted to Books',
                classificationStatus: 'Manually Approved',
                reconStatus: b.debit > 0 ? 'Bank Charge Posted' : 'Manual Match',
                reconStatus14: 'Manually Reconciled',
                matchedVoucherId: res.voucher!.id,
              }
            : b
        ),
      }),
      `Approved & posted Audit JV ${res.voucher.voucherNo} for ${finding.issueClass}`
    );
    notify('Audit Adjustment JV Posted', 'success', `${res.voucher.voucherNo} · ${money(res.voucher.totalDebit)}`);
  };

  const handleDismiss = (finding: AccountingAuditFinding) => {
    onMutateState(
      (prev) => ({
        ...prev,
        accountingAuditFindings: (prev.accountingAuditFindings || []).map((f) =>
          f.id === finding.id
            ? {
                ...f,
                approvalStatus: 'Dismissed',
                reviewer: currentUser,
                resolvedAt: new Date().toISOString(),
              }
            : f
        ),
      }),
      `Dismissed audit finding ${finding.title}`
    );
    notify('Finding Dismissed', 'info');
  };

  const handleAssignStaff = (finding: AccountingAuditFinding, staff: string) => {
    onMutateState((prev) => ({
      ...prev,
      accountingAuditFindings: (prev.accountingAuditFindings || []).map((f) =>
        f.id === finding.id ? { ...f, assignedStaff: staff } : f
      ),
    }));
  };

  const openCount = clientFindings.filter(
    (f) => f.approvalStatus === 'Open' || f.approvalStatus === 'Proposed JV Ready'
  ).length;
  const totalImpact = clientFindings
    .filter((f) => f.approvalStatus !== 'Dismissed')
    .reduce((s, f) => s + (f.estimatedImpactInr || 0), 0);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
            14-Class AI Accounting &amp; Statutory Audit Agent ({activeClient} · FY {activeFy})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Continuously inspects 14 statutory &amp; double-entry risk classes and generates balanced Proposed Adjustment JVs — never auto-posted without CA signoff.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunAudit}
          className="px-4 py-2 rounded-lg bg-[#0f2145] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#091326] cursor-pointer whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5" /> Run 14-Class Audit Scan
        </button>
      </div>

      {/* 14 Issue Class Coverage Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
        {ALL_14_CLASSES.map((cls) => {
          const count = clientFindings.filter(
            (f) => f.issueClass === cls && f.approvalStatus !== 'Dismissed' && f.approvalStatus !== 'Approved & Posted'
          ).length;
          return (
            <div
              key={cls}
              className={`p-2.5 rounded-lg border ${
                count > 0
                  ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 truncate" title={cls}>
                {cls}
              </div>
              <div
                className={`font-mono tabular-nums text-sm font-bold mt-1 ${
                  count > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {count}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Info">Info</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="All">All Approval Statuses</option>
            <option value="Open">Open</option>
            <option value="Proposed JV Ready">Proposed JV Ready</option>
            <option value="Approved & Posted">Approved &amp; Posted</option>
            <option value="Dismissed">Dismissed</option>
          </select>
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
          Open: <strong>{openCount}</strong> · Exposure Tracked: <strong>{money(totalImpact)}</strong>
        </div>
      </div>

      {/* Findings List */}
      <div className="space-y-3">
        {filteredFindings.map((f) => (
          <div
            key={f.id}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${
                      f.severity === 'Critical'
                        ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                        : f.severity === 'High'
                        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                        : 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800'
                    }`}
                  >
                    {f.severity}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{f.issueClass}</span>
                  <span className="font-mono text-[11px] text-slate-500">Ref: {f.sourceRef}</span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{f.title}</div>
                <div className="text-slate-600 dark:text-slate-300">{f.reason}</div>
                <div className="text-emerald-800 dark:text-emerald-300 font-medium">
                  Suggested Action: {f.suggestedCorrection}
                </div>
              </div>

              <div className="text-right space-y-1 shrink-0">
                <div className="font-mono tabular-nums font-bold text-sm">{money(f.estimatedImpactInr)}</div>
                <div className="text-[11px] font-semibold text-slate-500">{f.approvalStatus}</div>
              </div>
            </div>

            {f.proposedJournalLines && f.proposedJournalLines.length > 0 && (
              <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-1">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                  Proposed Adjustment JV ({f.proposedVoucherType || 'Adjustment'})
                </div>
                {f.proposedJournalLines.map((ln) => (
                  <div key={ln.id} className="flex justify-between font-mono text-[11px]">
                    <span>
                      {ln.drCr} · {ln.ledgerName}
                    </span>
                    <span className="tabular-nums font-bold">{money(ln.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">Assign Staff:</span>
                <input
                  placeholder="Staff Name"
                  value={f.assignedStaff || ''}
                  onChange={(e) => handleAssignStaff(f, e.target.value)}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] w-36"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {f.approvalStatus !== 'Approved & Posted' && f.approvalStatus !== 'Dismissed' && (
                  <>
                    {f.proposedJournalLines && f.proposedJournalLines.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => handleApproveAndPostJv(f)}
                        className="px-3 py-1 rounded-lg bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Post JV
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDismiss(f)}
                      className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Dismiss
                    </button>
                  </>
                )}
                {f.approvalStatus === 'Approved & Posted' && (
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Posted by {f.reviewer || currentUser}
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
        {filteredFindings.length === 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
            <AlertTriangle className="w-5 h-5 mx-auto mb-2 text-slate-400" />
            Click <strong>Run 14-Class Audit Scan</strong> to inspect vouchers, ledgers, MSME 43B(h), GST/TDS, and bank lines for anomalies.
          </div>
        )}
      </div>
    </div>
  );
};
