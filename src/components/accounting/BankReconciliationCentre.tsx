import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  AccountingVoucher,
  AppState,
  BankAccountRecord,
  BankReconciliationStatus14,
  BankStatementLine,
  LedgerAccount,
} from '../../types';
import { fmtD, money, todayISO } from '../../utils/tds';
import {
  buildApprovedBankAdjustmentVoucher,
  buildBankReconciliationSnapshot,
  EnterpriseReconRow,
  runEnterpriseBankReconciliation,
} from '../../utils/enterpriseAccountingEngine';
import { useUiFeedback } from '../UiFeedback';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';

interface BankReconciliationCentreProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  activeBank: BankAccountRecord | null;
  currentUser: string;
  ledgers: LedgerAccount[];
  clientVouchers: AccountingVoucher[];
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

const ALL_14_STATUSES: BankReconciliationStatus14[] = [
  'Matched (Exact)',
  'Matched (Tolerance)',
  'Matched (Split / Multi-Entry)',
  'Suggested Match (Review Required)',
  'Partially Matched',
  'Unmatched (Bank Only)',
  'Unmatched (Books Only)',
  'Timing Difference (Cheque Issued, Not Cleared)',
  'Timing Difference (Deposit in Transit)',
  'Bank Charges (Auto-Entry Pending)',
  'Interest / Dividend (Auto-Entry Pending)',
  'Reversal / Dishonour',
  'Duplicate Flagged',
  'Manually Reconciled',
];

function statusStyle(st: BankReconciliationStatus14): string {
  if (
    st === 'Matched (Exact)' ||
    st === 'Matched (Tolerance)' ||
    st === 'Matched (Split / Multi-Entry)' ||
    st === 'Manually Reconciled'
  ) {
    return 'text-emerald-700 dark:text-emerald-400';
  }
  if (
    st === 'Suggested Match (Review Required)' ||
    st === 'Partially Matched' ||
    st === 'Bank Charges (Auto-Entry Pending)' ||
    st === 'Interest / Dividend (Auto-Entry Pending)'
  ) {
    return 'text-amber-700 dark:text-amber-400';
  }
  if (st.startsWith('Timing Difference')) {
    return 'text-sky-700 dark:text-sky-400';
  }
  return 'text-rose-700 dark:text-rose-400';
}

export const BankReconciliationCentre: React.FC<BankReconciliationCentreProps> = ({
  state,
  activeClient,
  activeFy,
  activeBank,
  currentUser,
  ledgers,
  clientVouchers,
  onMutateState,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const [toleranceDays, setToleranceDays] = useState<number>(5);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(60);
  const [drillRow, setDrillRow] = useState<EnterpriseReconRow | null>(null);
  const [manualVoucherPick, setManualVoucherPick] = useState<string>('');
  const [autoLedgerPick, setAutoLedgerPick] = useState<Record<string, string>>({});

  const reconResult = useMemo(() => {
    if (!activeBank) return null;
    return runEnterpriseBankReconciliation({
      bankLines: state.bankStatementLines || [],
      vouchers: state.accountingVouchers || [],
      bankAccount: activeBank,
      clientCode: activeClient,
      fy: activeFy,
      toleranceDays,
    });
  }, [state.bankStatementLines, state.accountingVouchers, activeBank, activeClient, activeFy, toleranceDays]);

  const filteredRows = useMemo(() => {
    if (!reconResult) return [];
    const q = searchQuery.trim().toLowerCase();
    return reconResult.rows.filter((r) => {
      if (statusFilter !== 'All' && r.reconStatus14 !== statusFilter) return false;
      if (!q) return true;
      return (
        r.bankNarration.toLowerCase().includes(q) ||
        r.bookNarration.toLowerCase().includes(q) ||
        r.referenceNo.toLowerCase().includes(q) ||
        r.suggestedLedger.toLowerCase().includes(q)
      );
    });
  }, [reconResult, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = useMemo(
    () => filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRows, safePage, pageSize]
  );

  const clientSnapshots = useMemo(
    () =>
      (state.bankReconciliationSnapshots || []).filter(
        (s) => s.code === activeClient && s.fy === activeFy && (!activeBank || s.bankAccountId === activeBank.id)
      ),
    [state.bankReconciliationSnapshots, activeClient, activeFy, activeBank]
  );

  const handleRunAndPersistRecon = () => {
    if (!activeBank || !reconResult) {
      notify('Select a Bank Account first', 'warning');
      return;
    }
    onMutateState(
      (prev) => ({
        ...prev,
        bankStatementLines: reconResult.updatedBankLines,
        bankAccounts: (prev.bankAccounts || []).map((b) =>
          b.id === activeBank.id ? { ...b, lastReconDate: todayISO() } : b
        ),
      }),
      `Ran 10-Level Auto-Reconciliation (±${toleranceDays}d) for ${activeBank.bankName}`
    );
    notify(
      '10-Level Reconciliation Completed',
      'success',
      `Matched ${
        reconResult.countsByStatus['Matched (Exact)'] +
        reconResult.countsByStatus['Matched (Tolerance)'] +
        reconResult.countsByStatus['Matched (Split / Multi-Entry)'] +
        reconResult.countsByStatus['Manually Reconciled']
      } item(s). Variance: ${money(reconResult.reconciliationDifference)}`
    );
  };

  const handleApproveAutoJv = async (bankLine: BankStatementLine) => {
    if (!activeBank) return;
    const pickedLedger =
      autoLedgerPick[bankLine.id] ||
      bankLine.suggestedLedger ||
      (bankLine.credit > 0 ? 'Bank Interest Income' : 'Bank Charges & Processing Fees');
    const amt = bankLine.credit > 0 ? bankLine.credit : bankLine.debit;
    const isReceipt = bankLine.credit > 0;

    const ok = await confirmAction({
      title: `Approve & Post ${isReceipt ? 'Interest Receipt' : 'Bank Charges'} Voucher (${money(amt)})?`,
      message: `${
        isReceipt
          ? `Dr ${activeBank.bankName} ${money(amt)} / Cr ${pickedLedger} ${money(amt)}`
          : `Dr ${pickedLedger} ${money(amt)} / Cr ${activeBank.bankName} ${money(amt)}`
      }. Original narration will remain unchanged.`,
      confirmLabel: 'Approve & Post JV',
    });
    if (!ok) return;

    const { voucher, updatedBankLine } = buildApprovedBankAdjustmentVoucher({
      bankLine,
      bankAccount: activeBank,
      ledgers,
      counterLedgerIdOrName: pickedLedger,
      approverName: currentUser,
    });

    onMutateState(
      (prev) => ({
        ...prev,
        accountingVouchers: [voucher, ...(prev.accountingVouchers || [])],
        bankStatementLines: (prev.bankStatementLines || []).map((l) =>
          l.id === bankLine.id ? updatedBankLine : l
        ),
        bankAccounts: (prev.bankAccounts || []).map((b) =>
          b.id === activeBank.id ? { ...b, lastReconDate: todayISO() } : b
        ),
      }),
      `Approved & posted BRS adjustment voucher ${voucher.voucherNo} (${money(amt)})`
    );
    notify('Adjustment JV Posted & Line Reconciled', 'success', `${voucher.voucherNo} · ${money(amt)}`);
  };

  const handleSaveManualLink = (bankLineId: string, voucherId: string) => {
    if (!voucherId) return;
    const vch = clientVouchers.find((v) => v.id === voucherId);
    onMutateState(
      (prev) => ({
        ...prev,
        bankStatementLines: (prev.bankStatementLines || []).map((l) =>
          l.id === bankLineId
            ? {
                ...l,
                matchedVoucherId: voucherId,
                linkedBookVoucherIds: [voucherId],
                reconStatus: 'Manual Match',
                reconStatus14: 'Manually Reconciled',
                matchTier: 'Matched',
                matchConfidencePct: 100,
                matchExplanation: `Manually linked to ${vch?.voucherNo || voucherId} by ${currentUser}`,
                reviewerName: currentUser,
                varianceAmount: 0,
              }
            : l
        ),
      }),
      `Manually reconciled bank line with voucher ${vch?.voucherNo || voucherId}`
    );
    setDrillRow(null);
    setManualVoucherPick('');
    notify('Line Manually Reconciled', 'success', vch?.voucherNo || voucherId);
  };

  const handleUnlinkRecon = (bankLineId: string) => {
    onMutateState(
      (prev) => ({
        ...prev,
        bankStatementLines: (prev.bankStatementLines || []).map((l) =>
          l.id === bankLineId
            ? {
                ...l,
                matchedVoucherId: undefined,
                linkedBookVoucherIds: [],
                reconStatus: 'Unmatched',
                reconStatus14: 'Unmatched (Bank Only)',
                matchTier: 'Unmatched',
                matchConfidencePct: 0,
                matchExplanation: `Unlinked by ${currentUser}`,
                reviewerName: currentUser,
              }
            : l
        ),
      }),
      'Unlinked bank reconciliation match'
    );
    setDrillRow(null);
    notify('Reconciliation Match Removed', 'info');
  };

  const handleSaveSnapshot = () => {
    if (!activeBank || !reconResult) return;
    const snap = buildBankReconciliationSnapshot({
      clientCode: activeClient,
      fy: activeFy,
      bankAccount: activeBank,
      toleranceDays,
      recon: reconResult,
      preparedBy: currentUser,
      reviewedBy: currentUser,
      notes: `Formal BRS Snapshot (${reconResult.rows.length} line items)`,
    });
    onMutateState(
      (prev) => ({
        ...prev,
        bankReconciliationSnapshots: [snap, ...(prev.bankReconciliationSnapshots || [])],
      }),
      `Saved Bank Reconciliation Snapshot for ${activeBank.bankName} (Diff ${money(snap.reconciliationDifference)})`
    );
    notify('BRS Snapshot Saved', 'success', `As on ${fmtD(snap.asOnDate)} · Diff ${money(snap.reconciliationDifference)}`);
  };

  const handleExportExcel = () => {
    if (!activeBank || !reconResult) return;
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      ['FORMAL BANK RECONCILIATION STATEMENT (BRS)', '', ''],
      ['Client Code', activeClient, 'FY ' + activeFy],
      ['Bank Account', `${activeBank.bankName} (${activeBank.ifscCode})`, activeBank.accountNumber],
      ['Date Tolerance', `±${toleranceDays} days`, `As On ${todayISO()}`],
      ['', '', ''],
      ['1. Balance as per Books Bank Ledger', '', reconResult.bookBalance],
      ['2. Add: Cheques Issued / Payments Not Yet Cleared in Bank', '', reconResult.addUnpresentedCheques],
      ['3. Add: Direct Credits / Bank Interest Absent in Books', '', reconResult.addDirectBankCredits],
      ['4. Less: Deposits in Transit (Book Receipts Pending Bank Credit)', '', -reconResult.lessDepositsInTransit],
      ['5. Less: Unrecorded Bank Charges / Debits Absent in Books', '', -reconResult.lessUnrecordedBankCharges],
      ['6. Computed Adjusted Balance as per Bank Statement', '', reconResult.computedAdjustedBankBalance],
      ['7. Actual Closing Balance as per Bank Statement', '', reconResult.statementClosingBalance],
      ['8. Unexplained BRS Difference', '', reconResult.reconciliationDifference],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Formal BRS');

    const detailRows = reconResult.rows.map((r) => ({
      Date: r.date,
      'Bank Narration': r.bankNarration,
      'Book Narration': r.bookNarration,
      'Reference No': r.referenceNo,
      'Bank Debit': r.bankDebit,
      'Bank Credit': r.bankCredit,
      'Book Debit': r.bookDebit,
      'Book Credit': r.bookCredit,
      Difference: r.difference,
      'Confidence %': r.matchConfidencePct,
      Status: r.reconStatus14,
      'Suggested Ledger': r.suggestedLedger,
      'Proposed JV': r.suggestedJvNote,
      Reviewer: r.reviewerName,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Line Comparison');
    XLSX.writeFile(wb, `BRS_Enterprise_${activeClient}_${activeBank.bankName.replace(/\s+/g, '_')}.xlsx`);
    notify('Exported 2-Sheet Enterprise BRS Excel', 'success');
  };

  const handleExportPdf = () => {
    if (!activeBank || !reconResult) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(13);
    doc.text(`Formal Bank Reconciliation Statement — ${activeBank.bankName} (${activeClient} · FY ${activeFy})`, 36, 40);
    doc.setFontSize(9);
    doc.text(
      `Book Balance: ${reconResult.bookBalance.toFixed(2)} | +Unpresented Chq: ${reconResult.addUnpresentedCheques.toFixed(2)} | +Direct Credits: ${reconResult.addDirectBankCredits.toFixed(2)} | -In Transit: ${reconResult.lessDepositsInTransit.toFixed(2)} | -Bank Charges: ${reconResult.lessUnrecordedBankCharges.toFixed(2)} = Adjusted: ${reconResult.computedAdjustedBankBalance.toFixed(2)} vs Bank: ${reconResult.statementClosingBalance.toFixed(2)}`,
      36,
      58
    );

    let y = 84;
    doc.setFontSize(8);
    doc.text('Date | Status | Bank Narration | Ref | Bank Dr/Cr | Book Dr/Cr | Diff', 36, y);
    y += 14;
    reconResult.rows.slice(0, 42).forEach((r) => {
      if (y > 545) {
        doc.addPage();
        y = 40;
      }
      const bAmt = r.bankCredit > 0 ? `+${r.bankCredit.toFixed(2)}` : r.bankDebit > 0 ? `-${r.bankDebit.toFixed(2)}` : '0';
      const bkAmt = r.bookDebit > 0 ? `+${r.bookDebit.toFixed(2)}` : r.bookCredit > 0 ? `-${r.bookCredit.toFixed(2)}` : '0';
      doc.text(
        `${r.date} | ${r.reconStatus14.slice(0, 26)} | ${r.bankNarration.slice(0, 40)} | ${r.referenceNo.slice(0, 14)} | ${bAmt} | ${bkAmt} | ${r.difference.toFixed(2)}`,
        36,
        y
      );
      y += 13;
    });
    doc.save(`BRS_Statement_${activeClient}.pdf`);
    notify('Exported Formal BRS PDF', 'success');
  };

  if (!activeBank || !reconResult) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
        Select or upload a bank statement for a bank account to launch the Line-Item Bank Reconciliation Centre.
      </div>
    );
  }

  const matchedTotal =
    reconResult.countsByStatus['Matched (Exact)'] +
    reconResult.countsByStatus['Matched (Tolerance)'] +
    reconResult.countsByStatus['Matched (Split / Multi-Entry)'] +
    reconResult.countsByStatus['Manually Reconciled'];

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Automatic Line-Item Bank Reconciliation Centre
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activeBank.bankName} · FY {activeFy} · 10-Level Deterministic Matching &amp; Formal Book-to-Bank BRS
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>Date Tolerance</span>
            <select
              value={toleranceDays}
              onChange={(e) => setToleranceDays(Number(e.target.value))}
              className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
            >
              <option value={0}>±0 Days (Exact)</option>
              <option value={2}>±2 Days</option>
              <option value={5}>±5 Days</option>
              <option value={7}>±7 Days</option>
              <option value={15}>±15 Days</option>
            </select>
          </label>
          <button
            type="button"
            onClick={handleRunAndPersistRecon}
            className="px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#1e3a8a] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Run 10-Level Recon
          </button>
          <button
            type="button"
            onClick={handleSaveSnapshot}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <History className="w-3.5 h-3.5" /> Save Snapshot
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* KPI Strip (Single-Elevation Hairline Grid) */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Book Bank Balance</div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
            {money(reconResult.bookBalance)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Statement Closing</div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-slate-900 dark:text-white">
            {money(reconResult.statementClosingBalance)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Matched / Split</div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-emerald-700 dark:text-emerald-400">
            {matchedTotal} · {reconResult.countsByStatus['Matched (Split / Multi-Entry)']} split
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Pending Auto-JVs</div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-amber-700 dark:text-amber-400">
            {reconResult.proposedBankAdjustmentLines.length} item(s)
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">BRS Variance</div>
          <div
            className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
              Math.abs(reconResult.reconciliationDifference) <= 1
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {money(reconResult.reconciliationDifference)}
          </div>
        </div>
      </div>

      {/* Part 5.1: Approval-Gated Auto Voucher Creation Queue (Bank Charges / Interest) */}
      {reconResult.proposedBankAdjustmentLines.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Approval-Gated Bank Charges &amp; Interest Adjustment Queue ({reconResult.proposedBankAdjustmentLines.length})
              </h4>
              <p className="text-[11px] text-slate-500">
                Review original bank narration and proposed Dr/Cr impact. Nothing is posted until an authorised reviewer approves.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Original Bank Narration</th>
                  <th className="p-2.5 text-right">Amount</th>
                  <th className="p-2.5">Counter Ledger</th>
                  <th className="p-2.5">Proposed Voucher Preview</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {reconResult.proposedBankAdjustmentLines.map((ln) => {
                  const amt = ln.credit > 0 ? ln.credit : ln.debit;
                  const defaultTarget =
                    autoLedgerPick[ln.id] ||
                    ln.suggestedLedger ||
                    (ln.credit > 0 ? 'Bank Interest Income' : 'Bank Charges & Processing Fees');
                  return (
                    <tr key={ln.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="p-2.5 font-mono tabular-nums whitespace-nowrap">{fmtD(ln.txnDate)}</td>
                      <td className="p-2.5 max-w-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-100">{ln.originalNarration || ln.narration}</div>
                        <div className="text-[11px] text-slate-500">{ln.reconStatus14}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold">{money(amt)}</td>
                      <td className="p-2.5">
                        <select
                          value={defaultTarget}
                          onChange={(e) => setAutoLedgerPick((p) => ({ ...p, [ln.id]: e.target.value }))}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs max-w-[210px]"
                        >
                          <option value="Bank Charges & Processing Fees">Bank Charges &amp; Processing Fees</option>
                          <option value="Bank Interest Income">Bank Interest Income</option>
                          {ledgers.map((l) => (
                            <option key={l.id} value={l.name}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5 text-[11px] font-mono">
                        {ln.credit > 0
                          ? `Dr ${activeBank.bankName} / Cr ${defaultTarget}`
                          : `Dr ${defaultTarget} / Cr ${activeBank.bankName}`}
                      </td>
                      <td className="p-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleApproveAutoJv(ln)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Post
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 14-Column Line-Item Comparison Filter & Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search narration, ref, ledger..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-60"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="All">All 14 Reconciliation Statuses ({reconResult.rows.length})</option>
              {ALL_14_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st} ({reconResult.countsByStatus[st] || 0})
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500">
            Showing {(safePage - 1) * pageSize + (visibleRows.length ? 1 : 0)}–{(safePage - 1) * pageSize + visibleRows.length} of {filteredRows.length} rows
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                <th className="p-2 whitespace-nowrap">Date</th>
                <th className="p-2">Bank Narration</th>
                <th className="p-2">Book Narration</th>
                <th className="p-2">Ref No.</th>
                <th className="p-2 text-right whitespace-nowrap">Bank Dr</th>
                <th className="p-2 text-right whitespace-nowrap">Bank Cr</th>
                <th className="p-2 text-right whitespace-nowrap">Book Dr</th>
                <th className="p-2 text-right whitespace-nowrap">Book Cr</th>
                <th className="p-2 text-right whitespace-nowrap">Diff</th>
                <th className="p-2 text-right whitespace-nowrap">Conf %</th>
                <th className="p-2 whitespace-nowrap">Recon Status</th>
                <th className="p-2">Suggested Ledger</th>
                <th className="p-2">Proposed JV</th>
                <th className="p-2">Reviewer</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => {
                    setDrillRow(row);
                    setManualVoucherPick(row.voucherId || '');
                  }}
                  className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="p-2 font-mono tabular-nums whitespace-nowrap">{fmtD(row.date)}</td>
                  <td className="p-2 max-w-[200px] truncate" title={row.bankNarration}>
                    {row.bankNarration}
                  </td>
                  <td className="p-2 max-w-[200px] truncate text-slate-600 dark:text-slate-300" title={row.bookNarration}>
                    {row.bookNarration}
                  </td>
                  <td className="p-2 font-mono whitespace-nowrap">{row.referenceNo}</td>
                  <td className="p-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    {row.bankDebit > 0 ? money(row.bankDebit) : '—'}
                  </td>
                  <td className="p-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {row.bankCredit > 0 ? money(row.bankCredit) : '—'}
                  </td>
                  <td className="p-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {row.bookDebit > 0 ? money(row.bookDebit) : '—'}
                  </td>
                  <td className="p-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    {row.bookCredit > 0 ? money(row.bookCredit) : '—'}
                  </td>
                  <td
                    className={`p-2 text-right font-mono tabular-nums font-bold ${
                      Math.abs(row.difference) <= 1 ? 'text-slate-400' : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {money(row.difference)}
                  </td>
                  <td className="p-2 text-right font-mono tabular-nums">
                    {row.matchConfidencePct > 0 ? `${row.matchConfidencePct}%` : '—'}
                  </td>
                  <td className={`p-2 font-semibold whitespace-nowrap ${statusStyle(row.reconStatus14)}`}>
                    {row.reconStatus14}
                  </td>
                  <td className="p-2 max-w-[140px] truncate">{row.suggestedLedger}</td>
                  <td className="p-2 max-w-[160px] truncate text-slate-500" title={row.suggestedJvNote}>
                    {row.suggestedJvNote}
                  </td>
                  <td className="p-2 whitespace-nowrap">{row.reviewerName}</td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={14} className="p-6 text-center text-slate-500">
                    No reconciliation rows match the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="font-mono tabular-nums">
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

      {/* Formal Book <-> Bank BRS Summary & Historical Snapshots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between pb-1 border-b border-slate-200 dark:border-slate-800">
            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Formal BRS Equation (Books Bank Ledger → Bank Statement)
            </span>
            <span className="font-mono text-[11px] text-slate-500">No Double-Counting</span>
          </div>
          <div className="flex justify-between py-1">
            <span>Balance as per Books (Bank Ledger)</span>
            <span className="font-mono tabular-nums font-semibold">{money(reconResult.bookBalance)}</span>
          </div>
          <div className="flex justify-between py-1 text-emerald-700 dark:text-emerald-400">
            <span>Add: Cheques Issued / Payments Not Yet Cleared</span>
            <span className="font-mono tabular-nums">+ {money(reconResult.addUnpresentedCheques)}</span>
          </div>
          <div className="flex justify-between py-1 text-emerald-700 dark:text-emerald-400">
            <span>Add: Direct Credits &amp; Interest Not Yet in Books</span>
            <span className="font-mono tabular-nums">+ {money(reconResult.addDirectBankCredits)}</span>
          </div>
          <div className="flex justify-between py-1 text-rose-700 dark:text-rose-400">
            <span>Less: Deposits in Transit (Book Receipts Pending Credit)</span>
            <span className="font-mono tabular-nums">- {money(reconResult.lessDepositsInTransit)}</span>
          </div>
          <div className="flex justify-between py-1 text-rose-700 dark:text-rose-400">
            <span>Less: Unrecorded Bank Charges &amp; Direct Debits</span>
            <span className="font-mono tabular-nums">- {money(reconResult.lessUnrecordedBankCharges)}</span>
          </div>
          <div className="flex justify-between py-2 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 font-bold">
            <span>Adjusted Bank Balance (Computed)</span>
            <span className="font-mono tabular-nums">{money(reconResult.computedAdjustedBankBalance)}</span>
          </div>
          <div className="flex justify-between py-1 font-semibold">
            <span>Statement Closing Balance (Per Bank)</span>
            <span className="font-mono tabular-nums">{money(reconResult.statementClosingBalance)}</span>
          </div>
          <div className="flex justify-between py-1.5 border-t border-slate-200 dark:border-slate-800 font-bold">
            <span>Reconciliation Variance</span>
            <span
              className={`font-mono tabular-nums ${
                Math.abs(reconResult.reconciliationDifference) <= 1
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {Math.abs(reconResult.reconciliationDifference) <= 1
                ? 'Reconciled (₹0.00 Variance)'
                : money(reconResult.reconciliationDifference)}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
          <div className="font-bold text-slate-900 dark:text-white pb-1 border-b border-slate-200 dark:border-slate-800">
            Saved Historical BRS Snapshots ({clientSnapshots.length})
          </div>
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {clientSnapshots.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-800"
              >
                <div>
                  <div className="font-semibold">
                    {fmtD(s.asOnDate)} · {s.bankName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Matched {s.matchedCount} · Split {s.splitMatchedCount} · Unmatched Bank {s.unmatchedBankCount} · Prepared by {s.preparedBy}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold">{money(s.statementClosingBalance)}</div>
                  <div className="text-[11px] text-slate-500">Diff {money(s.reconciliationDifference)}</div>
                </div>
              </div>
            ))}
            {clientSnapshots.length === 0 && (
              <div className="py-6 text-center text-slate-500">
                Click "Save Snapshot" to retain historical BRS records for audit trail.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Line-Item Drill-Down & Manual Reconciliation Modal */}
      {drillRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Eye className="w-4 h-4" /> Reconciliation Line Drill-Down
                </h4>
                <p className="text-xs text-slate-500">
                  {fmtD(drillRow.date)} · {drillRow.reconStatus14}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillRow(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-bold text-slate-700 dark:text-slate-200">Bank Statement Side</div>
                <div>Narration: <span className="font-medium">{drillRow.bankNarration}</span></div>
                <div>Ref / UTR: <span className="font-mono">{drillRow.referenceNo}</span></div>
                <div className="font-mono tabular-nums">
                  Dr {money(drillRow.bankDebit)} · Cr {money(drillRow.bankCredit)}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-bold text-slate-700 dark:text-slate-200">Books Ledger Side</div>
                <div>Voucher: <span className="font-medium">{drillRow.bookNarration}</span></div>
                <div>Match Reason: <span className="text-slate-600 dark:text-slate-300">{drillRow.matchExplanation}</span></div>
                <div className="font-mono tabular-nums">
                  Dr {money(drillRow.bookDebit)} · Cr {money(drillRow.bookCredit)}
                </div>
              </div>
            </div>

            {drillRow.bankLineId && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <label className="block font-semibold">Manual Match / Override Voucher Link</label>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={manualVoucherPick}
                    onChange={(e) => setManualVoucherPick(e.target.value)}
                    className="flex-1 min-w-[240px] px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  >
                    <option value="">-- Select Book Voucher to Reconcile --</option>
                    {clientVouchers.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.voucherNo} · {fmtD(v.voucherDate)} · {money(v.totalDebit)} · {v.narration.slice(0, 40)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!manualVoucherPick}
                    onClick={() => drillRow.bankLineId && handleSaveManualLink(drillRow.bankLineId, manualVoucherPick)}
                    className="px-3.5 py-2 rounded-lg bg-[#0f2145] text-white font-semibold disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" /> Confirm Match
                  </button>
                  {drillRow.linkedVoucherIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => drillRow.bankLineId && handleUnlinkRecon(drillRow.bankLineId)}
                      className="px-3 py-2 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Unlink
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
