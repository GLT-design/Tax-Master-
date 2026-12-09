import React, { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  ClientMaster,
  ItrFilingRecord,
  TaxComputationRecord,
} from '../types';
import { computeOldVsNewTax, TaxComparisonResult } from '../utils/practiceSuites';
import { ayOf, fmtD } from '../utils/tds';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  FileSpreadsheet,
  Printer,
  Scale,
  Users,
} from 'lucide-react';

interface IncomeTaxClientComparisonProps {
  state: AppState;
  onOpenItrTracker: (clientCode: string) => void;
  onOpenTaxEngine: (clientCode: string, compId?: string) => void;
  onPrintComparison?: () => void;
}

interface UnifiedClientOption {
  code: string;
  name: string;
  pan: string;
  constitution: string;
  category: string;
  wardCircle: string;
  hasItr: boolean;
  hasComp: boolean;
}

interface ClientSnapshot {
  option: UnifiedClientOption | undefined;
  itr: ItrFilingRecord | undefined;
  comp: TaxComputationRecord | undefined;
  taxCalc: TaxComparisonResult | undefined;
  grossTotalIncome: number;
  totalDeductions: number;
  recommendedTax: number;
  prepaidCredits: number;
  netPayableOrRefund: number;
}

type SectionFilter = 'all' | 'itr' | 'income' | 'computation';

const formatInr = (val: number | undefined | null): string => {
  if (val === undefined || val === null || isNaN(val)) return '—';
  const abs = Math.abs(Math.round(val));
  const formatted = abs.toLocaleString('en-IN');
  return val < 0 ? `-₹ ${formatted}` : `₹ ${formatted}`;
};

const formatVariance = (a: number | undefined, b: number | undefined, hasA: boolean, hasB: boolean): string => {
  if (!hasA || !hasB || a === undefined || b === undefined) return '—';
  const diff = Math.round(a - b);
  if (diff === 0) return '₹ 0 (Equal)';
  const sign = diff > 0 ? '+' : '-';
  const abs = Math.abs(diff).toLocaleString('en-IN');
  if (b !== 0) {
    const pct = ((diff / Math.abs(b)) * 100).toFixed(1);
    return `${sign}₹ ${abs} (${diff > 0 ? '+' : ''}${pct}%)`;
  }
  return `${sign}₹ ${abs}`;
};

export const IncomeTaxClientComparison: React.FC<IncomeTaxClientComparisonProps> = ({
  state,
  onOpenItrTracker,
  onOpenTaxEngine,
  onPrintComparison,
}) => {
  const { ui, clients = [] } = state;
  const itrFilings = state.itrFilings || [];
  const taxComputations = state.taxComputations || [];

  const unifiedClients = useMemo<UnifiedClientOption[]>(() => {
    const map = new Map<string, UnifiedClientOption>();

    const register = (
      code: string,
      name: string,
      pan: string,
      constitution: string,
      category: string,
      wardCircle: string
    ) => {
      if (!code) return;
      const existing = map.get(code);
      const hasItr = itrFilings.some((i) => i.code === code && i.fy === ui.fy);
      const hasComp = taxComputations.some((c) => c.code === code && c.fy === ui.fy);
      map.set(code, {
        code,
        name: name || existing?.name || code,
        pan: (pan || existing?.pan || '').toUpperCase(),
        constitution: constitution || existing?.constitution || '—',
        category: category || existing?.category || 'Individual / HUF',
        wardCircle: wardCircle || existing?.wardCircle || '—',
        hasItr,
        hasComp,
      });
    };

    const itImportCodes = new Set<string>((state.itImports || []).map((im) => im.code));
    clients.forEach((c: ClientMaster) => {
      const hasItr = itrFilings.some((i) => i.code === c.code && i.fy === ui.fy);
      const hasComp = taxComputations.some((tc) => tc.code === c.code && tc.fy === ui.fy);
      if (c.suitesActive?.incometax === true || hasItr || hasComp || itImportCodes.has(c.code)) {
        register(c.code, c.name, c.pan, c.constitution, c.category, c.itWardCircle || '');
      }
    });

    // Also include any IT filing/computation codes not in clients master
    itrFilings.forEach((i) => {
      if (i.code && !map.has(i.code)) {
        register(i.code, i.code, i.pan || '', '', '', '');
      }
    });
    taxComputations.forEach((tc) => {
      if (tc.code && !map.has(tc.code)) {
        register(tc.code, tc.assesseeName || tc.code, tc.pan || '', '', tc.category || '', '');
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const scoreA = (a.hasComp ? 2 : 0) + (a.hasItr ? 1 : 0);
      const scoreB = (b.hasComp ? 2 : 0) + (b.hasItr ? 1 : 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return a.code.localeCompare(b.code);
    });
  }, [clients, state.itImports, itrFilings, taxComputations, ui.fy]);

  const [clientACode, setClientACode] = useState<string>(() => {
    if (ui.client && unifiedClients.some((c) => c.code === ui.client)) return ui.client;
    return unifiedClients[0]?.code || '';
  });

  const [clientBCode, setClientBCode] = useState<string>(() => {
    const first = ui.client || unifiedClients[0]?.code || '';
    return unifiedClients.find((c) => c.code !== first)?.code || '';
  });

  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('all');

  // Keep selections valid if clients list or ui.client changes
  useEffect(() => {
    if (unifiedClients.length === 0) {
      setClientACode('');
      setClientBCode('');
      return;
    }
    const validA = unifiedClients.some((c) => c.code === clientACode);
    const nextA = ui.client && unifiedClients.some((c) => c.code === ui.client)
      ? ui.client
      : validA
      ? clientACode
      : unifiedClients[0].code;

    if (nextA !== clientACode) setClientACode(nextA);

    const validB = clientBCode && unifiedClients.some((c) => c.code === clientBCode) && clientBCode !== nextA;
    if (!validB) {
      const alt = unifiedClients.find((c) => c.code !== nextA)?.code || '';
      setClientBCode(alt);
    }
  }, [unifiedClients, ui.client]);

  const buildSnapshot = (code: string): ClientSnapshot => {
    const option = unifiedClients.find((c) => c.code === code);
    const matchingItrs = itrFilings
      .filter((i) => i.code === code && i.fy === ui.fy)
      .sort((a, b) => (b.filedDate || '').localeCompare(a.filedDate || ''));
    const itr = matchingItrs[0];

    const matchingComps = taxComputations
      .filter((c) => c.code === code && c.fy === ui.fy)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const comp = matchingComps[0];

    const taxCalc = comp ? computeOldVsNewTax(comp) : undefined;
    const grossTotalIncome = taxCalc
      ? taxCalc.grossTotalIncome
      : itr?.totalIncome || 0;
    const totalDeductions = comp
      ? (comp.deductions80C || 0) + (comp.deductions80D || 0) + (comp.deductionsOther || 0)
      : 0;
    const recommendedTax = taxCalc
      ? taxCalc.recommended === 'New'
        ? taxCalc.newTotalTax
        : taxCalc.oldTotalTax
      : itr?.taxPayable || 0;
    const prepaidCredits = comp
      ? comp.tdsAndAdvanceTax || 0
      : itr?.tdsAdvancePaid || 0;
    const netPayableOrRefund = recommendedTax - prepaidCredits;

    return {
      option,
      itr,
      comp,
      taxCalc,
      grossTotalIncome,
      totalDeductions,
      recommendedTax,
      prepaidCredits,
      netPayableOrRefund,
    };
  };

  const snapA = useMemo(() => buildSnapshot(clientACode), [clientACode, unifiedClients, itrFilings, taxComputations, ui.fy]);
  const snapB = useMemo(() => buildSnapshot(clientBCode), [clientBCode, unifiedClients, itrFilings, taxComputations, ui.fy]);

  const sameClientSelected = Boolean(clientACode && clientBCode && clientACode === clientBCode);
  const hasA = Boolean(snapA.itr || snapA.comp);
  const hasB = Boolean(snapB.itr || snapB.comp);

  const handleSwapClients = () => {
    setClientACode(clientBCode);
    setClientBCode(clientACode);
  };

  const chartData = useMemo(() => {
    const labelA = snapA.option ? `${snapA.option.code} · ${snapA.option.name.slice(0, 16)}` : 'Client A';
    const labelB = snapB.option ? `${snapB.option.code} · ${snapB.option.name.slice(0, 16)}` : 'Client B';
    return {
      labelA,
      labelB,
      rows: [
        { metric: 'Gross Income', clientA: snapA.grossTotalIncome, clientB: snapB.grossTotalIncome },
        { metric: 'Ch. VI-A Ded.', clientA: snapA.totalDeductions, clientB: snapB.totalDeductions },
        {
          metric: 'Old Regime Tax',
          clientA: snapA.taxCalc?.oldTotalTax ?? snapA.comp?.oldRegimeTax ?? 0,
          clientB: snapB.taxCalc?.oldTotalTax ?? snapB.comp?.oldRegimeTax ?? 0,
        },
        {
          metric: 'New Regime Tax',
          clientA: snapA.taxCalc?.newTotalTax ?? snapA.comp?.newRegimeTax ?? 0,
          clientB: snapB.taxCalc?.newTotalTax ?? snapB.comp?.newRegimeTax ?? 0,
        },
        { metric: 'TDS / Adv. Tax', clientA: snapA.prepaidCredits, clientB: snapB.prepaidCredits },
      ],
    };
  }, [snapA, snapB]);

  if (unifiedClients.length < 2) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 shadow-xs">
        <Users className="w-8 h-8 text-[#0f2145] dark:text-[#f5d061] mx-auto" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Two Clients Required for Side-by-Side Comparison</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Add at least two clients in Centralized Client Master or import two Pre-filled ITR / AIS JSON files to compare their ITR filings, income heads, and tax computations side-by-side.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control Header Card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#d4af37]" />
              <span>Side-by-Side Client Income Tax Comparison · FY {ui.fy} (AY {ayOf(ui.fy)})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compare latest ITR filing status, 5-head total income breakdown, Chapter VI-A deductions, and Old vs. New Regime tax computation summaries across two clients.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
              {[
                { id: 'all', label: 'All Sections' },
                { id: 'itr', label: 'ITR Filing Details' },
                { id: 'income', label: 'Total Income' },
                { id: 'computation', label: 'Tax Computation' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSectionFilter(s.id as SectionFilter)}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition whitespace-nowrap ${
                    sectionFilter === s.id
                      ? 'bg-[#0f2145] text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {onPrintComparison && (
              <button
                onClick={onPrintComparison}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Report</span>
              </button>
            )}
          </div>
        </div>

        {/* Dual Client Selectors */}
        <div className="grid grid-cols-1 lg:grid-cols-11 gap-3 items-end bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="lg:col-span-5 space-y-1">
            <label className="block text-[11px] font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wide">
              Client A (Primary Assessee)
            </label>
            <select
              value={clientACode}
              onChange={(e) => setClientACode(e.target.value)}
              aria-label="Select Client A for comparison"
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0f2145]"
            >
              {unifiedClients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name} {c.pan ? `(${c.pan})` : ''}{' '}
                  {c.hasItr || c.hasComp ? '— Data Available' : '— No FY Records'}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
              <span>
                {snapA.option?.constitution || '—'} · PAN:{' '}
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{snapA.option?.pan || '—'}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onOpenItrTracker(clientACode)}
                  className="text-[#0f2145] dark:text-[#f5d061] font-bold hover:underline cursor-pointer"
                >
                  ITR Tracker
                </button>
                <span aria-hidden="true">·</span>
                <button
                  onClick={() => onOpenTaxEngine(clientACode, snapA.comp?.id)}
                  className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                >
                  Tax Engine
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-1 flex justify-center pb-3">
            <button
              onClick={handleSwapClients}
              title="Swap Client A and Client B"
              aria-label="Swap Client A and Client B"
              className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-[#0f2145] hover:text-[#0f2145] dark:text-[#f5d061] dark:hover:text-[#f5d061] text-slate-700 dark:text-slate-200 cursor-pointer transition shadow-2xs"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-5 space-y-1">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
              Client B (Benchmark / Comparison Assessee)
            </label>
            <select
              value={clientBCode}
              onChange={(e) => setClientBCode(e.target.value)}
              aria-label="Select Client B for comparison"
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0f2145]"
            >
              {unifiedClients.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name} {c.pan ? `(${c.pan})` : ''}{' '}
                  {c.hasItr || c.hasComp ? '— Data Available' : '— No FY Records'}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
              <span>
                {snapB.option?.constitution || '—'} · PAN:{' '}
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{snapB.option?.pan || '—'}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onOpenItrTracker(clientBCode)}
                  className="text-[#0f2145] dark:text-[#f5d061] font-bold hover:underline cursor-pointer"
                >
                  ITR Tracker
                </button>
                <span aria-hidden="true">·</span>
                <button
                  onClick={() => onOpenTaxEngine(clientBCode, snapB.comp?.id)}
                  className="text-emerald-700 font-bold hover:underline cursor-pointer"
                >
                  Tax Engine
                </button>
              </div>
            </div>
          </div>
        </div>

        {sameClientSelected && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Same client selected in both columns. Pick a different client for Client B to compare figures meaningfully.
            </span>
          </div>
        )}
      </div>

      {/* High-Level KPI Comparison Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-1.5">
          <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Gross Total Income</div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061]">{snapA.option?.code || 'A'}</span>
            <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {hasA ? formatInr(snapA.grossTotalIncome) : 'No Data'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{snapB.option?.code || 'B'}</span>
            <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {hasB ? formatInr(snapB.grossTotalIncome) : 'No Data'}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-1.5">
          <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Recommended Tax Liability</div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061]">{snapA.option?.code || 'A'}</span>
            <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {hasA ? formatInr(snapA.recommendedTax) : 'No Data'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{snapB.option?.code || 'B'}</span>
            <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {hasB ? formatInr(snapB.recommendedTax) : 'No Data'}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-1.5">
          <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">TDS + Advance Tax Credits</div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061]">{snapA.option?.code || 'A'}</span>
            <span className="text-sm font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {hasA ? formatInr(snapA.prepaidCredits) : 'No Data'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{snapB.option?.code || 'B'}</span>
            <span className="text-sm font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {hasB ? formatInr(snapB.prepaidCredits) : 'No Data'}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-1.5">
          <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Net Payable / (Refund)</div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061]">{snapA.option?.code || 'A'}</span>
            <span className={`text-sm font-black font-mono tabular-nums ${snapA.netPayableOrRefund < 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#0f2145] dark:text-[#f5d061]'}`}>
              {hasA ? formatInr(snapA.netPayableOrRefund) : 'No Data'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400">{snapB.option?.code || 'B'}</span>
            <span className={`text-sm font-black font-mono tabular-nums ${snapB.netPayableOrRefund < 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'}`}>
              {hasB ? formatInr(snapB.netPayableOrRefund) : 'No Data'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Side-by-Side Comparison Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-black text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
            Detailed Client Comparison Matrix · FY {ui.fy} (AY {ayOf(ui.fy)})
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Variance shows <span className="font-mono font-bold text-slate-700 dark:text-slate-200">Client A − Client B</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#0f2145] text-white text-[11px]">
              <tr>
                <th className="py-3 px-4 w-[28%]">Particulars / Statutory Metric</th>
                <th className="py-3 px-4 w-[26%]">
                  <div>{snapA.option ? `${snapA.option.code} · ${snapA.option.name}` : 'Client A'}</div>
                  <div className="font-mono text-[10px] text-slate-300 font-normal">
                    PAN: {snapA.option?.pan || '—'} · {snapA.option?.category || '—'}
                  </div>
                </th>
                <th className="py-3 px-4 w-[26%]">
                  <div>{snapB.option ? `${snapB.option.code} · ${snapB.option.name}` : 'Client B'}</div>
                  <div className="font-mono text-[10px] text-slate-300 font-normal">
                    PAN: {snapB.option?.pan || '—'} · {snapB.option?.category || '—'}
                  </div>
                </th>
                <th className="py-3 px-4 w-[20%] text-right">Variance (A − B)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
              {/* SECTION 1: LATEST ITR FILING DETAILS */}
              {(sectionFilter === 'all' || sectionFilter === 'itr') && (
                <>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80">
                    <td colSpan={4} className="py-2 px-4 font-black text-[11px] uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                      01. Latest ITR Filing Details (AY {ayOf(ui.fy)})
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">ITR Form Type</td>
                    <td className="py-2.5 px-4 font-bold text-[#0f2145] dark:text-[#f5d061]">
                      {snapA.itr?.itrForm || <span className="text-slate-400 font-normal">No ITR for FY {ui.fy}</span>}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-[#0f2145] dark:text-[#f5d061]">
                      {snapB.itr?.itrForm || <span className="text-slate-400 font-normal">No ITR for FY {ui.fy}</span>}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 text-[11px]">
                      {snapA.itr && snapB.itr
                        ? snapA.itr.itrForm === snapB.itr.itrForm
                          ? 'Same Form'
                          : 'Different Forms'
                        : '—'}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">Selected / Applicable Tax Regime</td>
                    <td className="py-2.5 px-4">
                      {snapA.itr?.regime || (snapA.taxCalc ? `${snapA.taxCalc.recommended} Regime` : '—')}
                    </td>
                    <td className="py-2.5 px-4">
                      {snapB.itr?.regime || (snapB.taxCalc ? `${snapB.taxCalc.recommended} Regime` : '—')}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 text-[11px]">—</td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">Filing &amp; e-Verification Status</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">
                      {snapA.itr ? `${snapA.itr.status} · ${snapA.itr.eVerifyStatus}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">
                      {snapB.itr ? `${snapB.itr.status} · ${snapB.itr.eVerifyStatus}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 text-[11px]">—</td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">Tax Audit u/s 44AB</td>
                    <td className="py-2.5 px-4">
                      {snapA.itr ? (snapA.itr.auditRequired ? 'Required' : 'Not Required') : '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      {snapB.itr ? (snapB.itr.auditRequired ? 'Required' : 'Not Required') : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 text-[11px]">—</td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">Due / Filed Date &amp; Ack No.</td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      {snapA.itr
                        ? `${fmtD(snapA.itr.filedDate) || `Due ${fmtD(snapA.itr.dueDate) || '—'}`}${snapA.itr.ackNo ? ` · Ack ${snapA.itr.ackNo}` : ''}`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      {snapB.itr
                        ? `${fmtD(snapB.itr.filedDate) || `Due ${fmtD(snapB.itr.dueDate) || '—'}`}${snapB.itr.ackNo ? ` · Ack ${snapB.itr.ackNo}` : ''}`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-500 text-[11px]">—</td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">ITR Total Income (Reported)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-slate-900">
                      {snapA.itr ? formatInr(snapA.itr.totalIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-slate-900">
                      {snapB.itr ? formatInr(snapB.itr.totalIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                      {formatVariance(snapA.itr?.totalIncome, snapB.itr?.totalIncome, Boolean(snapA.itr), Boolean(snapB.itr))}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">ITR Tax Payable</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapA.itr ? formatInr(snapA.itr.taxPayable) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapB.itr ? formatInr(snapB.itr.taxPayable) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                      {formatVariance(snapA.itr?.taxPayable, snapB.itr?.taxPayable, Boolean(snapA.itr), Boolean(snapB.itr))}
                    </td>
                  </tr>
                </>
              )}

              {/* SECTION 2: TOTAL INCOME BREAKDOWN */}
              {(sectionFilter === 'all' || sectionFilter === 'income') && (
                <>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80">
                    <td colSpan={4} className="py-2 px-4 font-black text-[11px] uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                      02. Total Income Figures &amp; 5 Heads Breakdown
                    </td>
                  </tr>
                  {[
                    {
                      label: 'Income from Salaries',
                      a: snapA.comp?.salaryIncome,
                      b: snapB.comp?.salaryIncome,
                    },
                    {
                      label: 'Income from House Property',
                      a: snapA.comp?.housePropertyIncome,
                      b: snapB.comp?.housePropertyIncome,
                    },
                    {
                      label: 'Profits & Gains of Business / Profession',
                      a: snapA.comp?.businessIncome,
                      b: snapB.comp?.businessIncome,
                    },
                    {
                      label: 'Capital Gains (STCG / LTCG)',
                      a: snapA.comp?.capitalGains,
                      b: snapB.comp?.capitalGains,
                    },
                    {
                      label: 'Income from Other Sources',
                      a: snapA.comp?.otherSources,
                      b: snapB.comp?.otherSources,
                    },
                  ].map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-slate-700">{row.label}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {snapA.comp ? formatInr(row.a) : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {snapB.comp ? formatInr(row.b) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                        {formatVariance(row.a, row.b, Boolean(snapA.comp), Boolean(snapB.comp))}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-900/60 font-black text-[#0f2145] dark:text-[#f5d061]">
                    <td className="py-2.5 px-4">Gross Total Income (All Heads)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {hasA ? formatInr(snapA.grossTotalIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {hasB ? formatInr(snapB.grossTotalIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px]">
                      {formatVariance(snapA.grossTotalIncome, snapB.grossTotalIncome, hasA, hasB)}
                    </td>
                  </tr>
                </>
              )}

              {/* SECTION 3: DEDUCTIONS & TAX COMPUTATION SUMMARY */}
              {(sectionFilter === 'all' || sectionFilter === 'computation') && (
                <>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80">
                    <td colSpan={4} className="py-2 px-4 font-black text-[11px] uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                      03. Chapter VI-A Deductions &amp; Tax Computation Summary
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 text-slate-700">Assessee Status Category</td>
                    <td className="py-2.5 px-4 font-semibold">{snapA.comp?.category || '—'}</td>
                    <td className="py-2.5 px-4 font-semibold">{snapB.comp?.category || '—'}</td>
                    <td className="py-2.5 px-4 text-right text-slate-500 text-[11px]">—</td>
                  </tr>
                  {[
                    {
                      label: 'Section 80C Deductions (Old Regime)',
                      a: snapA.comp?.deductions80C,
                      b: snapB.comp?.deductions80C,
                    },
                    {
                      label: 'Section 80D Medical Insurance',
                      a: snapA.comp?.deductions80D,
                      b: snapB.comp?.deductions80D,
                    },
                    {
                      label: 'Other Chapter VI-A (NPS / 80G)',
                      a: snapA.comp?.deductionsOther,
                      b: snapB.comp?.deductionsOther,
                    },
                  ].map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-slate-700">{row.label}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {snapA.comp ? formatInr(row.a) : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {snapB.comp ? formatInr(row.b) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                        {formatVariance(row.a, row.b, Boolean(snapA.comp), Boolean(snapB.comp))}
                      </td>
                    </tr>
                  ))}
                  <tr className="hover:bg-slate-50 font-semibold">
                    <td className="py-2.5 px-4 text-slate-800">Total Chapter VI-A Deductions</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapA.comp ? formatInr(snapA.totalDeductions) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapB.comp ? formatInr(snapB.totalDeductions) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px]">
                      {formatVariance(snapA.totalDeductions, snapB.totalDeductions, Boolean(snapA.comp), Boolean(snapB.comp))}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 text-slate-700">Net Taxable Income (Old Regime)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapA.taxCalc ? formatInr(snapA.taxCalc.oldTaxableIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapB.taxCalc ? formatInr(snapB.taxCalc.oldTaxableIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                      {formatVariance(
                        snapA.taxCalc?.oldTaxableIncome,
                        snapB.taxCalc?.oldTaxableIncome,
                        Boolean(snapA.taxCalc),
                        Boolean(snapB.taxCalc)
                      )}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 text-slate-700">Net Taxable Income (New Regime 115BAC)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapA.taxCalc ? formatInr(snapA.taxCalc.newTaxableIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapB.taxCalc ? formatInr(snapB.taxCalc.newTaxableIncome) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                      {formatVariance(
                        snapA.taxCalc?.newTaxableIncome,
                        snapB.taxCalc?.newTaxableIncome,
                        Boolean(snapA.taxCalc),
                        Boolean(snapB.taxCalc)
                      )}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 font-semibold">
                    <td className="py-2.5 px-4 text-slate-800">Old Regime Total Tax (incl. Cess)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapA.taxCalc ? formatInr(snapA.taxCalc.oldTotalTax) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapB.taxCalc ? formatInr(snapB.taxCalc.oldTotalTax) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px]">
                      {formatVariance(
                        snapA.taxCalc?.oldTotalTax,
                        snapB.taxCalc?.oldTotalTax,
                        Boolean(snapA.taxCalc),
                        Boolean(snapB.taxCalc)
                      )}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 font-semibold">
                    <td className="py-2.5 px-4 text-slate-800">New Regime Total Tax (u/s 115BAC)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapA.taxCalc ? formatInr(snapA.taxCalc.newTotalTax) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {snapB.taxCalc ? formatInr(snapB.taxCalc.newTotalTax) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px]">
                      {formatVariance(
                        snapA.taxCalc?.newTotalTax,
                        snapB.taxCalc?.newTotalTax,
                        Boolean(snapA.taxCalc),
                        Boolean(snapB.taxCalc)
                      )}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">Recommended Regime &amp; Tax Savings</td>
                    <td className="py-2.5 px-4 font-bold text-emerald-700">
                      {snapA.taxCalc
                        ? `${snapA.taxCalc.recommended} Regime (Saves ${formatInr(snapA.taxCalc.savings)})`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-emerald-700">
                      {snapB.taxCalc
                        ? `${snapB.taxCalc.recommended} Regime (Saves ${formatInr(snapB.taxCalc.savings)})`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                      {formatVariance(
                        snapA.taxCalc?.savings,
                        snapB.taxCalc?.savings,
                        Boolean(snapA.taxCalc),
                        Boolean(snapB.taxCalc)
                      )}
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">Total Prepaid Taxes (TDS + Advance Tax)</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-emerald-700">
                      {hasA ? formatInr(snapA.prepaidCredits) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-emerald-700">
                      {hasB ? formatInr(snapB.prepaidCredits) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-700">
                      {formatVariance(snapA.prepaidCredits, snapB.prepaidCredits, hasA, hasB)}
                    </td>
                  </tr>
                  <tr className="bg-amber-50/70 font-black">
                    <td className="py-3 px-4 text-slate-900">Net Tax Payable / (Refund Due)</td>
                    <td className={`py-3 px-4 font-mono tabular-nums ${snapA.netPayableOrRefund < 0 ? 'text-emerald-700' : 'text-[#0f2145] dark:text-[#f5d061]'}`}>
                      {hasA ? formatInr(snapA.netPayableOrRefund) : '—'}
                    </td>
                    <td className={`py-3 px-4 font-mono tabular-nums ${snapB.netPayableOrRefund < 0 ? 'text-emerald-700' : 'text-[#0f2145] dark:text-[#f5d061]'}`}>
                      {hasB ? formatInr(snapB.netPayableOrRefund) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[11px] text-slate-900">
                      {formatVariance(snapA.netPayableOrRefund, snapB.netPayableOrRefund, hasA, hasB)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Side-by-Side Visual Bar Comparison Chart + Quick Missing-Record Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-3">
            Visual Comparison: Income, Deductions, Regime Tax &amp; Prepaid Credits (FY {ui.fy})
          </h3>
          {!hasA && !hasB ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700">
              Add or import ITR / Tax Computation data for either selected client to render the comparison chart.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData.rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: any) => formatInr(Number(val))} />
                  <Legend />
                  <Bar dataKey="clientA" name={chartData.labelA} fill="#0f2145" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="clientB" name={chartData.labelB} fill="#d4af37" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between space-y-3 text-xs">
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
              Quick Workspace Actions
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Jump directly to either client&apos;s ITR Filing Tracker or Tax Computation Engine to review schedules or update FY {ui.fy} entries.
            </p>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-2">
              <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                Client A: {snapA.option?.code} · {snapA.option?.name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {snapA.itr ? `ITR: ${snapA.itr.itrForm} (${snapA.itr.status})` : 'No ITR logged'} ·{' '}
                {snapA.comp ? `Comp: ${snapA.comp.recommendedRegime} Regime` : 'No Computation'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => onOpenItrTracker(clientACode)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-[#0f2145] font-bold text-[11px] text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" />
                  <span>Open ITR</span>
                </button>
                <button
                  onClick={() => onOpenTaxEngine(clientACode, snapA.comp?.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                >
                  <Calculator className="w-3 h-3 text-[#d4af37]" />
                  <span>Open Engine</span>
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-2">
              <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                Client B: {snapB.option?.code} · {snapB.option?.name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {snapB.itr ? `ITR: ${snapB.itr.itrForm} (${snapB.itr.status})` : 'No ITR logged'} ·{' '}
                {snapB.comp ? `Comp: ${snapB.comp.recommendedRegime} Regime` : 'No Computation'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => onOpenItrTracker(clientBCode)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-[#0f2145] font-bold text-[11px] text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" />
                  <span>Open ITR</span>
                </button>
                <button
                  onClick={() => onOpenTaxEngine(clientBCode, snapB.comp?.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                >
                  <Calculator className="w-3 h-3 text-[#d4af37]" />
                  <span>Open Engine</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
