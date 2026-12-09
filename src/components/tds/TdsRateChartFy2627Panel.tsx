import React, { useMemo, useState } from 'react';
import {
  TDS_CHART_FY26_27_SECTIONS,
  SurchargeEntityCategory,
  TdsChartSectionRow,
  computeTdsWithSurchargeAndCess,
} from '../../utils/statutoryCalculators';
import { getAuraCardProps } from '../../utils/aura3d';
import { Calculator, Printer, Search, ShieldCheck } from 'lucide-react';

interface TdsRateChartFy2627PanelProps {
  fy: string;
}

const ENTITY_OPTIONS: Array<{ value: SurchargeEntityCategory; label: string; slabNote: string }> = [
  { value: 'ForeignCompany', label: 'Foreign Company', slabNote: 'Nil ≤ ₹1Cr · 2% (>₹1Cr–10Cr) · 5% (>₹10Cr)' },
  { value: 'CooperativeSociety', label: 'Co-operative Society', slabNote: 'Nil ≤ ₹1Cr · 7% (>₹1Cr–10Cr) · 12% (>₹10Cr)' },
  { value: 'FirmLlpLocalAuthority', label: 'Firm / LLP / Local Authority', slabNote: 'Nil ≤ ₹1Cr · 12% (>₹1Cr)' },
  { value: 'AopCompaniesOnly', label: 'AOP (Consisting of Companies Only)', slabNote: 'Nil ≤ ₹50L · 10% (>₹50L–1Cr) · 15% (>₹1Cr)' },
  { value: 'IndividualHufAopBoi', label: 'Individual / HUF / AOP / BOI / AJP', slabNote: '10% (>₹50L) · 15% (>₹1Cr) · 25% (>₹2Cr) · 37% (>₹5Cr)' },
  { value: 'Sec196DFii', label: 'FII / FPI u/s 196D / 393(2)', slabNote: '10% (>₹50L) · 15% (>₹1Cr)' },
];

export const TdsRateChartFy2627Panel: React.FC<TdsRateChartFy2627PanelProps> = ({ fy }) => {
  const [groupFilter, setGroupFilter] = useState<'ALL' | TdsChartSectionRow['group']>('ALL');
  const [search, setSearch] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('393-1-6-iii');
  const [grossAmount, setGrossAmount] = useState<number>(1500000);
  const [customRate, setCustomRate] = useState<number>(10);
  const [entityCategory, setEntityCategory] = useState<SurchargeEntityCategory>('IndividualHufAopBoi');
  const [isDefault115Bac, setIsDefault115Bac] = useState(true);
  const [isSpecialIncome111a112Div, setIsSpecialIncome111a112Div] = useState(false);
  const [hasPan, setHasPan] = useState(true);
  const [applySurchargeAndCess, setApplySurchargeAndCess] = useState(false);

  const selectedSection = useMemo(
    () => TDS_CHART_FY26_27_SECTIONS.find((s) => s.id === selectedSectionId) || TDS_CHART_FY26_27_SECTIONS[0],
    [selectedSectionId]
  );

  const handleSelectRow = (row: TdsChartSectionRow) => {
    setSelectedSectionId(row.id);
    setCustomRate(row.rateNumeric);
    setApplySurchargeAndCess(row.group === 'Salary' || row.group === 'NonResident');
  };

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TDS_CHART_FY26_27_SECTIONS.filter((r) => {
      if (groupFilter !== 'ALL' && r.group !== groupFilter) return false;
      if (!q) return true;
      return (
        r.sec2025.toLowerCase().includes(q) ||
        r.sec1961.toLowerCase().includes(q) ||
        r.nature.toLowerCase().includes(q) ||
        r.threshold.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, search]);

  const calc = useMemo(
    () =>
      computeTdsWithSurchargeAndCess({
        amount: grossAmount,
        baseRatePct: customRate,
        entityCategory,
        isDefault115Bac,
        isSpecialIncome111a112Div,
        hasPan,
        is194Qor194O: selectedSection.sec1961 === '194Q' || selectedSection.sec1961 === '194O',
        applySurchargeAndCess,
      }),
    [
      grossAmount,
      customRate,
      entityCategory,
      isDefault115Bac,
      isSpecialIncome111a112Div,
      hasPan,
      selectedSection,
      applySurchargeAndCess,
    ]
  );

  return (
    <div className="aura-stage space-y-4">
      {/* Interactive TDS + Surcharge + 4% Cess Calculator */}
      <div
        {...getAuraCardProps(2.5, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0f2145] p-5 shadow-xs space-y-4"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
              FY 2026-27 (IT Act 2025 Sec 392 / 393) TDS, Surcharge &amp; 4% Cess Simulator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active Context: FY {fy}. Click any chart row below to load its base rate and non-PAN Sec 397(1)(b) guardrails.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" /> Print Chart
          </button>
        </div>

        <div className="aura-card-content grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Selected Section</span>
            <select
              value={selectedSectionId}
              onChange={(e) => {
                const row = TDS_CHART_FY26_27_SECTIONS.find((s) => s.id === e.target.value);
                if (row) handleSelectRow(row);
              }}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold"
            >
              {TDS_CHART_FY26_27_SECTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.sec2025} ({s.sec1961}) — {s.nature.slice(0, 38)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Gross Payment / Credit (₹)</span>
            <input
              type="number"
              min={0}
              value={grossAmount}
              onChange={(e) => setGrossAmount(Number(e.target.value) || 0)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Base TDS Rate (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={customRate}
              onChange={(e) => setCustomRate(Number(e.target.value) || 0)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Payee Category (Surcharge Tier)</span>
            <select
              value={entityCategory}
              onChange={(e) => setEntityCategory(e.target.value as SurchargeEntityCategory)}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-semibold"
            >
              {ENTITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="aura-card-content flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
            <input type="checkbox" checked={hasPan} onChange={(e) => setHasPan(e.target.checked)} />
            <span>Valid PAN Furnished (else Sec 397(1)(b) higher rate)</span>
          </label>
          <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={applySurchargeAndCess}
              onChange={(e) => setApplySurchargeAndCess(e.target.checked)}
            />
            <span>Add Surcharge &amp; 4% H&amp;E Cess (Salary / Non-Resident)</span>
          </label>
          {entityCategory === 'IndividualHufAopBoi' && applySurchargeAndCess && (
            <>
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault115Bac}
                  onChange={(e) => setIsDefault115Bac(e.target.checked)}
                />
                <span>Default Regime 115BAC(1A) (25% Cap)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSpecialIncome111a112Div}
                  onChange={(e) => setIsSpecialIncome111a112Div(e.target.checked)}
                />
                <span>111A / 112 / 112A / Dividend (15% Cap)</span>
              </label>
            </>
          )}
        </div>

        <div className="aura-card-content grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Applied Base Rate</div>
            <div className="text-base font-black text-[#0f2145] dark:text-white font-mono tabular-nums">
              {calc.effectiveBaseRatePct}%
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Base TDS</div>
            <div className="text-base font-black text-slate-900 dark:text-white font-mono tabular-nums">
              ₹ {calc.baseTds.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Surcharge ({calc.surchargeRatePct}%)</div>
            <div className="text-base font-black text-amber-700 dark:text-amber-300 font-mono tabular-nums">
              ₹ {calc.surchargeAmount.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">H&amp;E Cess ({calc.cessRatePct}%)</div>
            <div className="text-base font-black text-slate-800 dark:text-slate-200 font-mono tabular-nums">
              ₹ {calc.cessAmount.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0f2145] text-white">
            <div className="text-[11px] text-[#f5d061]">Total TDS ({calc.effectiveCombinedRatePct}%)</div>
            <div className="text-base font-black font-mono tabular-nums">
              ₹ {calc.totalTdsPayable.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </div>

      {/* Master FY 2026-27 Section Crosswalk Table */}
      <div
        {...getAuraCardProps(2, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
      >
        <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
              Complete TDS Rate Chart FY 2026-27 (IT Act 2025 Clauses 392–393 ↔ IT Act 1961)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Includes new Sec 194T / Clause 393(3)(7) Partner Remuneration &amp; Interest (10% above ₹20,000) and updated thresholds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg text-xs">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'Salary', label: 'Salary 392' },
                  { id: 'Resident', label: 'Resident 393(1)' },
                  { id: 'NonResident', label: 'Non-Res 393(2)' },
                  { id: 'AnyPerson', label: 'Any Person 393(3)' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGroupFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    groupFilter === tab.id
                      ? 'bg-[#0f2145] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 194J, 393, 194T, rent..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 w-56"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
              <tr>
                <th className="py-2.5 px-3">IT Act 2025</th>
                <th className="py-2.5 px-3">IT Act 1961</th>
                <th className="py-2.5 px-3">Nature of Payment</th>
                <th className="py-2.5 px-3">Annual / Single Threshold</th>
                <th className="py-2.5 px-3">Applicable TDS Rate</th>
                <th className="py-2.5 px-3">No-PAN / Sec 397(1)(b)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredSections.map((row) => {
                const active = row.id === selectedSectionId;
                return (
                  <tr
                    key={row.id}
                    onClick={() => handleSelectRow(row)}
                    className={`cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#0f2145]/5 dark:bg-[#1e3a6e]/40 font-semibold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">
                      {row.sec2025}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {row.sec1961}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">
                      <div className="font-semibold">{row.nature}</div>
                      <div className="text-[11px] text-slate-500">{row.group}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {row.threshold}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-emerald-700 dark:text-emerald-400">
                      {row.rateLabel}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-rose-700 dark:text-rose-300">
                      {row.nonPanRateNote}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
