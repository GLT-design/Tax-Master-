import React, { useMemo, useState } from 'react';
import {
  FirmLlpAdvanceTaxInput,
  computeFirmLlpAdvanceTaxFy2627,
} from '../../utils/statutoryCalculators';
import { getAuraCardProps } from '../../utils/aura3d';
import { Calculator, CheckCircle2, Download, Printer } from 'lucide-react';

interface FirmLlpAdvanceTaxCalculatorProps {
  clientName: string;
  clientCode: string;
  fy: string;
}

const DEFAULT_INPUT: FirmLlpAdvanceTaxInput = {
  businessIncomeBeforeRemuneration: 18500000,
  partnerRemunerationAndInterestDisallowed: 600000,
  allowableSec40bRemuneration: 4800000,
  housePropertyIncome: 0,
  stcg111A: 250000,
  stcgNormal: 0,
  ltcg112A: 350000,
  ltcgNormal: 0,
  otherSourcesIncome: 180000,
  chapterViADeductions: 100000,
  amtAdjustments80JjaaOrSec10AA: 0,
  tdsCredit: 320000,
  tcsCredit: 45000,
  q1Paid: 550000,
  q2Paid: 1100000,
  q3Paid: 1150000,
  q4Paid: 1000000,
  includeMarginalRelief: true,
  months234B: 4,
};

export const FirmLlpAdvanceTaxCalculator: React.FC<FirmLlpAdvanceTaxCalculatorProps> = ({
  clientName,
  clientCode,
  fy,
}) => {
  const [form, setForm] = useState<FirmLlpAdvanceTaxInput>(DEFAULT_INPUT);

  const result = useMemo(() => computeFirmLlpAdvanceTaxFy2627(form), [form]);

  const setNum = (key: keyof FirmLlpAdvanceTaxInput, val: string) => {
    setForm((prev) => ({ ...prev, [key]: Math.max(0, Number(val) || 0) }));
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ clientName, clientCode, fy, input: form, result }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${clientCode}_Firm_LLP_Advance_Tax_${fy}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="aura-stage space-y-4">
      {/* Header Banner */}
      <div
        {...getAuraCardProps(2.5, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0f2145] p-5 shadow-xs flex flex-wrap items-center justify-between gap-3"
      >
        <div className="aura-card-content">
          <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
            Firm / LLP Advance Tax Working Paper — TY 2026-27 (AY 2027-28)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Client: {clientName} ({clientCode}) · Flat 30% + 12% Surcharge (&gt; ₹1 Cr w/ Marginal Relief) + 4% H&amp;E Cess vs AMT u/s 115JC (18.5%)
          </p>
        </div>
        <div className="aura-card-content flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#1a3366] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export Working JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Sections A, B, C Inputs */}
      <div className="aura-stage grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          {...getAuraCardProps(2.5, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
        >
          <h4 className="font-black text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
            Section A: Business &amp; Sec 40(b) Adjustments
          </h4>
          {(
            [
              ['businessIncomeBeforeRemuneration', 'Net Business Profit (before Rem. Adj)'],
              ['partnerRemunerationAndInterestDisallowed', 'Add: Disallowed Sec 40(b) Rem. / >12% Int.'],
              ['allowableSec40bRemuneration', 'Less: Allowable Working Partner Remuneration'],
              ['housePropertyIncome', 'Income from House Property'],
              ['otherSourcesIncome', 'Income from Other Sources'],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">{label}</span>
              <input
                type="number"
                value={form[field]}
                onChange={(e) => setNum(field, e.target.value)}
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900 font-mono tabular-nums text-right font-bold"
              />
            </label>
          ))}
        </div>

        <div
          {...getAuraCardProps(2.5, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
        >
          <h4 className="font-black text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
            Section B: Capital Gains, Deductions &amp; AMT
          </h4>
          {(
            [
              ['stcg111A', 'STCG u/s 111A (20% Post 23-Jul-24)'],
              ['stcgNormal', 'STCG Normal Slab (30%)'],
              ['ltcg112A', 'LTCG u/s 112A (12.5% above ₹1.25L)'],
              ['ltcgNormal', 'LTCG Other Assets (12.5%)'],
              ['chapterViADeductions', 'Deductions u/Ch. VI-A (80G / 80JJAA)'],
              ['amtAdjustments80JjaaOrSec10AA', 'AMT Adjustment Add-backs (Sec 115JC)'],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">{label}</span>
              <input
                type="number"
                value={form[field]}
                onChange={(e) => setNum(field, e.target.value)}
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900 font-mono tabular-nums text-right font-bold"
              />
            </label>
          ))}
          <label className="inline-flex items-center gap-2 font-semibold pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={form.includeMarginalRelief}
              onChange={(e) => setForm((p) => ({ ...p, includeMarginalRelief: e.target.checked }))}
            />
            <span>Apply Surcharge Marginal Relief (&gt; ₹1 Cr)</span>
          </label>
        </div>

        <div
          {...getAuraCardProps(2.5, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
        >
          <h4 className="font-black text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
            Section C: Tax Credits &amp; Challan 280 Instalments
          </h4>
          {(
            [
              ['tdsCredit', 'TDS Credit (26AS / AIS)'],
              ['tcsCredit', 'TCS Credit Collected'],
              ['q1Paid', 'Q1 Paid (up to 15 Jun 2026 — 15%)'],
              ['q2Paid', 'Q2 Paid (16 Jun–15 Sep 2026 — 45%)'],
              ['q3Paid', 'Q3 Paid (16 Sep–15 Dec 2026 — 75%)'],
              ['q4Paid', 'Q4 Paid (16 Dec–15 Mar 2027 — 100%)'],
              ['months234B', 'Sec 234B Months (Apr 1 to Assessment/Filing)'],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">{label}</span>
              <input
                type="number"
                value={form[field]}
                onChange={(e) => setNum(field, e.target.value)}
                className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900 font-mono tabular-nums text-right font-bold"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Computation Summary Cards */}
      <div className="aura-stage grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div {...getAuraCardProps()} className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-[#0c182e]/95 border border-slate-200 dark:border-slate-800">
          <div className="aura-card-content">
            <div className="text-[11px] text-slate-500">Taxable Income (Sec 288A)</div>
            <div className="text-lg font-black text-[#0f2145] dark:text-white font-mono tabular-nums">
              ₹ {result.roundedTotalIncome288A.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Normal: ₹ {result.normalIncome.toLocaleString('en-IN')}</div>
          </div>
        </div>
        <div {...getAuraCardProps()} className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-[#0c182e]/95 border border-slate-200 dark:border-slate-800">
          <div className="aura-card-content">
            <div className="text-[11px] text-slate-500">Regular Tax + SC + 4% Cess</div>
            <div className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums">
              ₹ {result.regularTaxLiability.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              SC: ₹ {result.surchargeNet.toLocaleString('en-IN')} · Cess: ₹ {result.cess4Pct.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
        <div {...getAuraCardProps()} className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-[#0c182e]/95 border border-slate-200 dark:border-slate-800">
          <div className="aura-card-content">
            <div className="text-[11px] text-slate-500">AMT Liability (18.5% u/s 115JC)</div>
            <div className="text-lg font-black text-amber-700 dark:text-amber-300 font-mono tabular-nums">
              ₹ {result.amtLiability.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {result.amtLiability > result.regularTaxLiability ? 'AMT Triggered' : 'Regular Tax Higher'}
            </div>
          </div>
        </div>
        <div {...getAuraCardProps()} className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-white/95 dark:bg-[#0c182e]/95 border border-slate-200 dark:border-slate-800">
          <div className="aura-card-content">
            <div className="text-[11px] text-slate-500">Assessed Advance Tax (Net of TDS/TCS)</div>
            <div className="text-lg font-black text-[#881337] dark:text-[#f5d061] font-mono tabular-nums">
              ₹ {result.assessedAdvanceTaxLiability.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              90% 234B Gate: ₹ {result.sec234BThreshold90Pct.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
        <div {...getAuraCardProps()} className="aura-suite-card backdrop-blur-md p-4 rounded-xl bg-[#0f2145]/95 border border-[#d4af37]/40 text-white">
          <div className="aura-card-content">
            <div className="text-[11px] text-[#f5d061]">Balance Tax + Sec 234B/C Interest</div>
            <div className="text-lg font-black font-mono tabular-nums">
              ₹ {result.balanceTaxAndInterestPayable.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-300 mt-1">
              234B: ₹ {result.interest234B.toLocaleString('en-IN')} · 234C: ₹ {result.totalInterest234C.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </div>

      {/* Quarterly Q1-Q4 Schedule Table */}
      <div
        {...getAuraCardProps(2, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
      >
        <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
            Section D &amp; E: Quarterly Advance Tax Instalment &amp; Sec 234C / 234B Computation
          </div>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            {result.sec208ThresholdMet ? 'Sec 208 Applicable (≥ ₹10,000)' : 'Below ₹10,000 Sec 208 Exempt'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
              <tr>
                <th className="py-2.5 px-3">Instalment</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3 text-right">Cum. %</th>
                <th className="py-2.5 px-3 text-right">Cum. Required (₹)</th>
                <th className="py-2.5 px-3 text-right">Cum. Paid (₹)</th>
                <th className="py-2.5 px-3 text-right">Shortfall (₹)</th>
                <th className="py-2.5 px-3 text-right">Months</th>
                <th className="py-2.5 px-3 text-right">Sec 234C Int. (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {result.installments.map((row) => (
                <tr key={row.quarter} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                  <td className="py-2.5 px-3 font-sans font-bold text-[#0f2145] dark:text-[#f5d061]">{row.quarter}</td>
                  <td className="py-2.5 px-3 font-sans">{row.dueDate}</td>
                  <td className="py-2.5 px-3 text-right">{row.cumulativePct}%</td>
                  <td className="py-2.5 px-3 text-right font-bold">₹ {row.cumulativeRequired.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400 font-bold">
                    ₹ {row.cumulativePaid.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right text-rose-700 dark:text-rose-400 font-bold">
                    ₹ {row.shortfall.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right">{row.months234C}m</td>
                  <td className="py-2.5 px-3 text-right font-black">₹ {row.interest234C.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
