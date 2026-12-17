import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AppState,
  AppUser,
  BoardResolutionRecord,
  CompanyTaxComputationRecord,
  CorporateDisallowanceRecord,
  RocFilingRecord,
  StatutoryRegisterEntry,
} from '../types';
import {
  calculateCorporateDisallowance,
  COMPANY_ANNUAL_COMPLIANCE_CATALOG,
  computeCorporateTaxAndMat,
  getCorporateBaseRateAndSurcharge,
} from '../utils/companyTaxEngine';
import { computeFixedAssetScheduleSummary } from '../utils/fixedAssetDepreciationEngine';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import { FixedAssetDepreciationSchedule } from './shared/FixedAssetDepreciationSchedule';
import { uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  Award,
  BookOpen,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Download,
  FileCheck2,
  Gavel,
  LayoutDashboard,
  Plus,
  Scale,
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
  Cell,
} from 'recharts';
import { SuiteKpiCard, SuiteSectionCard } from './ExecutiveDashboardKit';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { getAuraCardProps } from '../utils/aura3d';
import { SuiteAiSpecialistBanner } from './ai/SuiteAiSpecialistBanner';

interface CompanyTaxSuiteWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  activeTab: string;
  onChangeTab: (tabId: string) => void;
  onSaveCompanyTax: (rec: CompanyTaxComputationRecord) => void;
  onDeleteCompanyTax: (id: string) => void;
  onSaveDisallowance: (rec: CorporateDisallowanceRecord) => void;
  onDeleteDisallowance: (id: string) => void;
  onSaveResolution: (rec: BoardResolutionRecord) => void;
  onSaveRegisterEntry: (rec: StatutoryRegisterEntry) => void;
  onAddRocFiling: (rec: RocFilingRecord) => void;
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onOpenItr6Workbench?: () => void;
}

const COMP_TABS = [
  { id: 'dashboard', label: 'Corporate Hub' },
  { id: 'tax_mat', label: 'Tax & MAT (115JB / 115BAA)' },
  { id: 'assets_dep', label: 'Fixed Assets & Dep (Sch II / IT)' },
  { id: 'disallowances', label: '43B(h) · 40(a) · 14A' },
  { id: 'mca_filings', label: 'MCA / ROC Filings' },
  { id: 'resolutions_registers', label: 'Board & Statutory Registers' },
  { id: 'calendar', label: 'Annual Calendar & ITR-6' },
];

export const CompanyTaxSuiteWorkspace: React.FC<CompanyTaxSuiteWorkspaceProps> = ({
  state,
  currentUser,
  activeTab,
  onChangeTab,
  onSaveCompanyTax,
  onDeleteCompanyTax,
  onSaveDisallowance,
  onDeleteDisallowance,
  onSaveResolution,
  onSaveRegisterEntry,
  onAddRocFiling,
  onMutateState,
  onOpenItr6Workbench,
}) => {
  const { notify } = useUiFeedback();
  const fy = state.ui?.fy || '2025-26';
  const activeClientCode = state.ui?.client || '';

  const corporateClients = useMemo(
    () => (state.clients || []).filter((c) => c.category === 'Corporate' || Boolean(c.cin)),
    [state.clients]
  );

  const selectedCompany = useMemo(
    () => corporateClients.find((c) => c.code === activeClientCode) || corporateClients[0],
    [corporateClients, activeClientCode]
  );

  // Tax & MAT Calculator State
  const [taxForm, setTaxForm] = useState({
    companyName: selectedCompany?.name || 'Acme Corporate Pvt Ltd',
    cin: selectedCompany?.cin || 'U72900MH2020PTC341200',
    pan: selectedCompany?.pan || 'AABCA1234F',
    companyType: 'Domestic u/s 115BAA (22%)' as CompanyTaxComputationRecord['companyType'],
    turnoverPrevFy: 45000000,
    netProfitAsPerPnl: 12000000,
    disallowancesTotal: 450000,
    deductionsChapViaTotal: 0,
    bookProfitAdjustments: 0,
    matCreditOpening: 0,
    advanceTaxPaid: 2200000,
    tdsTcsCredit: 380000,
  });

  const liveTax = useMemo(
    () =>
      computeCorporateTaxAndMat({
        ...taxForm,
        code: activeClientCode || selectedCompany?.code || 'CORP',
        fy,
      }),
    [taxForm, activeClientCode, selectedCompany, fy]
  );

  // Disallowance form
  const [disForm, setDisForm] = useState({
    sectionCode: '43B(h) MSME' as CorporateDisallowanceRecord['sectionCode'],
    particulars: 'Micro/Small Supplier invoice unpaid beyond 45 days on 31 Mar',
    expenseClaimed: 320000,
    netProfit198: 12000000,
  });

  const liveDis = useMemo(
    () =>
      calculateCorporateDisallowance({
        sectionCode: disForm.sectionCode,
        expenseOrInvestmentAmount: disForm.expenseClaimed,
        netProfit198: disForm.netProfit198,
      }),
    [disForm]
  );

  // MCA Form quick log
  const [rocForm, setRocForm] = useState({
    form: 'AOC-4' as RocFilingRecord['form'],
    dueDate: `${parseInt(fy, 10) + 1}-10-29`,
    srn: '',
    status: 'Not Started' as RocFilingRecord['status'],
    remarks: 'Financial statements & Board Report',
  });

  // Resolution form
  const [resForm, setResForm] = useState({
    meetingType: 'Board Meeting' as BoardResolutionRecord['meetingType'],
    meetingDate: `${parseInt(fy, 10)}-09-15`,
    resolutionNo: `BM/${fy}/04`,
    subject: 'Approval of Audited Financial Statements, Director Report & Tax Audit',
    mcaFormTriggered: 'AOC-4 / MGT-7',
  });

  // Register entry
  const [regForm, setRegForm] = useState({
    registerName: 'MBP-4 (Contracts Sec 189)' as StatutoryRegisterEntry['registerName'],
    entryDate: `${parseInt(fy, 10)}-09-15`,
    counterpartyOrMember: 'Director / Related Party Entity',
    particulars: 'Related party service agreement on arm’s length pricing',
    amountOrShares: '₹ 18,00,000 p.a.',
    folioOrDin: 'DIN 08214590',
  });

  const scopedTaxRecs = useMemo(
    () => (state.companyTaxRecords || []).filter((r) => !activeClientCode || r.code === activeClientCode),
    [state.companyTaxRecords, activeClientCode]
  );
  const scopedDis = useMemo(
    () => (state.corporateDisallowances || []).filter((r) => !activeClientCode || r.code === activeClientCode),
    [state.corporateDisallowances, activeClientCode]
  );
  const scopedRoc = useMemo(
    () => (state.rocFilings || []).filter((r) => !activeClientCode || r.code === activeClientCode),
    [state.rocFilings, activeClientCode]
  );
  const scopedRes = useMemo(
    () => (state.boardResolutions || []).filter((r) => !activeClientCode || r.code === activeClientCode),
    [state.boardResolutions, activeClientCode]
  );
  const scopedReg = useMemo(
    () => (state.statutoryRegisters || []).filter((r) => !activeClientCode || r.code === activeClientCode),
    [state.statutoryRegisters, activeClientCode]
  );

  const corpRates = useMemo(
    () => getCorporateBaseRateAndSurcharge(taxForm.companyType, liveTax.taxableNormalIncome, false),
    [taxForm.companyType, liveTax.taxableNormalIncome]
  );
  const corpEffectiveTaxRatePct = useMemo(
    () => Number((corpRates.baseRatePct * (1 + corpRates.surchargePct / 100) * (1 + corpRates.cessPct / 100)).toFixed(3)),
    [corpRates]
  );

  const handleExportCorporatePack = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(scopedTaxRecs.length ? scopedTaxRecs : [liveTax]), 'Corporate_Tax_MAT');
    const scopedAssets = (state.fixedAssets || []).filter(
      (a) => a.fy === fy && (!activeClientCode || a.code === activeClientCode)
    );
    const govAct = determineGoverningTaxAct({ fy, yearMode: state.ui?.yearMode || 'fy', ty: state.ui?.ty }).governingAct;
    const faSummary = computeFixedAssetScheduleSummary({
      assets: scopedAssets,
      fy,
      governingAct: govAct,
      effectiveTaxRatePct: corpEffectiveTaxRatePct,
      allowAdditionalDep: !taxForm.companyType.includes('115BAA') && !taxForm.companyType.includes('115BAB'),
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        faSummary.taxSchedule.blockRows.map((b) => ({
          Block: b.blockCategory,
          RatePct: b.statutoryRatePct,
          OpeningWDV: b.openingWdvTax,
          Add180Plus: b.additions180Plus,
          AddUnder180: b.additionsUnder180,
          Deletions: b.deletionsMoneyPayable,
          TotalITDep: b.totalTaxDepreciation,
          ClosingWDV: b.closingWdvTax,
        }))
      ),
      'Fixed_Assets_IT_Block'
    );
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(scopedDis), 'Disallowances_3CD');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(scopedRoc), 'MCA_ROC_Filings');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(COMPANY_ANNUAL_COMPLIANCE_CATALOG), 'Annual_Calendar');
    XLSX.writeFile(wb, `Company_Tax_MCA_${fy}.xlsx`);
    notify('Corporate Pack Exported', 'success', 'Exported Tax/MAT, Fixed Asset Block WDV, Disallowances, MCA ROC & Annual Calendar.');
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation Strip */}
      <SuiteSubTabStrip
        ariaLabel="Company Tax Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={COMP_TABS}
        rightActions={
          <>
            {onOpenItr6Workbench && (
              <button
                type="button"
                onClick={onOpenItr6Workbench}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Open ITR-6 Workbench
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCorporatePack}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Corporate Pack</span>
            </button>
          </>
        }
      />

      {/* DASHBOARD — Deep Amethyst Violet (#6950A2) & Soft Lavender (#B2A2D8) */}
      {activeTab === 'dashboard' && (
        <div className="aura-stage space-y-4">
          <SuiteAiSpecialistBanner
            suiteKind="corporate"
            clientCode={selectedCompany?.code || activeClientCode || 'GENERAL'}
            fy={fy}
            currentUser={currentUser}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <SuiteKpiCard
              label="Corporate / LLP Portfolio"
              value={corporateClients.length}
              sublabel="CIN / Corporate PAN master synced"
              accentColor="#6950A2"
              icon={<Building2 className="w-4 h-4" />}
            />
            <SuiteKpiCard
              label="Tax & MAT Assessments"
              value={scopedTaxRecs.length}
              sublabel="115BAA / 115BAB / 115JB saved"
              accentColor="#B2A2D8"
              icon={<Calculator className="w-4 h-4" />}
              onClick={() => onChangeTab('tax_mat')}
            />
            <SuiteKpiCard
              label="Statutory Disallowances"
              value={`₹ ${scopedDis.reduce((s, d) => s + d.disallowedAmount, 0).toLocaleString('en-IN')}`}
              sublabel="43B(h) · 40(a) · 14A · 40A(3)"
              accentColor="#963D59"
              icon={<Scale className="w-4 h-4" />}
              onClick={() => onChangeTab('disallowances')}
            />
            <SuiteKpiCard
              label="MCA / ROC Filings Tracked"
              value={scopedRoc.length}
              sublabel="AOC-4 · MGT-7 · DPT-3 · DIR-3 KYC"
              accentColor="#16835B"
              icon={<FileCheck2 className="w-4 h-4" />}
              onClick={() => onChangeTab('mca_filings')}
            />
          </div>

          {/* Director DIN / DSC Expiry, Board Resolutions & Statutory Registers Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#6950A2] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6950A2]">Director DIN / DSC Expiry</div>
                <div className="font-semibold text-[#18243A] mt-0.5">
                  {(state.dscTokens || []).length} DSC token(s) monitored
                </div>
              </div>
              <button type="button" onClick={() => onChangeTab('mca_filings')} className="px-2.5 py-1 rounded-lg bg-[#F5F2FB] text-[#6950A2] font-bold cursor-pointer">
                DIR-3 KYC →
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#6950A2] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6950A2]">Board &amp; Statutory Registers</div>
                <div className="font-semibold text-[#18243A] mt-0.5">
                  {(state.boardResolutions || []).length} resolutions · {(state.statutoryRegisters || []).length} register entries
                </div>
              </div>
              <button type="button" onClick={() => onChangeTab('resolutions_registers')} className="px-2.5 py-1 rounded-lg bg-[#F5F2FB] text-[#6950A2] font-bold cursor-pointer">
                Registers →
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#6950A2] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6950A2]">Annual Calendar &amp; ITR-6</div>
                <div className="font-semibold text-[#18243A] mt-0.5">
                  AGM, AOC-4 (30d) &amp; MGT-7 (60d) due tracking
                </div>
              </div>
              <button type="button" onClick={() => onChangeTab('calendar')} className="px-2.5 py-1 rounded-lg bg-[#F5F2FB] text-[#6950A2] font-bold cursor-pointer">
                Calendar →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SuiteSectionCard
              title="Live Corporate Tax vs MAT Liability Comparison"
              subtitle={`${liveTax.companyName} · Normal Regime (${liveTax.companyType}) vs Sec 115JB MAT`}
              accentColor="#6950A2"
            >
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { regime: 'Normal Tax', amount: Math.round(liveTax.normalTaxTotal || 0) },
                      { regime: 'MAT (115JB)', amount: Math.round(liveTax.matTaxTotal || 0) },
                      { regime: 'Higher Payable', amount: Math.round(liveTax.finalTaxPayable || 0) },
                      { regime: 'Net Balance Due', amount: Math.round(Math.max(0, liveTax.netPayableOrRefund || 0)) },
                    ]}
                    margin={{ top: 8, right: 12, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="regime" tick={{ fontSize: 11, fontWeight: 600 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [`₹ ${Number(v || 0).toLocaleString('en-IN')}`, 'Tax (₹)']} />
                    <Bar dataKey="amount" radius={[4, 4, 0, 0]} barSize={34}>
                      <Cell fill="#6950A2" />
                      <Cell fill="#B2A2D8" />
                      <Cell fill="#102B60" />
                      <Cell fill="#16835B" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SuiteSectionCard>

            <SuiteSectionCard
              title="MCA / ROC Annual Filing Pipeline"
              subtitle="Distribution of Statutory ROC Filings (AOC-4, MGT-7, DPT-3, MSME-1)"
              accentColor="#6950A2"
            >
              {scopedRoc.length === 0 ? (
                <div className="h-48 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-center text-xs text-slate-500">
                  Log AOC-4 / MGT-7 filings under MCA / ROC Filings tab to track SRN compliance.
                </div>
              ) : (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(['Filed', 'Pending', 'Not Started'] as const).map((st) => ({
                        status: st,
                        count: scopedRoc.filter((r) => r.status === st).length,
                      }))}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="status" tick={{ fontSize: 11, fontWeight: 600 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => [`${v} filing(s)`, 'ROC Forms']} />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={36}>
                        <Cell fill="#16835B" />
                        <Cell fill="#B17A27" />
                        <Cell fill="#B2A2D8" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SuiteSectionCard>
          </div>

          <div
            {...getAuraCardProps(2, -1)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2"
          >
            <h3 className="aura-card-content text-sm font-extrabold">Corporate Master &amp; Entity Profiles</h3>
            {corporateClients.length === 0 ? (
              <p className="aura-card-content text-xs text-slate-500">No Corporate / CIN clients detected in Client Master yet. Use the Tax &amp; MAT calculator directly or add a Corporate client in Utilities.</p>
            ) : (
              <div className="aura-card-content overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3">Code &amp; Company Name</th>
                      <th className="py-2 px-3 font-mono">CIN</th>
                      <th className="py-2 px-3 font-mono">PAN</th>
                      <th className="py-2 px-3 font-mono">TAN</th>
                      <th className="py-2 px-3">Signatory</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {corporateClients.map((c) => (
                      <tr key={c.code}>
                        <td className="py-2 px-3 font-bold">{c.code} · {c.name}</td>
                        <td className="py-2 px-3 font-mono">{c.cin || '—'}</td>
                        <td className="py-2 px-3 font-mono">{c.pan || '—'}</td>
                        <td className="py-2 px-3 font-mono">{c.tan || '—'}</td>
                        <td className="py-2 px-3">{c.authorizedSignatory || c.contactPerson || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAX & MAT (115JB / 115BAA / 115BAB) */}
      {activeTab === 'tax_mat' && (
        <div className="aura-stage space-y-4">
          <div
            {...getAuraCardProps(1.8, -2, 1.002)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3"
          >
            <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Corporate Income Tax &amp; MAT (Sec 115JB / 115JAA) Engine</h3>
              <button
                type="button"
                onClick={() => {
                  onSaveCompanyTax({ ...liveTax, id: `ctax-${uid()}`, updatedAt: new Date().toISOString() });
                  notify('Corporate Tax Saved', 'success', `Saved ${liveTax.companyName} (${liveTax.companyType}) computation.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold cursor-pointer"
              >
                Save Company Computation
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="flex flex-col gap-1 lg:col-span-2">
                <span className="font-semibold">Company Legal Name</span>
                <input value={taxForm.companyName} onChange={(e) => setTaxForm({ ...taxForm, companyName: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Taxation Regime (Sec)</span>
                <select value={taxForm.companyType} onChange={(e) => setTaxForm({ ...taxForm, companyType: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-bold">
                  <option>Domestic u/s 115BAA (22%)</option>
                  <option>Domestic Mfg u/s 115BAB (15%)</option>
                  <option>Domestic (&lt;400Cr 25%)</option>
                  <option>Domestic (&gt;400Cr 30%)</option>
                  <option>Foreign Company (35%)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">CIN / PAN</span>
                <input value={taxForm.cin} onChange={(e) => setTaxForm({ ...taxForm, cin: e.target.value.toUpperCase() })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Net Profit as per P&amp;L (₹)</span>
                <input type="number" value={taxForm.netProfitAsPerPnl} onChange={(e) => setTaxForm({ ...taxForm, netProfitAsPerPnl: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Additions / Disallowances (43B/40a/Dep)</span>
                <input type="number" value={taxForm.disallowancesTotal} onChange={(e) => setTaxForm({ ...taxForm, disallowancesTotal: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Chap VI-A / Sec 80M Deductions (₹)</span>
                <input type="number" value={taxForm.deductionsChapViaTotal} onChange={(e) => setTaxForm({ ...taxForm, deductionsChapViaTotal: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">115JB Book Profit Adjustments (₹)</span>
                <input type="number" value={taxForm.bookProfitAdjustments} onChange={(e) => setTaxForm({ ...taxForm, bookProfitAdjustments: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Opening MAT Credit u/s 115JAA (₹)</span>
                <input type="number" value={taxForm.matCreditOpening} onChange={(e) => setTaxForm({ ...taxForm, matCreditOpening: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Advance Tax Paid Q1–Q4 (₹)</span>
                <input type="number" value={taxForm.advanceTaxPaid} onChange={(e) => setTaxForm({ ...taxForm, advanceTaxPaid: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">TDS &amp; TCS Credits (₹)</span>
                <input type="number" value={taxForm.tdsTcsCredit} onChange={(e) => setTaxForm({ ...taxForm, tdsTcsCredit: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Taxable Income</div>
                <div className="text-base font-extrabold font-mono mt-0.5">₹ {liveTax.taxableNormalIncome.toLocaleString('en-IN')}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Normal Tax (incl SC+4% Cess)</div>
                <div className="text-base font-extrabold font-mono mt-0.5">₹ {liveTax.normalTaxTotal.toLocaleString('en-IN')}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">MAT u/s 115JB (15%+)</div>
                <div className="text-base font-extrabold font-mono mt-0.5">
                  {liveTax.matTaxTotal > 0 ? `₹ ${liveTax.matTaxTotal.toLocaleString('en-IN')}` : 'Exempt (115BAA/BAB)'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#fff1f2] dark:bg-rose-950/30 border border-[#fecdd3] dark:border-rose-800">
                <div className="text-[#881337] dark:text-[#f5d061] font-semibold">Final Tax Liability</div>
                <div className="text-base font-extrabold font-mono text-[#881337] dark:text-[#f5d061] mt-0.5">
                  ₹ {liveTax.finalTaxPayable.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                <div className="font-semibold text-emerald-800 dark:text-emerald-200">
                  {liveTax.netPayableOrRefund >= 0 ? 'Self-Assessment Payable' : 'Refund Due'}
                </div>
                <div className="text-base font-extrabold font-mono mt-0.5">
                  ₹ {Math.abs(liveTax.netPayableOrRefund).toLocaleString('en-IN')}
                </div>
              </div>
            </div>
          </div>
          {scopedTaxRecs.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3">Company &amp; Regime</th>
                    <th className="py-2 px-3 text-right font-mono">Taxable Inc</th>
                    <th className="py-2 px-3 text-right font-mono">Normal Tax</th>
                    <th className="py-2 px-3 text-right font-mono">MAT 115JB</th>
                    <th className="py-2 px-3 text-right font-mono">Final Tax</th>
                    <th className="py-2 px-3 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {scopedTaxRecs.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-bold">{r.companyName}<div className="text-[10.5px] font-normal text-slate-500">{r.companyType}</div></td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{r.taxableNormalIncome.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{r.normalTaxTotal.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{r.matTaxTotal.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{r.finalTaxPayable.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-center">
                        <button type="button" onClick={() => onDeleteCompanyTax(r.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* FIXED ASSETS & DEPRECIATION SCHEDULE (COMPANIES ACT SCH II SLM & IT ACT WDV) */}
      {activeTab === 'assets_dep' && (
        <FixedAssetDepreciationSchedule
          state={state}
          activeClient={activeClientCode || selectedCompany?.code}
          activeFy={fy}
          suiteContext="company_tax"
          onMutateState={onMutateState}
          companyType={taxForm.companyType}
          effectiveTaxRatePct={corpEffectiveTaxRatePct}
          netProfitBooks={taxForm.netProfitAsPerPnl}
          onApplyNetAdjustmentToCompanyTax={(depAdj) => {
            setTaxForm((prev) => ({
              ...prev,
              disallowancesTotal: Math.max(0, Math.round(depAdj)),
            }));
            onChangeTab('tax_mat');
            notify(
              'Synced to Tax & MAT Calculator',
              'success',
              `Applied net PGBP depreciation adjustment (₹ ${Math.round(depAdj).toLocaleString('en-IN')}) into Tax & MAT engine.`
            );
          }}
        />
      )}

      {/* DISALLOWANCES (43B, 43B(h), 40(a), 40A(3), 14A, 197) */}
      {activeTab === 'disallowances' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h3 className="text-sm font-extrabold">Corporate Statutory Disallowance &amp; Sec 197 Remuneration Schedule</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Section</span>
                <select value={disForm.sectionCode} onChange={(e) => setDisForm({ ...disForm, sectionCode: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-bold">
                  <option>43B(h) MSME</option>
                  <option>43B</option>
                  <option>40(a)(ia)</option>
                  <option>40(a)(i)</option>
                  <option>40A(3)</option>
                  <option>14A / Rule 8D</option>
                  <option>197 Managerial Rem</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 lg:col-span-2">
                <span className="font-semibold">Particulars / Vendor / Expense Head</span>
                <input value={disForm.particulars} onChange={(e) => setDisForm({ ...disForm, particulars: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Expense / Avg Exempt Investment (₹)</span>
                <input type="number" value={disForm.expenseClaimed} onChange={(e) => setDisForm({ ...disForm, expenseClaimed: Number(e.target.value) || 0 })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
              <div>
                <div className="font-bold text-rose-700 dark:text-rose-400">Computed Disallowance: ₹ {liveDis.disallowedAmount.toLocaleString('en-IN')}</div>
                <div className="text-slate-600 dark:text-slate-300">{liveDis.ruleExplanation}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSaveDisallowance({
                    id: `dis-${uid()}`,
                    code: activeClientCode || selectedCompany?.code || 'CORP',
                    fy,
                    sectionCode: disForm.sectionCode,
                    particulars: disForm.particulars,
                    expenseClaimed: disForm.expenseClaimed,
                    disallowedAmount: liveDis.disallowedAmount,
                    statutoryTrigger: liveDis.ruleExplanation,
                    status: 'Disallowed',
                    updatedAt: new Date().toISOString(),
                  });
                  notify('Disallowance Added', 'success', `Logged ₹${liveDis.disallowedAmount.toLocaleString('en-IN')} under ${disForm.sectionCode}.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer shrink-0"
              >
                Add to 3CD / ITR-6 Schedule
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2 px-3">Section</th>
                  <th className="py-2 px-3">Particulars</th>
                  <th className="py-2 px-3 text-right font-mono">Base Amt (₹)</th>
                  <th className="py-2 px-3 text-right font-mono">Disallowed (₹)</th>
                  <th className="py-2 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {scopedDis.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-3 font-bold text-[#881337] dark:text-[#f5d061]">{d.sectionCode}</td>
                    <td className="py-2 px-3">{d.particulars}</td>
                    <td className="py-2 px-3 text-right font-mono">{d.expenseClaimed.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-rose-700">{d.disallowedAmount.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-center">
                      <button type="button" onClick={() => onDeleteDisallowance(d.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
                {scopedDis.length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-500">No corporate disallowances logged yet for FY {fy}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MCA / ROC FILINGS */}
      {activeTab === 'mca_filings' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h3 className="text-sm font-extrabold">MCA / ROC Statutory Return Tracker (Syncs with Central ROC Register)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddRocFiling({
                  id: `roc-${uid()}`,
                  code: activeClientCode || selectedCompany?.code || 'CORP',
                  cinOrLlpin: selectedCompany?.cin || 'U72900MH2020PTC341200',
                  fy,
                  form: rocForm.form,
                  dueDate: rocForm.dueDate,
                  filedDate: rocForm.status === 'Filed' || rocForm.status === 'Approved' ? rocForm.dueDate : '',
                  srn: rocForm.srn,
                  feePaid: 600,
                  status: rocForm.status,
                  remarks: rocForm.remarks,
                });
                notify('MCA Filing Logged', 'success', `Logged ${rocForm.form} (${rocForm.status}) to ROC register.`);
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs"
            >
              <select value={rocForm.form} onChange={(e) => setRocForm({ ...rocForm, form: e.target.value as RocFilingRecord['form'] })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-bold">
                <option value="AOC-4">AOC-4</option>
                <option value="MGT-7 / 7A">MGT-7 / 7A</option>
                <option value="DIR-3 KYC">DIR-3 KYC</option>
                <option value="ADT-1">ADT-1</option>
                <option value="DPT-3">DPT-3</option>
                <option value="MSME-1">MSME-1</option>
              </select>
              <input type="date" value={rocForm.dueDate} onChange={(e) => setRocForm({ ...rocForm, dueDate: e.target.value })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              <input value={rocForm.srn} onChange={(e) => setRocForm({ ...rocForm, srn: e.target.value.toUpperCase() })} placeholder="MCA SRN No." className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5 font-mono" />
              <select value={rocForm.status} onChange={(e) => setRocForm({ ...rocForm, status: e.target.value as RocFilingRecord['status'] })} className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2.5 py-1.5">
                <option value="Not Started">Not Started</option>
                <option value="Prepared">Prepared</option>
                <option value="Filed">Filed</option>
                <option value="Approved">Approved</option>
              </select>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">+ Log MCA Form</button>
            </form>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2 px-3">Company Code &amp; CIN</th>
                  <th className="py-2 px-3">MCA Form</th>
                  <th className="py-2 px-3 font-mono">Due Date</th>
                  <th className="py-2 px-3 font-mono">SRN</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {scopedRoc.map((r) => {
                  const compName = (state.clients || []).find((c) => c.code === r.code)?.name || r.code;
                  return (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-bold">{compName}<div className="text-[10.5px] font-mono font-normal text-slate-500">{r.cinOrLlpin}</div></td>
                      <td className="py-2 px-3 font-bold text-[#881337] dark:text-[#f5d061]">{r.form}</td>
                      <td className="py-2 px-3 font-mono">{r.dueDate}</td>
                      <td className="py-2 px-3 font-mono">{r.srn || '—'}</td>
                      <td className="py-2 px-3 font-semibold">{r.status}</td>
                    </tr>
                  );
                })}
                {scopedRoc.length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-500">No MCA filings logged yet for active scope.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* RESOLUTIONS & STATUTORY REGISTERS */}
      {activeTab === 'resolutions_registers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h3 className="text-sm font-extrabold">Board &amp; Shareholder Resolutions (SS-1 / SS-2)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveResolution({
                  id: `res-${uid()}`,
                  code: activeClientCode || selectedCompany?.code || 'CORP',
                  fy,
                  ...resForm,
                  status: 'Drafted',
                  updatedAt: new Date().toISOString(),
                });
                notify('Resolution Logged', 'success', `Added ${resForm.resolutionNo} (${resForm.meetingType}).`);
              }}
              className="grid grid-cols-2 gap-2.5 text-xs"
            >
              <select value={resForm.meetingType} onChange={(e) => setResForm({ ...resForm, meetingType: e.target.value as any })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5">
                <option>Board Meeting</option>
                <option>AGM</option>
                <option>EGM</option>
                <option>Audit Committee</option>
                <option>Circular Resolution</option>
              </select>
              <input type="date" value={resForm.meetingDate} onChange={(e) => setResForm({ ...resForm, meetingDate: e.target.value })} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono" />
              <input value={resForm.resolutionNo} onChange={(e) => setResForm({ ...resForm, resolutionNo: e.target.value })} placeholder="Resolution Ref" className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono" />
              <input value={resForm.mcaFormTriggered} onChange={(e) => setResForm({ ...resForm, mcaFormTriggered: e.target.value })} placeholder="Triggered Form" className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5" />
              <input value={resForm.subject} onChange={(e) => setResForm({ ...resForm, subject: e.target.value })} placeholder="Resolution Subject" className="col-span-2 border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5" />
              <button type="submit" className="col-span-2 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">+ Add Resolution</button>
            </form>
            <div className="space-y-1.5 text-xs pt-2">
              {scopedRes.map((r) => (
                <div key={r.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700">
                  <div className="font-bold">{r.resolutionNo} · {r.meetingType} ({r.meetingDate})</div>
                  <div className="text-slate-600 dark:text-slate-300">{r.subject}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h3 className="text-sm font-extrabold">Statutory Registers (MGT-1 · MBP-4 · CHG-7 · Sec 186)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveRegisterEntry({
                  id: `reg-${uid()}`,
                  code: activeClientCode || selectedCompany?.code || 'CORP',
                  ...regForm,
                  verified: true,
                });
                notify('Register Updated', 'success', `Logged entry in ${regForm.registerName}.`);
              }}
              className="grid grid-cols-2 gap-2.5 text-xs"
            >
              <select value={regForm.registerName} onChange={(e) => setRegForm({ ...regForm, registerName: e.target.value as any })} className="col-span-2 border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-bold">
                <option>MGT-1 (Members)</option>
                <option>MBP-4 (Contracts Sec 189)</option>
                <option>CHG-7 (Charges)</option>
                <option>DIR-12 / KMP Register</option>
                <option>Sec 186 Loans &amp; Investments</option>
              </select>
              <input value={regForm.counterpartyOrMember} onChange={(e) => setRegForm({ ...regForm, counterpartyOrMember: e.target.value })} placeholder="Party / Member Name" className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5" />
              <input value={regForm.folioOrDin} onChange={(e) => setRegForm({ ...regForm, folioOrDin: e.target.value })} placeholder="Folio / DIN / Charge ID" className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono" />
              <input value={regForm.particulars} onChange={(e) => setRegForm({ ...regForm, particulars: e.target.value })} placeholder="Entry Particulars" className="col-span-2 border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5" />
              <button type="submit" className="col-span-2 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">+ Record Register Entry</button>
            </form>
            <div className="space-y-1.5 text-xs pt-2">
              {scopedReg.map((r) => (
                <div key={r.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-700">
                  <div className="font-bold">{r.registerName} · {r.counterpartyOrMember}</div>
                  <div className="text-slate-600 dark:text-slate-300">{r.particulars} ({r.folioOrDin})</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ANNUAL COMPLIANCE CALENDAR */}
      {activeTab === 'calendar' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Domain</th>
                <th className="py-2.5 px-3 font-mono">Form / Milestone</th>
                <th className="py-2.5 px-3">Requirement &amp; Applicability</th>
                <th className="py-2.5 px-3 font-mono">Due Date</th>
                <th className="py-2.5 px-3">Non-Compliance Exposure</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {COMPANY_ANNUAL_COMPLIANCE_CATALOG.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 px-3 font-bold text-[#881337] dark:text-[#f5d061]">{item.domain}</td>
                  <td className="py-2.5 px-3 font-mono font-bold">{item.formCode}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-bold">{item.title}</div>
                    <div className="text-[11px] text-slate-500">{item.applicability}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">{item.statutoryDueDate}</td>
                  <td className="py-2.5 px-3 text-[11px] text-rose-700 dark:text-rose-400">{item.penaltySummary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
