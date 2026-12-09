import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AppState,
  ForeignIncomeEntry,
  FtcComputationRecord,
  ResidentialStatusAssessment,
  TransferPricingTransaction,
} from '../types';
import {
  calculateIndianResidentialStatus,
  compareTwoDtaaJurisdictions,
  computeArmLengthPrice,
  computeForeignTaxCredit,
  DTAA_TREATY_MATRIX,
  GLOBAL_CORPORATE_TAX_PROFILES,
} from '../utils/globalTaxEngine';
import { uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  Building2,
  Calculator,
  Download,
  Globe,
  Info,
  Plus,
  Printer,
  Scale,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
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
import { SuiteKpiCard, SuiteSectionCard } from './ExecutiveDashboardKit';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { getAuraCardProps } from '../utils/aura3d';

interface GlobalTaxSuiteWorkspaceProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tabId: string) => void;
  onSaveForeignIncome: (entry: ForeignIncomeEntry) => void;
  onDeleteForeignIncome: (id: string) => void;
  onSaveResidency: (entry: ResidentialStatusAssessment) => void;
  onSaveFtc: (entry: FtcComputationRecord) => void;
  onDeleteFtc: (id: string) => void;
  onSaveTp: (entry: TransferPricingTransaction) => void;
  onDeleteTp: (id: string) => void;
}

const TAB_DEFS = [
  { id: 'residency', label: 'Residential Status (Sec 6)' },
  { id: 'foreign_income', label: 'Foreign Income & Sched FA' },
  { id: 'dtaa', label: 'DTAA Matrix & Comparator' },
  { id: 'ftc', label: 'FTC & Form 67 (Rule 128)' },
  { id: 'transfer_pricing', label: 'Transfer Pricing & 3CEB' },
  { id: 'global_corp', label: 'Global CIT Matrix' },
  { id: 'structuring', label: 'Business Structuring' },
];

export const GlobalTaxSuiteWorkspace: React.FC<GlobalTaxSuiteWorkspaceProps> = ({
  state,
  activeTab,
  onChangeTab,
  onSaveForeignIncome,
  onDeleteForeignIncome,
  onSaveResidency,
  onSaveFtc,
  onDeleteFtc,
  onSaveTp,
  onDeleteTp,
}) => {
  const { notify } = useUiFeedback();
  const fy = state.ui?.fy || '2025-26';
  const activeClient = state.ui?.client || '';

  // Module 2: Residency Calculator State
  const [resInput, setResInput] = useState({
    assesseeName: (state.clients || []).find((c) => c.code === activeClient)?.name || 'Individual NRI / Expat Assessee',
    citizenship: 'Indian Citizen' as ResidentialStatusAssessment['citizenship'],
    exceptionCategory: 'None' as ResidentialStatusAssessment['exceptionCategory'],
    daysInIndiaPy: 125,
    daysInIndiaPrev4Py: 380,
    daysInIndiaPrev7Py: 740,
    indianSourceIncome: 1800000,
    nonResidentYearsOutOf10: 4,
    statelessTaxStatus: false,
  });

  const liveResidency = useMemo(
    () =>
      calculateIndianResidentialStatus({
        ...resInput,
        code: activeClient || 'GLOBAL',
        fy,
      }),
    [resInput, activeClient, fy]
  );

  // Module 1: Foreign Income Form State
  const [fiForm, setFiForm] = useState({
    countryCode: 'US',
    countryName: 'United States of America (USA)',
    incomeCategory: 'Foreign Dividend' as ForeignIncomeEntry['incomeCategory'],
    currency: 'USD',
    grossForeignAmount: 10000,
    ttBuyingRate: 84.5,
    foreignTaxWithheldInr: 126750,
    accountOrEntityName: 'NASDAQ Brokerage / Custodian A/c',
    treatyArticle: 'Art. 10 (Dividend)',
    remarks: '',
  });

  // Module 3: DTAA State
  const [dtaaSearch, setDtaaSearch] = useState('');
  const [compCountryA, setCompCountryA] = useState('US');
  const [compCountryB, setCompCountryB] = useState('AE');
  const [compHead, setCompHead] = useState<'Dividend' | 'Interest' | 'Royalty' | 'FTS'>('FTS');
  const [compAmount, setCompAmount] = useState(5000000);

  const dtaaComparison = useMemo(
    () => compareTwoDtaaJurisdictions(compCountryA, compCountryB, compHead, compAmount),
    [compCountryA, compCountryB, compHead, compAmount]
  );

  // Module 4: FTC Form 67 State
  const [ftcInput, setFtcInput] = useState({
    countryName: 'United States of America (USA)',
    headOfIncome: 'Dividend / Capital Gains',
    foreignIncomeInr: 1200000,
    foreignTaxPaidInr: 240000,
    totalTaxableIncomeInr: 4800000,
    totalIndianTaxInr: 1150000,
    form67Status: 'Filed Before 139(1)' as FtcComputationRecord['form67Status'],
  });

  const liveFtc = useMemo(
    () =>
      computeForeignTaxCredit({
        ...ftcInput,
        code: activeClient || 'GLOBAL',
        fy,
      }),
    [ftcInput, activeClient, fy]
  );

  // Module 5: Transfer Pricing State
  const [tpInput, setTpInput] = useState({
    aeName: 'North America Parent Inc.',
    aeCountry: 'USA',
    transactionNature: 'IT / ITeS Services' as TransferPricingTransaction['transactionNature'],
    transactionValueInr: 120000000,
    methodSelected: 'TNMM' as TransferPricingTransaction['methodSelected'],
    testedPartyPlicPct: 14.2,
    comparablesStr: '12.5, 14.0, 15.2, 16.8, 18.1, 19.4, 21.0',
    form3cebStatus: 'Drafted' as TransferPricingTransaction['form3cebStatus'],
  });

  const liveTp = useMemo(() => {
    const nums = tpInput.comparablesStr
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((n) => !Number.isNaN(n));
    return computeArmLengthPrice({
      code: activeClient || 'GLOBAL',
      fy,
      aeName: tpInput.aeName,
      aeCountry: tpInput.aeCountry,
      transactionNature: tpInput.transactionNature,
      transactionValueInr: tpInput.transactionValueInr,
      methodSelected: tpInput.methodSelected,
      testedPartyPlicPct: tpInput.testedPartyPlicPct,
      comparableMarginsPct: nums,
      form3cebStatus: tpInput.form3cebStatus,
    });
  }, [tpInput, activeClient, fy]);

  // Module 6: Global CIT Picker
  const [citA, setCitA] = useState('India');
  const [citB, setCitB] = useState('Singapore');

  // Module 7: Structuring selector
  const [structGoal, setStructGoal] = useState<'Expansion (Revenue)' | 'Back-Office / GCC' | 'Market Liaison' | 'IP / Holding'>('Expansion (Revenue)');

  const filteredDtaa = useMemo(() => {
    const q = dtaaSearch.trim().toLowerCase();
    if (!q) return DTAA_TREATY_MATRIX;
    return DTAA_TREATY_MATRIX.filter(
      (d) =>
        d.countryName.toLowerCase().includes(q) ||
        d.countryCode.toLowerCase().includes(q) ||
        d.ftsWht.toLowerCase().includes(q)
    );
  }, [dtaaSearch]);

  const foreignIncomes = useMemo(
    () => (state.globalForeignIncomes || []).filter((x) => !activeClient || x.code === activeClient),
    [state.globalForeignIncomes, activeClient]
  );
  const ftcList = useMemo(
    () => (state.ftcComputations || []).filter((x) => !activeClient || x.code === activeClient),
    [state.ftcComputations, activeClient]
  );
  const tpList = useMemo(
    () => (state.tpTransactions || []).filter((x) => !activeClient || x.code === activeClient),
    [state.tpTransactions, activeClient]
  );

  const handleExportSummary = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(foreignIncomes.length ? foreignIncomes : [liveResidency]), 'Foreign_Income_Residency');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(DTAA_TREATY_MATRIX), 'DTAA_Treaty_Rates');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ftcList.length ? ftcList : [liveFtc]), 'Form67_FTC');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tpList.length ? tpList : [liveTp]), 'Transfer_Pricing_3CEB');
    XLSX.writeFile(wb, `Global_Tax_Advisory_${fy}.xlsx`);
    notify('Global Tax Workbook Exported', 'success', 'Exported Residency, DTAA, Form 67 FTC, and 3CEB TP schedules.');
  };

  return (
    <div className="aura-stage space-y-4">
      {/* Top Sub-Navigation */}
      <SuiteSubTabStrip
        ariaLabel="Global Tax Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={TAB_DEFS}
        rightActions={
          <button
            type="button"
            onClick={handleExportSummary}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Global Tax Excel</span>
          </button>
        }
      />

      {/* Global Tax Executive Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SuiteKpiCard
          label="Residency (Sec 6)"
          value={liveResidency.computedStatus}
          sublabel={`${resInput.daysInIndiaPy} days in India (FY ${fy})`}
          tone={liveResidency.computedStatus === 'ROR' ? 'burgundy' : 'emerald'}
          icon={<Globe className="w-4 h-4" />}
          onClick={() => onChangeTab('residency')}
        />
        <SuiteKpiCard
          label="Foreign Incomes (Sched FA)"
          value={`₹ ${foreignIncomes.reduce((s, f) => s + (f.grossInrAmount || 0), 0).toLocaleString('en-IN')}`}
          sublabel={`${foreignIncomes.length} foreign income record(s)`}
          tone="navy"
          icon={<Calculator className="w-4 h-4" />}
          onClick={() => onChangeTab('foreign_income')}
        />
        <SuiteKpiCard
          label="Form 67 FTC Claimed"
          value={`₹ ${ftcList.reduce((s, f) => s + (f.allowedFtcInr || 0), 0).toLocaleString('en-IN')}`}
          sublabel={`${ftcList.length} Rule 128 computation(s)`}
          tone="emerald"
          icon={<ShieldCheck className="w-4 h-4" />}
          onClick={() => onChangeTab('ftc')}
        />
        <SuiteKpiCard
          label="Transfer Pricing (3CEB)"
          value={tpList.length}
          sublabel={`${DTAA_TREATY_MATRIX.length} DTAA treaties indexed`}
          tone="amber"
          icon={<Scale className="w-4 h-4" />}
          onClick={() => onChangeTab('transfer_pricing')}
        />
      </div>

      {/* Compact Treaty Withholding Benchmark Chart on DTAA Tab */}
      {activeTab === 'dtaa' && (
        <SuiteSectionCard
          title="Key DTAA Treaty Withholding Ceilings (%)"
          subtitle="Benchmark Treaty Ceiling Rates across Top Inbound/Outbound Corridors (Dividend · Interest · Royalty · FTS)"
        >
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={DTAA_TREATY_MATRIX.slice(0, 8).map((d) => ({
                  country: d.countryCode,
                  Dividend: parseFloat(d.dividendWht) || 0,
                  Interest: parseFloat(d.interestWht) || 0,
                  Royalty: parseFloat(d.royaltyWht) || 0,
                  FTS: parseFloat(d.ftsWht) || 0,
                }))}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="country" tick={{ fontSize: 11, fontWeight: 700 }} />
                <YAxis unit="%" tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: any) => [`${v}%`, 'Treaty Ceiling']} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Dividend" fill="#0f2145" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Interest" fill="#059669" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Royalty" fill="#881337" radius={[3, 3, 0, 0]} />
                <Bar dataKey="FTS" fill="#d97706" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SuiteSectionCard>
      )}

      {/* MODULE 2: RESIDENTIAL STATUS */}
      {activeTab === 'residency' && (
        <div className="aura-stage grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div
            {...getAuraCardProps(2, -1)}
            className="aura-suite-card backdrop-blur-md xl:col-span-7 bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3"
          >
            <div className="aura-card-content flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Section 6 Residential Status &amp; Tie-Breaker Calculator (FY {fy})
              </h3>
              <button
                type="button"
                onClick={() => {
                  onSaveResidency({ ...liveResidency, id: `res-${uid()}`, updatedAt: new Date().toISOString() });
                  notify('Residential Assessment Saved', 'success', `Logged ${liveResidency.computedStatus} status for ${liveResidency.assesseeName}.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold cursor-pointer"
              >
                Save Working to Client File
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold">Assessee Name</span>
                <input
                  value={resInput.assesseeName}
                  onChange={(e) => setResInput({ ...resInput, assesseeName: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Citizenship Status</span>
                <select
                  value={resInput.citizenship}
                  onChange={(e) => setResInput({ ...resInput, citizenship: e.target.value as any })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5"
                >
                  <option>Indian Citizen</option>
                  <option>PIO</option>
                  <option>Foreign Citizen</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Sec 6(1) Exception / Visit Category</span>
                <select
                  value={resInput.exceptionCategory}
                  onChange={(e) => setResInput({ ...resInput, exceptionCategory: e.target.value as any })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5"
                >
                  <option>None</option>
                  <option>Employment Abroad / Crew</option>
                  <option>Visiting India (Income &gt; 15L)</option>
                  <option>Visiting India (Income &lt;= 15L)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Days Present in India (Current PY)</span>
                <input
                  type="number"
                  min={0}
                  max={366}
                  value={resInput.daysInIndiaPy}
                  onChange={(e) => setResInput({ ...resInput, daysInIndiaPy: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Days in Preceding 4 PYs</span>
                <input
                  type="number"
                  min={0}
                  value={resInput.daysInIndiaPrev4Py}
                  onChange={(e) => setResInput({ ...resInput, daysInIndiaPrev4Py: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Days in Preceding 7 PYs</span>
                <input
                  type="number"
                  min={0}
                  value={resInput.daysInIndiaPrev7Py}
                  onChange={(e) => setResInput({ ...resInput, daysInIndiaPrev7Py: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">NR Years in Preceding 10 PYs</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={resInput.nonResidentYearsOutOf10}
                  onChange={(e) => setResInput({ ...resInput, nonResidentYearsOutOf10: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Total Indian-Source Income (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={resInput.indianSourceIncome}
                  onChange={(e) => setResInput({ ...resInput, indianSourceIncome: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="flex items-center gap-2 pt-4">
                <input
                  type="checkbox"
                  checked={resInput.statelessTaxStatus}
                  onChange={(e) => setResInput({ ...resInput, statelessTaxStatus: e.target.checked })}
                />
                <span className="font-semibold">Not liable to tax in any other jurisdiction (Sec 6(1A))</span>
              </label>
            </div>
          </div>

          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Computed Determination
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-3xl font-black text-[#881337] dark:text-[#f5d061]">
                  {liveResidency.computedStatus}
                </div>
                <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                  {liveResidency.statutorySection}
                </span>
              </div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {liveResidency.computedStatus === 'ROR'
                  ? 'Resident & Ordinarily Resident — Worldwide income taxable; Schedule FA mandatory'
                  : liveResidency.computedStatus === 'RNOR'
                  ? 'Resident but Not Ordinarily Resident — Indian income + business controlled from India taxable'
                  : 'Non-Resident — Strictly Indian-sourced / received income taxable'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                {liveResidency.reasoning}
              </p>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1 pt-1">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  DTAA Article 4 Dual-Residency Tie-Breaker Sequence:
                </div>
                <div>1. Permanent Home available -&gt; 2. Centre of Vital Interests -&gt; 3. Habitual Abode -&gt; 4. Nationality -&gt; 5. Competent Authority Mutual Agreement.</div>
              </div>
            </div>

            {(state.residentialAssessments || []).length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Saved Assessments ({state.residentialAssessments!.length})
                </div>
                <div className="space-y-1.5 text-xs">
                  {state.residentialAssessments!.slice(0, 6).map((r) => (
                    <div key={r.id} className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-1">
                      <span className="truncate font-semibold">{r.assesseeName} ({r.daysInIndiaPy}d)</span>
                      <span className="font-mono font-bold text-[#881337] dark:text-[#f5d061]">{r.computedStatus}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 1: FOREIGN INCOME & SCHEDULE FA */}
      {activeTab === 'foreign_income' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-3">
              Log Foreign Income, Foreign Bank Account / Equity &amp; Schedule FA / FSI Disclosure
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const grossInr = Math.round(fiForm.grossForeignAmount * fiForm.ttBuyingRate);
                onSaveForeignIncome({
                  id: `fi-${uid()}`,
                  code: activeClient || 'GLOBAL',
                  fy,
                  countryCode: fiForm.countryCode,
                  countryName: fiForm.countryName,
                  incomeCategory: fiForm.incomeCategory,
                  currency: fiForm.currency,
                  grossForeignAmount: fiForm.grossForeignAmount,
                  ttBuyingRate: fiForm.ttBuyingRate,
                  grossInrAmount: grossInr,
                  foreignTaxWithheldInr: fiForm.foreignTaxWithheldInr,
                  accountOrEntityName: fiForm.accountOrEntityName,
                  treatyArticle: fiForm.treatyArticle,
                  remarks: fiForm.remarks,
                  updatedAt: new Date().toISOString(),
                });
                notify('Foreign Income Logged', 'success', `Added ${fiForm.incomeCategory} (${fiForm.countryName}) worth ₹${grossInr.toLocaleString('en-IN')}.`);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Country</span>
                <select
                  value={fiForm.countryCode}
                  onChange={(e) => {
                    const match = DTAA_TREATY_MATRIX.find((d) => d.countryCode === e.target.value);
                    setFiForm({
                      ...fiForm,
                      countryCode: e.target.value,
                      countryName: match?.countryName || e.target.value,
                    });
                  }}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5"
                >
                  {DTAA_TREATY_MATRIX.map((c) => (
                    <option key={c.countryCode} value={c.countryCode}>
                      {c.countryName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Income / Asset Category</span>
                <select
                  value={fiForm.incomeCategory}
                  onChange={(e) => setFiForm({ ...fiForm, incomeCategory: e.target.value as any })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5"
                >
                  <option>Foreign Salary</option>
                  <option>Foreign Business / Profession</option>
                  <option>Foreign Interest</option>
                  <option>Foreign Dividend</option>
                  <option>Foreign Capital Gains</option>
                  <option>Foreign Rental</option>
                  <option>Royalty / FTS</option>
                  <option>Foreign Assets / Account</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Foreign Currency &amp; Gross Amount</span>
                <div className="flex gap-1.5">
                  <input
                    value={fiForm.currency}
                    onChange={(e) => setFiForm({ ...fiForm, currency: e.target.value.toUpperCase() })}
                    className="w-16 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2 py-1.5 font-mono uppercase"
                  />
                  <input
                    type="number"
                    value={fiForm.grossForeignAmount}
                    onChange={(e) => setFiForm({ ...fiForm, grossForeignAmount: Number(e.target.value) || 0 })}
                    className="flex-1 min-w-0 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2 py-1.5 font-mono"
                  />
                </div>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">SBI TT Buying Rate (Rule 115 / 128)</span>
                <input
                  type="number"
                  step="0.01"
                  value={fiForm.ttBuyingRate}
                  onChange={(e) => setFiForm({ ...fiForm, ttBuyingRate: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold">Foreign Institution / Account / Payer Name</span>
                <input
                  required
                  value={fiForm.accountOrEntityName}
                  onChange={(e) => setFiForm({ ...fiForm, accountOrEntityName: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Foreign Tax Withheld (INR Equiv.)</span>
                <input
                  type="number"
                  value={fiForm.foreignTaxWithheldInr}
                  onChange={(e) => setFiForm({ ...fiForm, foreignTaxWithheldInr: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Schedule FSI / FA Entry</span>
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">Country &amp; Category</th>
                    <th className="py-2.5 px-3">Account / Payer</th>
                    <th className="py-2.5 px-3 text-right font-mono">Foreign Amt</th>
                    <th className="py-2.5 px-3 text-right font-mono">TT Rate</th>
                    <th className="py-2.5 px-3 text-right font-mono">INR Gross (₹)</th>
                    <th className="py-2.5 px-3 text-right font-mono">Foreign Tax (₹)</th>
                    <th className="py-2.5 px-3 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {foreignIncomes.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No foreign income or Schedule FA assets recorded yet for FY {fy}. Add an entry above.
                      </td>
                    </tr>
                  ) : (
                    foreignIncomes.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold">{item.incomeCategory}</div>
                          <div className="text-[11px] text-slate-500">{item.countryName} · {item.treatyArticle}</div>
                        </td>
                        <td className="py-2.5 px-3">{item.accountOrEntityName}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {item.currency} {item.grossForeignAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{item.ttBuyingRate}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          ₹ {item.grossInrAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          ₹ {item.foreignTaxWithheldInr.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button type="button" onClick={() => onDeleteForeignIncome(item.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 3: DTAA MATRIX & COMPARATOR */}
      {activeTab === 'dtaa' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Side-by-Side Treaty vs Domestic (Sec 115A) Comparison Engine
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Jurisdiction A</span>
                <select value={compCountryA} onChange={(e) => setCompCountryA(e.target.value)} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5">
                  {DTAA_TREATY_MATRIX.map((c) => <option key={c.countryCode} value={c.countryCode}>{c.countryName}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Jurisdiction B</span>
                <select value={compCountryB} onChange={(e) => setCompCountryB(e.target.value)} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5">
                  {DTAA_TREATY_MATRIX.map((c) => <option key={c.countryCode} value={c.countryCode}>{c.countryName}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Income Stream</span>
                <select value={compHead} onChange={(e) => setCompHead(e.target.value as any)} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5">
                  <option value="Dividend">Dividend (Art. 10)</option>
                  <option value="Interest">Interest (Art. 11)</option>
                  <option value="Royalty">Royalty (Art. 12)</option>
                  <option value="FTS">Fees for Technical Services</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Gross Remittance (₹)</span>
                <input type="number" value={compAmount} onChange={(e) => setCompAmount(Number(e.target.value) || 0)} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2">
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 bg-slate-50 dark:bg-slate-800/60">
                <div className="font-bold text-slate-600 dark:text-slate-300">Domestic Sec 115A (No TRC)</div>
                <div className="text-lg font-extrabold font-mono mt-1">{dtaaComparison.domesticIndianWhtPct}% · ₹ {dtaaComparison.taxUnderDomesticInr.toLocaleString('en-IN')}</div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="font-bold text-[#881337] dark:text-[#f5d061]">{dtaaComparison.countryA.countryName}</div>
                <div className="text-lg font-extrabold font-mono mt-1">{dtaaComparison.effectiveRateA}% · ₹ {dtaaComparison.taxUnderAInr.toLocaleString('en-IN')}</div>
                <div className="text-[11px] text-slate-500 mt-1">{dtaaComparison.countryA.mliAndLobNotes}</div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="font-bold text-[#881337] dark:text-[#f5d061]">{dtaaComparison.countryB.countryName}</div>
                <div className="text-lg font-extrabold font-mono mt-1">{dtaaComparison.effectiveRateB}% · ₹ {dtaaComparison.taxUnderBInr.toLocaleString('en-IN')}</div>
                <div className="text-[11px] text-slate-500 mt-1">{dtaaComparison.countryB.mliAndLobNotes}</div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Bilateral Treaty Rate Matrix (8 Key Partners)</h3>
              <input
                value={dtaaSearch}
                onChange={(e) => setDtaaSearch(e.target.value)}
                placeholder="Search country or Make Available..."
                className="border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-1.5 text-xs w-64"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3">Country</th>
                    <th className="py-2 px-3">Dividend</th>
                    <th className="py-2 px-3">Interest</th>
                    <th className="py-2 px-3">Royalty</th>
                    <th className="py-2 px-3">FTS / Technical</th>
                    <th className="py-2 px-3">PE &amp; MLI / LOB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredDtaa.map((d) => (
                    <tr key={d.countryCode}>
                      <td className="py-2.5 px-3 font-bold">{d.countryName}<div className="text-[10.5px] font-normal text-slate-500">{d.effectiveSince}</div></td>
                      <td className="py-2.5 px-3">{d.dividendWht}</td>
                      <td className="py-2.5 px-3">{d.interestWht}</td>
                      <td className="py-2.5 px-3">{d.royaltyWht}</td>
                      <td className="py-2.5 px-3">{d.ftsWht}</td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">{d.peThreshold} · {d.mliAndLobNotes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 4: FTC & FORM 67 */}
      {activeTab === 'ftc' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Rule 128 Foreign Tax Credit (Form 67 / Schedule TR &amp; FSI)</h3>
              <button
                type="button"
                onClick={() => {
                  onSaveFtc({ ...liveFtc, id: `ftc-${uid()}`, updatedAt: new Date().toISOString() });
                  notify('FTC Working Saved', 'success', `Allowed FTC ₹${liveFtc.allowedFtcInr.toLocaleString('en-IN')} added to Form 67 Register.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold cursor-pointer"
              >
                Save to Form 67 Ledger
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Source Country</span>
                <input value={ftcInput.countryName} onChange={(e) => setFtcInput({ ...ftcInput, countryName: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Foreign Income Included in ITR (₹)</span>
                <input type="number" value={ftcInput.foreignIncomeInr} onChange={(e) => setFtcInput({ ...ftcInput, foreignIncomeInr: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Foreign Tax Paid / Withheld (₹)</span>
                <input type="number" value={ftcInput.foreignTaxPaidInr} onChange={(e) => setFtcInput({ ...ftcInput, foreignTaxPaidInr: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Total Indian Taxable Income (₹)</span>
                <input type="number" value={ftcInput.totalTaxableIncomeInr} onChange={(e) => setFtcInput({ ...ftcInput, totalTaxableIncomeInr: Number(e.target.value) || 1 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Total Indian Tax Payable Before FTC (₹)</span>
                <input type="number" value={ftcInput.totalIndianTaxInr} onChange={(e) => setFtcInput({ ...ftcInput, totalIndianTaxInr: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Form 67 Status</span>
                <select value={ftcInput.form67Status} onChange={(e) => setFtcInput({ ...ftcInput, form67Status: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5">
                  <option>Pending</option>
                  <option>Filed Before 139(1)</option>
                  <option>Filed with Belated/Revised</option>
                  <option>Reviewed</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Effective Indian Rate</div>
                <div className="text-base font-extrabold font-mono mt-0.5">{liveFtc.effectiveIndianRatePct}%</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Indian Tax Attributable</div>
                <div className="text-base font-extrabold font-mono mt-0.5">₹ {liveFtc.indianTaxAttributable.toLocaleString('en-IN')}</div>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                <div className="text-emerald-700 dark:text-emerald-300 font-semibold">Allowed FTC Credit (Lower)</div>
                <div className="text-base font-extrabold font-mono text-emerald-800 dark:text-emerald-200 mt-0.5">₹ {liveFtc.allowedFtcInr.toLocaleString('en-IN')}</div>
              </div>
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                <div className="text-amber-700 dark:text-amber-300 font-semibold">Unrelieved Excess (Lapses)</div>
                <div className="text-base font-extrabold font-mono text-amber-800 dark:text-amber-200 mt-0.5">₹ {liveFtc.excessUnrelievedInr.toLocaleString('en-IN')}</div>
              </div>
            </div>
          </div>
          {ftcList.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3">Country</th>
                    <th className="py-2 px-3 text-right font-mono">Foreign Inc (₹)</th>
                    <th className="py-2 px-3 text-right font-mono">Foreign Tax (₹)</th>
                    <th className="py-2 px-3 text-right font-mono">Indian Attrib (₹)</th>
                    <th className="py-2 px-3 text-right font-mono">Allowed FTC (₹)</th>
                    <th className="py-2 px-3">Form 67</th>
                    <th className="py-2 px-3 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {ftcList.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 px-3 font-bold">{f.countryName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{f.foreignIncomeInr.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{f.foreignTaxPaidInr.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{f.indianTaxAttributable.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">{f.allowedFtcInr.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3">{f.form67Status}</td>
                      <td className="py-2 px-3 text-center">
                        <button type="button" onClick={() => onDeleteFtc(f.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODULE 5: TRANSFER PRICING & FORM 3CEB */}
      {activeTab === 'transfer_pricing' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Transfer Pricing Arm&apos;s Length Price &amp; Rule 10CA Range Benchmarking (Form 3CEB)</h3>
              <button
                type="button"
                onClick={() => {
                  onSaveTp({ ...liveTp, id: `tp-${uid()}`, updatedAt: new Date().toISOString() });
                  notify('TP Transaction Logged', 'success', `Logged ${liveTp.aeName} (${liveTp.methodSelected}) to Form 3CEB register.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold cursor-pointer"
              >
                Save to 3CEB Register
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Associated Enterprise (AE)</span>
                <input value={tpInput.aeName} onChange={(e) => setTpInput({ ...tpInput, aeName: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">AE Jurisdiction</span>
                <input value={tpInput.aeCountry} onChange={(e) => setTpInput({ ...tpInput, aeCountry: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ALP Method (Sec 92C)</span>
                <select value={tpInput.methodSelected} onChange={(e) => setTpInput({ ...tpInput, methodSelected: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-bold">
                  <option value="TNMM">TNMM (Transactional Net Margin)</option>
                  <option value="CUP">CUP (Comparable Uncontrolled Price)</option>
                  <option value="RPM">RPM (Resale Price Method)</option>
                  <option value="CPM">CPM (Cost Plus Method)</option>
                  <option value="PSM">PSM (Profit Split Method)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Transaction Value (INR)</span>
                <input type="number" value={tpInput.transactionValueInr} onChange={(e) => setTpInput({ ...tpInput, transactionValueInr: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Tested Party PLI Margin (%)</span>
                <input type="number" step="0.1" value={tpInput.testedPartyPlicPct} onChange={(e) => setTpInput({ ...tpInput, testedPartyPlicPct: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1 lg:col-span-2">
                <span className="font-semibold">Comparable Dataset Margins (% comma-separated, &gt;=6 for Rule 10CA range)</span>
                <input value={tpInput.comparablesStr} onChange={(e) => setTpInput({ ...tpInput, comparablesStr: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Form 3CEB Status</span>
                <select value={tpInput.form3cebStatus} onChange={(e) => setTpInput({ ...tpInput, form3cebStatus: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5">
                  <option>Pending</option>
                  <option>Drafted</option>
                  <option>Certified (CA)</option>
                  <option>Filed</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">35th–65th Interquartile Range</div>
                <div className="text-base font-extrabold font-mono mt-0.5">{liveTp.interquartileLowPct}% – {liveTp.interquartileHighPct}%</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Arm&apos;s Length Median</div>
                <div className="text-base font-extrabold font-mono mt-0.5">{liveTp.armLengthMedianPct}%</div>
              </div>
              <div className={`p-3 rounded-lg border ${liveTp.inRange ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
                <div className="font-semibold">Arm&apos;s Length Compliance</div>
                <div className="text-base font-extrabold mt-0.5">{liveTp.inRange ? 'Within ALP Range' : 'Outside Range — Adj Needed'}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Median Adjustment (Sec 92)</div>
                <div className="text-base font-extrabold font-mono mt-0.5">₹ {liveTp.tpAdjustmentInr.toLocaleString('en-IN')}</div>
              </div>
            </div>
          </div>
          {tpList.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3">AE &amp; Country</th>
                    <th className="py-2 px-3">Method &amp; Nature</th>
                    <th className="py-2 px-3 text-right font-mono">Value (₹)</th>
                    <th className="py-2 px-3 text-right font-mono">PLI / Range</th>
                    <th className="py-2 px-3 text-right font-mono">TP Adj (₹)</th>
                    <th className="py-2 px-3">3CEB Status</th>
                    <th className="py-2 px-3 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {tpList.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 px-3 font-bold">{t.aeName} ({t.aeCountry})</td>
                      <td className="py-2 px-3">{t.methodSelected} · {t.transactionNature}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{t.transactionValueInr.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono">{t.testedPartyPlicPct}% ({t.interquartileLowPct}–{t.interquartileHighPct}%)</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{t.tpAdjustmentInr.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3">{t.form3cebStatus}</td>
                      <td className="py-2 px-3 text-center">
                        <button type="button" onClick={() => onDeleteTp(t.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODULE 6: GLOBAL CORPORATE TAX MATRIX */}
      {activeTab === 'global_corp' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Global Corporate Taxation Benchmark (8 Key Jurisdictions)</h3>
              <div className="flex items-center gap-2 text-xs">
                <select value={citA} onChange={(e) => setCitA(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1">
                  {GLOBAL_CORPORATE_TAX_PROFILES.map((p) => <option key={p.country}>{p.country}</option>)}
                </select>
                <span>vs</span>
                <select value={citB} onChange={(e) => setCitB(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1">
                  {GLOBAL_CORPORATE_TAX_PROFILES.map((p) => <option key={p.country}>{p.country}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {[citA, citB].map((name, idx) => {
                const prof = GLOBAL_CORPORATE_TAX_PROFILES.find((p) => p.country === name) || GLOBAL_CORPORATE_TAX_PROFILES[0];
                return (
                  <div key={`${name}-${idx}`} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5">
                    <div className="font-extrabold text-sm text-[#881337] dark:text-[#f5d061]">{prof.country}</div>
                    <div><strong>Statutory CIT:</strong> {prof.statutoryCitRate}</div>
                    <div><strong>Pillar Two / Min Tax:</strong> {prof.pillarTwoNote}</div>
                    <div><strong>Dividend WHT:</strong> {prof.dividendWhtDefault}</div>
                    <div><strong>Capital Gains:</strong> {prof.capitalGainsRule}</div>
                    <div><strong>Losses:</strong> {prof.lossCarryForward}</div>
                    <div><strong>GST / VAT &amp; Due Date:</strong> {prof.indirectTax} · {prof.returnDeadline}</div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2 px-3">Jurisdiction</th>
                  <th className="py-2 px-3">Headline CIT</th>
                  <th className="py-2 px-3">WHT (Dividend)</th>
                  <th className="py-2 px-3">Loss Carryforward</th>
                  <th className="py-2 px-3">VAT/GST &amp; Filing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {GLOBAL_CORPORATE_TAX_PROFILES.map((p) => (
                  <tr key={p.country}>
                    <td className="py-2.5 px-3 font-bold">{p.country}</td>
                    <td className="py-2.5 px-3">{p.statutoryCitRate}</td>
                    <td className="py-2.5 px-3">{p.dividendWhtDefault}</td>
                    <td className="py-2.5 px-3">{p.lossCarryForward}</td>
                    <td className="py-2.5 px-3">{p.indirectTax} · {p.returnDeadline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 7: INTERNATIONAL BUSINESS STRUCTURING */}
      {activeTab === 'structuring' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">International Business Structuring &amp; Substance Matrix</h3>
              <p className="text-xs text-slate-500">Objective comparison across PE exposure, repatriation WHT, FEMA / RBI norms, and GAAR/POEM compliance.</p>
            </div>
            <select value={structGoal} onChange={(e) => setStructGoal(e.target.value as any)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold">
              <option>Expansion (Revenue)</option>
              <option>Back-Office / GCC</option>
              <option>Market Liaison</option>
              <option>IP / Holding</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3">Entity Structure</th>
                  <th className="py-2.5 px-3">Taxation &amp; CIT Rate</th>
                  <th className="py-2.5 px-3">PE / POEM Risk</th>
                  <th className="py-2.5 px-3">Repatriation Mechanism</th>
                  <th className="py-2.5 px-3">Substance &amp; Beneficial Ownership</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                <tr>
                  <td className="py-2.5 px-3 font-bold">Wholly Owned Subsidiary (WOS)</td>
                  <td className="py-2.5 px-3">Domestic Co rate (e.g. 25.168% u/s 115BAA in India)</td>
                  <td className="py-2.5 px-3">Independent legal entity; guard against POEM if foreign directors control</td>
                  <td className="py-2.5 px-3">Dividend subject to DTAA WHT + Form 15CA/15CB; TP applies</td>
                  <td className="py-2.5 px-3">Ring-fenced liability; board meetings &amp; local employees establish substance</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">Branch Office (BO)</td>
                  <td className="py-2.5 px-3">Taxed as Foreign Co (35% + SC &amp; Cess in India)</td>
                  <td className="py-2.5 px-3">Inherent Permanent Establishment (PE)</td>
                  <td className="py-2.5 px-3">Surplus remittance without Dividend WHT (after tax audit)</td>
                  <td className="py-2.5 px-3">Requires RBI AD-I Bank approval; no separate legal shield</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">Liaison Office (LO)</td>
                  <td className="py-2.5 px-3">Non-commercial; Form 49C annual statement</td>
                  <td className="py-2.5 px-3">Preparatory / auxiliary exempt unless negotiating contracts</td>
                  <td className="py-2.5 px-3">Funded purely via inward parent remittances</td>
                  <td className="py-2.5 px-3">Strictly prohibited from earning commercial revenue in host country</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">Project Office (PO)</td>
                  <td className="py-2.5 px-3">Taxed as Foreign Co on India-attributable project profits</td>
                  <td className="py-2.5 px-3">Installation / Construction PE if exceeding treaty days (e.g. 6m/183d)</td>
                  <td className="py-2.5 px-3">Permitted interim / final project surplus remittance</td>
                  <td className="py-2.5 px-3">Dedicated EPC / turnkey contract execution vehicle</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">Regional Holding Co</td>
                  <td className="py-2.5 px-3">Jurisdiction participation exemptions</td>
                  <td className="py-2.5 px-3">High MLI PPT, LOB &amp; GAAR scrutiny if lacking staff/premises</td>
                  <td className="py-2.5 px-3">Treaty dividend/CG relief hinges on Beneficial Ownership</td>
                  <td className="py-2.5 px-3">Recommended only with genuine HQ governance &amp; substance</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-[11px] flex items-start gap-2 text-slate-600 dark:text-slate-300">
            <Info className="w-4 h-4 text-[#881337] shrink-0 mt-0.5" />
            <span>
              <strong>Advisory Disclaimer:</strong> Cross-border structuring requires entity-specific FEMA/ODI/FDI, MLI Principal Purpose Test, POEM, and local corporate law sign-off. For <strong>{structGoal}</strong>, evaluate substantive commercial rationale before incorporation.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
