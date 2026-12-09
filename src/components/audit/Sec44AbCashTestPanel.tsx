import React, { useMemo, useState } from 'react';
import {
  CashTestLineItem,
  computeSec44Ab5PctCashTest,
} from '../../utils/statutoryCalculators';
import { getAuraCardProps } from '../../utils/aura3d';
import { AlertTriangle, CheckCircle2, Plus, Printer, Scale, Trash2 } from 'lucide-react';

interface Sec44AbCashTestPanelProps {
  clientName: string;
  fy: string;
  initialTurnover?: number;
}

const DEFAULT_RECEIPTS: CashTestLineItem[] = [
  { id: 'rec-1', label: 'Sales / Gross Turnover Receipts', cashAmount: 1850000, nonCashAmount: 49500000 },
  { id: 'rec-2', label: 'Capital Introduced & Loans Received', cashAmount: 0, nonCashAmount: 2500000 },
  { id: 'rec-3', label: 'Advances / Other Receipts', cashAmount: 120000, nonCashAmount: 1400000 },
];

const DEFAULT_PAYMENTS: CashTestLineItem[] = [
  { id: 'pay-1', label: 'Purchases & Direct Expenses', cashAmount: 950000, nonCashAmount: 36800000 },
  { id: 'pay-2', label: 'Salaries, Rent & Overheads', cashAmount: 420000, nonCashAmount: 6500000 },
  { id: 'pay-3', label: 'Capital Expenditure & Loan Repayments', cashAmount: 0, nonCashAmount: 3800000 },
];

export const Sec44AbCashTestPanel: React.FC<Sec44AbCashTestPanelProps> = ({
  clientName,
  fy,
  initialTurnover = 51350000,
}) => {
  const [turnover, setTurnover] = useState<number>(initialTurnover);
  const [thresholdPct, setThresholdPct] = useState<number>(5);
  const [receipts, setReceipts] = useState<CashTestLineItem[]>(DEFAULT_RECEIPTS);
  const [payments, setPayments] = useState<CashTestLineItem[]>(DEFAULT_PAYMENTS);

  const result = useMemo(
    () =>
      computeSec44Ab5PctCashTest({
        turnover,
        thresholdPct,
        receipts,
        payments,
      }),
    [turnover, thresholdPct, receipts, payments]
  );

  const updateRow = (
    setter: React.Dispatch<React.SetStateAction<CashTestLineItem[]>>,
    id: string,
    field: keyof CashTestLineItem,
    value: string
  ) => {
    setter((prev) =>
      prev.map((row) =>
        row.id === id
          ? { ...row, [field]: field === 'label' ? value : Math.max(0, Number(value) || 0) }
          : row
      )
    );
  };

  return (
    <div className="aura-stage space-y-4">
      {/* Header & Top Parameters */}
      <div
        {...getAuraCardProps(2.5, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0f2145] p-5 shadow-xs space-y-4"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
              Sec 44AB(a) Proviso — 5% Cash Transaction Test ({clientName} · FY {fy})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dual-condition verification for ₹10 Crore vs ₹1 Crore statutory tax audit threshold (IT Act 1961 Sec 44AB(a) / IT Act 2025 Sec 63).
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" /> Print Workpaper
          </button>
        </div>

        <div className="aura-card-content grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Gross Turnover / Sales (₹)</span>
            <input
              type="number"
              min={0}
              value={turnover}
              onChange={(e) => setTurnover(Math.max(0, Number(e.target.value) || 0))}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Statutory Cash Limit (%)</span>
            <input
              type="number"
              min={0.1}
              max={100}
              step={0.5}
              value={thresholdPct}
              onChange={(e) => setThresholdPct(Math.max(0.1, Number(e.target.value) || 5))}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold"
            />
          </label>
          <div
            className={`p-3 rounded-lg border flex flex-col justify-center ${
              result.auditRequired
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 text-rose-900 dark:text-rose-200'
                : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="text-[11px] font-bold uppercase">Applicable Threshold</div>
            <div className="text-lg font-black font-mono tabular-nums">
              ₹ {(result.applicableLimitRupees / 1_00_00_000).toFixed(0)} Crore
            </div>
          </div>
        </div>

        {/* Verdict Banner */}
        <div
          className={`aura-card-content p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
            result.auditRequired
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-950 dark:text-rose-100'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-950 dark:text-emerald-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {result.auditRequired ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-black text-sm">{result.verdictLabel}</div>
              <div className="text-xs opacity-90 mt-0.5">
                Condition 1 (Cash Receipts): {result.cashReceiptsPct}% ({result.condition1Pass ? 'PASS' : 'FAIL'}) · Condition 2 (Cash Payments): {result.cashPaymentsPct}% ({result.condition2Pass ? 'PASS' : 'FAIL'})
              </div>
            </div>
          </div>
          {result.auditRequired && (
            <div className="text-right font-mono tabular-nums text-xs">
              <div className="text-[11px] font-sans">Max Sec 271B Non-Audit Penalty (0.5%, cap ₹1.5L)</div>
              <div className="text-base font-black text-rose-700 dark:text-rose-300">
                ₹ {result.penalty271BMax.toLocaleString('en-IN')}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Receipts & Payments Grids */}
      <div className="aura-stage grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(
          [
            {
              title: `Condition 1: Aggregate Receipts (${result.cashReceiptsPct}% Cash)`,
              rows: receipts,
              setter: setReceipts,
              pass: result.condition1Pass,
              totalCash: result.cashReceipts,
              totalNonCash: result.nonCashReceipts,
              grand: result.totalReceipts,
            },
            {
              title: `Condition 2: Aggregate Payments (${result.cashPaymentsPct}% Cash)`,
              rows: payments,
              setter: setPayments,
              pass: result.condition2Pass,
              totalCash: result.cashPayments,
              totalNonCash: result.nonCashPayments,
              grand: result.totalPayments,
            },
          ] as const
        ).map((sec) => (
          <div
            key={sec.title}
            {...getAuraCardProps(2.5, -2)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
          >
            <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="font-black text-xs text-[#0f2145] dark:text-[#f5d061]">{sec.title}</div>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-black ${sec.pass ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {sec.pass ? '≤ Threshold PASS' : '> Threshold FAIL'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    sec.setter((p) => [
                      ...p,
                      { id: `row-${Date.now().toString(36)}`, label: 'Additional Line Item', cashAmount: 0, nonCashAmount: 0 },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0f2145] text-white text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Row
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 dark:bg-slate-900 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Particulars</th>
                    <th className="py-2 px-2 text-right">Cash (₹)</th>
                    <th className="py-2 px-2 text-right">Banking / Digital (₹)</th>
                    <th className="py-2 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {sec.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-1.5 px-2">
                        <input
                          value={r.label}
                          onChange={(e) => updateRow(sec.setter, r.id, 'label', e.target.value)}
                          className="w-full border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          min={0}
                          value={r.cashAmount}
                          onChange={(e) => updateRow(sec.setter, r.id, 'cashAmount', e.target.value)}
                          className="w-28 text-right font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          min={0}
                          value={r.nonCashAmount}
                          onChange={(e) => updateRow(sec.setter, r.id, 'nonCashAmount', e.target.value)}
                          className="w-32 text-right font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => sec.setter((p) => p.filter((x) => x.id !== r.id))}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-900 font-bold font-mono tabular-nums">
                    <td className="py-2 px-3 font-sans">Total (Aggregate: ₹ {sec.grand.toLocaleString('en-IN')})</td>
                    <td className="py-2 px-2 text-right">₹ {sec.totalCash.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right">₹ {sec.totalNonCash.toLocaleString('en-IN')}</td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {/* Decision Matrix Reference */}
      <div
        {...getAuraCardProps(2, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs"
      >
        <div className="aura-card-content font-black text-[#0f2145] dark:text-[#f5d061] mb-2">Sec 44AB(a) Statutory Decision Matrix</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="font-bold">Turnover ≤ ₹1 Crore</div>
            <div className="text-slate-600 dark:text-slate-400 mt-1">Audit not triggered under 44AB(a) (watch 44AD(4) 5-year rule if opting out of presumptive).</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="font-bold">Turnover ₹1 Crore – ₹10 Crore</div>
            <div className="text-slate-600 dark:text-slate-400 mt-1">Audit EXEMPT only if BOTH Cash Receipts ≤ 5% AND Cash Payments ≤ 5% (bearer cheques treated as cash).</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="font-bold">Turnover &gt; ₹10 Crore</div>
            <div className="text-slate-600 dark:text-slate-400 mt-1">Tax Audit (Form 3CA/3CB-3CD) MANDATORY regardless of digital mode share.</div>
          </div>
        </div>
      </div>
    </div>
  );
};
