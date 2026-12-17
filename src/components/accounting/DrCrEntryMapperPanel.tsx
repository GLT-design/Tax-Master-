import React, { useMemo, useState } from 'react';
import {
  AppState,
  BankStatementLine,
  DrCrAllocationLine,
  DrCrEntryMapping,
  LedgerAccount,
} from '../../types';
import { fmtD, money, uid } from '../../utils/tds';
import {
  applyDrCrEntryMapping,
  postDrCrMappingToVoucher,
  unmapDrCrEntryMapping,
} from '../../utils/enterpriseAccountingEngine';
import { useUiFeedback } from '../UiFeedback';
import {
  ArrowLeftRight,
  CheckCircle2,
  History,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';

interface DrCrEntryMapperPanelProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  currentUser: string;
  ledgers: LedgerAccount[];
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

export const DrCrEntryMapperPanel: React.FC<DrCrEntryMapperPanelProps> = ({
  state,
  activeClient,
  activeFy,
  currentUser,
  ledgers,
  onMutateState,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const [selectedBankLineId, setSelectedBankLineId] = useState<string>('');
  const [mappingMode, setMappingMode] = useState<DrCrEntryMapping['mappingMode']>('1-to-1');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<
    Array<{ id: string; ledgerId: string; allocatedAmount: string; tdsSection: string; billRef: string; remarks: string }>
  >([
    {
      id: `al-${uid()}`,
      ledgerId: ledgers.find((l) => !l.isBankLedger)?.id || ledgers[0]?.id || '',
      allocatedAmount: '',
      tdsSection: '',
      billRef: '',
      remarks: '',
    },
  ]);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [counterBankLedgerId, setCounterBankLedgerId] = useState<string>(
    ledgers.find((l) => l.isBankLedger)?.id || ledgers[0]?.id || ''
  );

  // Batch Many-to-1 mode helper: allow multi-selecting bank lines for N-to-1 mapping
  const [batchSelectedLineIds, setBatchSelectedLineIds] = useState<string[]>([]);

  const clientBankLines = useMemo(
    () =>
      (state.bankStatementLines || []).filter(
        (b) =>
          (!activeClient || b.code === activeClient) &&
          b.fy === activeFy &&
          b.reviewStatus !== 'Rejected' &&
          !b.matchedVoucherId
      ),
    [state.bankStatementLines, activeClient, activeFy]
  );

  const clientMappings = useMemo(
    () =>
      (state.drCrMappings || []).filter(
        (m) => (!activeClient || m.code === activeClient) && m.fy === activeFy
      ),
    [state.drCrMappings, activeClient, activeFy]
  );

  const selectedLine: BankStatementLine | null = useMemo(
    () => clientBankLines.find((b) => b.id === selectedBankLineId) || clientBankLines[0] || null,
    [clientBankLines, selectedBankLineId]
  );

  const batchTotalAmount = useMemo(() => {
    if (mappingMode !== 'many-to-1' || batchSelectedLineIds.length === 0) return 0;
    return clientBankLines
      .filter((l) => batchSelectedLineIds.includes(l.id))
      .reduce((s, l) => s + (l.credit > 0 ? l.credit : l.debit), 0);
  }, [mappingMode, batchSelectedLineIds, clientBankLines]);

  const activeSourceAmount =
    mappingMode === 'many-to-1' && batchSelectedLineIds.length > 0
      ? Number(batchTotalAmount.toFixed(2))
      : selectedLine
      ? Number((selectedLine.credit > 0 ? selectedLine.credit : selectedLine.debit).toFixed(2))
      : 0;

  const activeSourceDirection: 'Debit' | 'Credit' =
    selectedLine && selectedLine.credit > 0 ? 'Credit' : 'Debit';

  const allocatedSum = allocations.reduce((s, a) => s + Math.max(0, Number(a.allocatedAmount || 0)), 0);
  const remainingUnmapped = Number((activeSourceAmount - allocatedSum).toFixed(2));

  const nonBankLedgers = useMemo(
    () => ledgers.filter((l) => !l.isBankLedger),
    [ledgers]
  );
  const bankCashLedgers = useMemo(
    () => ledgers.filter((l) => l.isBankLedger || /bank|cash/i.test(l.name)),
    [ledgers]
  );

  const handleLoadLineIntoEditor = (line: BankStatementLine) => {
    setSelectedBankLineId(line.id);
    const amt = line.credit > 0 ? line.credit : line.debit;
    const suggested =
      ledgers.find((l) => l.name.toLowerCase() === (line.suggestedLedger || '').toLowerCase()) ||
      nonBankLedgers[0] ||
      ledgers[0];
    setAllocations([
      {
        id: `al-${uid()}`,
        ledgerId: suggested?.id || '',
        allocatedAmount: String(amt),
        tdsSection: '',
        billRef: line.referenceNo || '',
        remarks: '',
      },
    ]);
  };

  const handleAddAllocationRow = () => {
    setAllocations((prev) => [
      ...prev,
      {
        id: `al-${uid()}`,
        ledgerId: nonBankLedgers[0]?.id || ledgers[0]?.id || '',
        allocatedAmount: remainingUnmapped > 0 ? String(remainingUnmapped) : '0',
        tdsSection: '',
        billRef: '',
        remarks: '',
      },
    ]);
  };

  const handleApplyMapping = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLine && batchSelectedLineIds.length === 0) {
      notify('Select a bank transaction line first', 'warning');
      return;
    }

    const mappedAllocations: DrCrAllocationLine[] = allocations
      .filter((a) => Number(a.allocatedAmount) > 0 && a.ledgerId)
      .map((a) => {
        const ldg = ledgers.find((l) => l.id === a.ledgerId);
        return {
          id: a.id,
          ledgerId: a.ledgerId,
          ledgerName: ldg?.name || 'Selected Ledger',
          drCr: activeSourceDirection === 'Credit' ? 'Cr' : 'Dr',
          allocatedAmount: Number(a.allocatedAmount),
          tdsSection: a.tdsSection.trim() || undefined,
          billRef: a.billRef.trim() || undefined,
          remarks: a.remarks.trim() || undefined,
        };
      });

    const sourceLineId =
      mappingMode === 'many-to-1' && batchSelectedLineIds.length > 0
        ? batchSelectedLineIds.join(',')
        : selectedLine!.id;
    const sourceDate = selectedLine?.txnDate || new Date().toISOString().slice(0, 10);
    const sourceNarration =
      mappingMode === 'many-to-1' && batchSelectedLineIds.length > 0
        ? `Batch N-to-1 (${batchSelectedLineIds.length} bank entries): ${clientBankLines
            .filter((l) => batchSelectedLineIds.includes(l.id))
            .map((l) => l.originalNarration || l.narration)
            .join(' + ')
            .slice(0, 140)}`
        : selectedLine!.originalNarration || selectedLine!.narration;

    const existingMapping = clientMappings.find((m) => m.sourceLineId === sourceLineId);

    const res = applyDrCrEntryMapping({
      existingMapping,
      clientCode: activeClient,
      fy: activeFy,
      sourceType: 'Bank Statement Line',
      sourceLineId,
      sourceDate,
      sourceNarration,
      totalAmount: activeSourceAmount,
      sourceDirection: activeSourceDirection,
      mappingMode,
      allocations: mappedAllocations,
      notes: notes.trim() || undefined,
      actor: currentUser,
    });

    if (!res.ok || !res.mapping) {
      notify('Mapping Validation Error', 'warning', res.error || 'Verify allocation amounts.');
      return;
    }

    onMutateState(
      (prev) => ({
        ...prev,
        drCrMappings: [
          res.mapping!,
          ...(prev.drCrMappings || []).filter((m) => m.id !== res.mapping!.id),
        ],
      }),
      `Dr/Cr ${mappingMode} mapping saved for ${sourceLineId} by ${currentUser}`
    );
    notify(
      `Dr/Cr Mapping Saved (${res.mapping.status})`,
      'success',
      `Allocated ${money(res.mapping.allocatedAmount)} · Remaining ${money(res.mapping.remainingAmount)}`
    );
    setBatchSelectedLineIds([]);
  };

  const handleUnmap = async (mapping: DrCrEntryMapping) => {
    const ok = await confirmAction({
      title: 'Unmap Debit/Credit Allocation?',
      message: `Clear all ledger allocations for "${mapping.sourceNarration}"? Immutable history will retain the unmapping audit record.`,
      confirmLabel: 'Unmap',
      danger: true,
    });
    if (!ok) return;

    const updated = unmapDrCrEntryMapping(mapping, currentUser, 'Cleared in Dr/Cr Entry Mapper');
    onMutateState(
      (prev) => ({
        ...prev,
        drCrMappings: (prev.drCrMappings || []).map((m) => (m.id === mapping.id ? updated : m)),
      }),
      `Unmapped Dr/Cr entry ${mapping.id}`
    );
    notify('Mapping Cleared with Audit History', 'info');
  };

  const handlePostVoucher = (mapping: DrCrEntryMapping) => {
    const counter =
      ledgers.find((l) => l.id === counterBankLedgerId) ||
      bankCashLedgers[0] || { id: `ldg-${activeClient}-bank`, name: 'Primary Bank Account' };

    const res = postDrCrMappingToVoucher({
      mapping,
      counterBankOrCashLedger: { id: counter.id, name: counter.name },
      actor: currentUser,
    });

    if (!res.ok || !res.voucher || !res.updatedMapping) {
      notify('Cannot Post Mapping', 'warning', res.error || 'Ensure 100% allocation before posting.');
      return;
    }

    const lineIds = mapping.sourceLineId.split(',').filter(Boolean);
    onMutateState(
      (prev) => ({
        ...prev,
        accountingVouchers: [res.voucher!, ...(prev.accountingVouchers || [])],
        drCrMappings: (prev.drCrMappings || []).map((m) =>
          m.id === mapping.id ? res.updatedMapping! : m
        ),
        bankStatementLines: (prev.bankStatementLines || []).map((b) =>
          lineIds.includes(b.id)
            ? {
                ...b,
                reviewStatus: 'Posted to Books',
                classificationStatus: 'Manually Approved',
                reconStatus: 'Manual Match',
                reconStatus14: 'Manually Reconciled',
                matchedVoucherId: res.voucher!.id,
                linkedBookVoucherIds: [res.voucher!.id],
              }
            : b
        ),
      }),
      `Posted balanced voucher ${res.voucher.voucherNo} from Dr/Cr Entry Mapper`
    );
    notify('Balanced Voucher Posted to Books', 'success', `${res.voucher.voucherNo} · ${money(res.voucher.totalDebit)}`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
            Debit / Credit Entry Mapper · 1-to-1, Split 1-to-Many, Batch Many-to-1 & Partial Allocations
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Enforces strict mathematical guardrails (allocated sum cannot exceed transaction amount), tracks remaining unmapped balances, and logs immutable audit history.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 whitespace-nowrap">Bank/Cash Counter Ledger:</span>
          <select
            value={counterBankLedgerId}
            onChange={(e) => setCounterBankLedgerId(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            {bankCashLedgers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
            {bankCashLedgers.length === 0 && <option value="">Primary Bank Account</option>}
          </select>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Pending Unposted Bank Lines */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Unposted Statement Entries ({clientBankLines.length})
            </div>
            {mappingMode === 'many-to-1' && (
              <span className="text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                Selected batch: {batchSelectedLineIds.length} ({money(batchTotalAmount)})
              </span>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {clientBankLines.map((line) => {
              const isSelected = selectedLine?.id === line.id;
              const amt = line.credit > 0 ? line.credit : line.debit;
              const isBatchChecked = batchSelectedLineIds.includes(line.id);
              return (
                <div
                  key={line.id}
                  onClick={() => handleLoadLineIntoEditor(line)}
                  className={`p-2.5 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#0f2145]/5 dark:bg-slate-800/80'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {mappingMode === 'many-to-1' && (
                        <input
                          type="checkbox"
                          checked={isBatchChecked}
                          onChange={(ev) => {
                            ev.stopPropagation();
                            setBatchSelectedLineIds((prev) =>
                              ev.target.checked
                                ? [...prev, line.id]
                                : prev.filter((id) => id !== line.id)
                            );
                          }}
                          onClick={(ev) => ev.stopPropagation()}
                          className="mt-0.5"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-slate-500">
                          {fmtD(line.txnDate)} · {line.credit > 0 ? 'Credit (Receipt)' : 'Debit (Payment)'}
                        </div>
                        <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                          {line.originalNarration || line.narration}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums font-bold shrink-0 ${
                        line.credit > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {money(amt)}
                    </div>
                  </div>
                </div>
              );
            })}
            {clientBankLines.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                All active bank statement entries are already matched or posted.
              </div>
            )}
          </div>
        </div>

        {/* Right: Dr/Cr Split Allocation Editor */}
        <form
          onSubmit={handleApplyMapping}
          className="xl:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Mapping Workbench
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-200 mt-0.5">
                {selectedLine
                  ? `${fmtD(selectedLine.txnDate)} · ${selectedLine.originalNarration || selectedLine.narration}`
                  : 'Select a bank line on the left'}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['1-to-1', '1-to-many', 'many-to-1', 'Partial'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setMappingMode(mode)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                    mappingMode === mode
                      ? 'bg-[#0f2145] text-white border-[#0f2145]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Source Amount ({activeSourceDirection})</div>
              <div className="text-sm font-mono tabular-nums font-bold mt-0.5">{money(activeSourceAmount)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Allocated Total</div>
              <div
                className={`text-sm font-mono tabular-nums font-bold mt-0.5 ${
                  allocatedSum > activeSourceAmount + 0.01
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {money(allocatedSum)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Remaining Unmapped</div>
              <div
                className={`text-sm font-mono tabular-nums font-bold mt-0.5 ${
                  Math.abs(remainingUnmapped) <= 0.01
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : remainingUnmapped < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {money(remainingUnmapped)}
              </div>
            </div>
          </div>

          {/* Allocation Rows */}
          <div className="space-y-2">
            {allocations.map((row, idx) => (
              <div
                key={row.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs bg-slate-50/70 dark:bg-slate-950/40 p-2 rounded-lg border border-slate-200 dark:border-slate-800"
              >
                <div className="md:col-span-5">
                  <select
                    value={row.ledgerId}
                    onChange={(e) =>
                      setAllocations((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, ledgerId: e.target.value } : p))
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {ledgers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Amount"
                    value={row.allocatedAmount}
                    onChange={(e) =>
                      setAllocations((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, allocatedAmount: e.target.value } : p))
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums text-right"
                  />
                </div>
                <div className="md:col-span-3">
                  <input
                    placeholder="Bill Ref / TDS (opt)"
                    value={row.billRef}
                    onChange={(e) =>
                      setAllocations((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, billRef: e.target.value } : p))
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="md:col-span-1 text-right">
                  {allocations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setAllocations((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                      aria-label="Remove allocation line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleAddAllocationRow}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Split / Add Ledger Row
              </button>
              <input
                placeholder="Mapping / Reviewer Notes (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
              <button
                type="submit"
                disabled={activeSourceAmount <= 0}
                className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Save Mapping
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Saved Dr/Cr Mappings Register with History & Voucher Posting */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Saved Dr/Cr Mappings &amp; Audit History ({clientMappings.length})
          </h4>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400">
              <th className="p-2.5">Date</th>
              <th className="p-2.5">Source Narration</th>
              <th className="p-2.5">Mode</th>
              <th className="p-2.5 text-right">Total</th>
              <th className="p-2.5 text-right">Allocated</th>
              <th className="p-2.5 text-right">Remaining</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {clientMappings.map((m) => (
              <React.Fragment key={m.id}>
                <tr className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="p-2.5 font-mono whitespace-nowrap">{fmtD(m.sourceDate)}</td>
                  <td className="p-2.5 max-w-xs">
                    <div className="font-medium truncate">{m.sourceNarration}</div>
                    <div className="text-[10.5px] text-slate-500">
                      {m.allocations.map((a) => `${a.ledgerName} (${money(a.allocatedAmount)})`).join(' · ') || 'No active allocations'}
                    </div>
                  </td>
                  <td className="p-2.5 whitespace-nowrap">{m.mappingMode}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{money(m.totalAmount)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums font-bold">{money(m.allocatedAmount)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {money(m.remainingAmount)}
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold ${
                        m.status === 'Posted' || m.status === 'Fully Mapped'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                          : m.status === 'Partially Mapped'
                          ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          : 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="p-2.5 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryId(expandedHistoryId === m.id ? null : m.id)}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3 h-3" /> History ({m.history.length})
                    </button>
                    {m.status !== 'Posted' && m.status !== 'Unmapped' && (
                      <button
                        type="button"
                        onClick={() => handleUnmap(m)}
                        className="px-2 py-1 rounded border border-rose-300 text-rose-700 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Unmap
                      </button>
                    )}
                    {m.status === 'Fully Mapped' && (
                      <button
                        type="button"
                        onClick={() => handlePostVoucher(m)}
                        className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" /> Post Voucher
                      </button>
                    )}
                    {m.status === 'Posted' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Posted
                      </span>
                    )}
                  </td>
                </tr>
                {expandedHistoryId === m.id && (
                  <tr className="bg-slate-50/80 dark:bg-slate-950/60">
                    <td colSpan={8} className="p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Immutable Mapping Audit Trail
                      </div>
                      <div className="space-y-1">
                        {m.history.map((h) => (
                          <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-b border-slate-200/70 dark:border-slate-800 pb-1">
                            <span>
                              <strong>{h.action}</strong> — {h.detail}
                            </span>
                            <span className="font-mono text-slate-500">
                              {h.actor} · {new Date(h.timestamp).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {clientMappings.length === 0 && (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  No Dr/Cr mappings created yet for {activeClient}. Select a bank transaction above to start.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
