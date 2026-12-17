import React, { useMemo, useState } from 'react';
import { TaxComputationRecord } from '../../types';
import { getAuraCardProps } from '../../utils/aura3d';
import { AlertTriangle, ArrowLeftRight, Calculator, Globe, Landmark, Scale, ShieldCheck } from 'lucide-react';

interface TaxWorkbookSupplementalSchedulesProps {
  record: TaxComputationRecord;
  fy: string;
  governingAct: string;
}

export const TaxWorkbookSupplementalSchedules: React.FC<TaxWorkbookSupplementalSchedulesProps> = ({
  record,
  fy,
  governingAct,
}) => {
  // Property CG pre vs post 23-Jul-2024 indexation simulator (clean 0 defaults; user input)
  const [saleConsideration, setSaleConsideration] = useState(0);
  const [costOfAcquisition, setCostOfAcquisition] = useState(0);
  const [purchaseCii, setPurchaseCii] = useState(100);
  const [saleCii, setSaleCii] = useState(376);
  const [acquiredBefore23Jul24, setAcquiredBefore23Jul24] = useState(false);
  const [isResidentIndHuf, setIsResidentIndHuf] = useState(true);

  // Schedule FA & Form 67 state (hydrated from record FTC if available)
  const [foreignTaxPaidInr, setForeignTaxPaidInr] = useState(record.foreignTaxCredit || 0);
  const [foreignAssetsCount, setForeignAssetsCount] = useState(0);

  // Schedule AL (Assets & Liabilities if Total Income > ₹50L / ₹1Cr)
  const [immovableAssetsCost, setImmovableAssetsCost] = useState(0);
  const [financialAssetsCost, setFinancialAssetsCost] = useState(0);
  const [totalLiabilities, setTotalLiabilities] = useState(0);

  const cgComparison = useMemo(() => {
    const gainNoIndex = Math.max(0, saleConsideration - costOfAcquisition);
    const tax125Pct = Math.round(gainNoIndex * 0.125);
    const indexedCost = Math.round((costOfAcquisition * Math.max(1, saleCii)) / Math.max(1, purchaseCii));
    const gainWithIndex = Math.max(0, saleConsideration - indexedCost);
    const tax20Pct = Math.round(gainWithIndex * 0.20);
    const grandfatheringAvailable = acquiredBefore23Jul24 && isResidentIndHuf;
    const beneficialTax = grandfatheringAvailable ? Math.min(tax125Pct, tax20Pct) : tax125Pct;
    return {
      gainNoIndex,
      tax125Pct,
      indexedCost,
      gainWithIndex,
      tax20Pct,
      grandfatheringAvailable,
      beneficialTax,
      taxSaved: grandfatheringAvailable ? Math.max(0, Math.max(tax125Pct, tax20Pct) - beneficialTax) : 0,
    };
  }, [saleConsideration, costOfAcquisition, purchaseCii, saleCii, acquiredBefore23Jul24, isResidentIndHuf]);

  const netWorth = immovableAssetsCost + financialAssetsCost - totalLiabilities;

  const netTaxableIncome = Math.max(
    0,
    (record.salaryIncome || 0) +
      (record.housePropertyIncome || 0) +
      (record.businessIncome || 0) +
      (record.capitalGains || 0) +
      (record.otherSources || 0) -
      (record.deductions80C || 0) -
      (record.deductions80D || 0) -
      (record.deductionsOther || 0)
  );

  return (
    <div className="aura-stage space-y-4 text-xs">
      {/* Quick Regime Comparison & Act Context Ribbon */}
      <div
        {...getAuraCardProps(2.5, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0f2145] p-5 shadow-xs space-y-3"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
              Supplemental Schedules — Special CG, NR/DTAA, Form 67 FTC, Schedule FA &amp; Net Worth ({fy})
            </h3>
            <p className="text-slate-500 dark:text-slate-400">
              Client: {record.assesseeName || record.code} · {governingAct} · Linked to Live Taxable Income: ₹ {netTaxableIncome.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="font-mono tabular-nums font-black text-sm px-3 py-1.5 rounded-lg bg-[#0f2145] text-white">
            Recommended Regime Tax: ₹ {Math.min(record.oldRegimeTax || 0, record.newRegimeTax || 0).toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Row 1: Property CG Indexation Grandfathering + NR / Form 67 + Schedule AL & FA */}
      <div className="aura-stage grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Property LTCG Pre/Post 23 Jul 2024 */}
        <div
          {...getAuraCardProps(2.5, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <h4 className="aura-card-content font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
            <Calculator className="w-4 h-4" /> Land/Building LTCG: 12.5% (No Index) vs 20% (Indexed)
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Sale Consideration (₹)</span>
              <input
                type="number"
                value={saleConsideration}
                onChange={(e) => setSaleConsideration(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Original Cost (₹)</span>
              <input
                type="number"
                value={costOfAcquisition}
                onChange={(e) => setCostOfAcquisition(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Purchase CII</span>
              <input
                type="number"
                value={purchaseCii}
                onChange={(e) => setPurchaseCii(Math.max(100, Number(e.target.value) || 100))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Sale CII</span>
              <input
                type="number"
                value={saleCii}
                onChange={(e) => setSaleCii(Math.max(100, Number(e.target.value) || 363))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input type="checkbox" checked={acquiredBefore23Jul24} onChange={(e) => setAcquiredBefore23Jul24(e.target.checked)} />
              <span>Acquired before 23-Jul-2024</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
              <input type="checkbox" checked={isResidentIndHuf} onChange={(e) => setIsResidentIndHuf(e.target.checked)} />
              <span>Resident Individual / HUF</span>
            </label>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1 font-mono tabular-nums">
            <div className="flex justify-between">
              <span className="font-sans">Option A: 12.5% without indexation (Gain ₹ {cgComparison.gainNoIndex.toLocaleString('en-IN')})</span>
              <strong>₹ {cgComparison.tax125Pct.toLocaleString('en-IN')}</strong>
            </div>
            <div className="flex justify-between">
              <span className="font-sans">Option B: 20% with indexation (Gain ₹ {cgComparison.gainWithIndex.toLocaleString('en-IN')})</span>
              <strong>{cgComparison.grandfatheringAvailable ? `₹ ${cgComparison.tax20Pct.toLocaleString('en-IN')}` : 'Not Eligible'}</strong>
            </div>
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-200 dark:border-slate-800 font-black">
              <span className="font-sans">Beneficial LTCG Tax Payable</span>
              <span>₹ {cgComparison.beneficialTax.toLocaleString('en-IN')} (Saved ₹ {cgComparison.taxSaved.toLocaleString('en-IN')})</span>
            </div>
          </div>
        </div>

        {/* Form 67 FTC, Schedule FA (BMA Alert), NR 115A & Schedule AL */}
        <div
          {...getAuraCardProps(2.5, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <h4 className="aura-card-content font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
            <Globe className="w-4 h-4" /> Form 67 FTC, Schedule FA (BMA Penalty Guard) &amp; Schedule AL
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Foreign Tax Credit u/s 90/91 (Form 67) (₹)</span>
              <input
                type="number"
                value={foreignTaxPaidInr}
                onChange={(e) => setForeignTaxPaidInr(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Foreign Assets Count (Schedule FA)</span>
              <input
                type="number"
                value={foreignAssetsCount}
                onChange={(e) => setForeignAssetsCount(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Schedule AL: Immovable Assets (₹)</span>
              <input
                type="number"
                value={immovableAssetsCost}
                onChange={(e) => setImmovableAssetsCost(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Schedule AL: Financial Assets (₹)</span>
              <input
                type="number"
                value={financialAssetsCost}
                onChange={(e) => setFinancialAssetsCost(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Total Liabilities Related to Above Assets (₹)</span>
            <input
              type="number"
              value={totalLiabilities}
              onChange={(e) => setTotalLiabilities(Math.max(0, Number(e.target.value) || 0))}
              className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums bg-white dark:bg-slate-900"
            />
          </label>
          {foreignAssetsCount > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                <strong>Black Money Act Sec 42/43 Warning:</strong> Non-disclosure of {foreignAssetsCount} foreign asset(s) in Schedule FA attracts flat ₹10,00,000 penalty per year (except movable aggregate &le; ₹20L relaxation). File Form 67 before ITR due date for ₹ {foreignTaxPaidInr.toLocaleString('en-IN')} FTC.
              </span>
            </div>
          )}
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex justify-between font-bold font-mono tabular-nums">
            <span className="font-sans">Net Worth Bridge (Schedule AL):</span>
            <span>₹ {netWorth.toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>

      {/* NR Special Rates & Section 1961 -> 2025 Quick Reference */}
      <div
        {...getAuraCardProps(2, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
      >
        <div className="aura-card-content font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
          <ArrowLeftRight className="w-4 h-4" />
          IT Act 1961 ↔ IT Act 2025 Working Paper Crosswalk &amp; Non-Resident DTAA Checklist
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="font-bold flex items-center gap-1.5 text-[#0f2145] dark:text-[#f5d061]">
              <Landmark className="w-3.5 h-3.5" /> Non-Resident Sec 115A / 115E / 195
            </div>
            <div className="text-slate-600 dark:text-slate-400 mt-1">
              Verify Tax Residency Certificate (TRC) + Electronic Form 10F before applying DTAA rate; 115G exemption applies if NR has only 115E investment/LTCG income with full TDS deducted.
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="font-bold flex items-center gap-1.5 text-[#0f2145] dark:text-[#f5d061]">
              <ShieldCheck className="w-3.5 h-3.5" /> Section Crosswalk (1961 → 2025)
            </div>
            <div className="text-slate-600 dark:text-slate-400 mt-1">
              Sec 115BAC → Sec 202 · Sec 87A → Sec 156 · Sec 111A/112A → Sec 196/198 · Sec 234B/234C → Sec 424/425 · Form 26AS/AIS Recon verified.
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">Special Equity CG (111A / 112A)</div>
            <div className="text-slate-600 dark:text-slate-400 mt-1">
              Post 23-Jul-2024: STCG 111A @ 20% (previously 15%) · LTCG 112A @ 12.5% above ₹1,25,000 annual exemption (previously 10% above ₹1,00,000).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
