import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  AppState,
  AppUser,
  AuditAreaKey,
  AuditEngagementPaper,
} from '../types';
import { isUserAuthorizedForAiDepartment } from '../utils/accessGovernanceEngine';
import { AiAuditWorkforcePanel } from './audit/AiAuditWorkforcePanel';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import { computeFinancialStatements } from '../utils/accountingEngine';
import { fmtD, money, todayISO, uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Plus,
  Printer,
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
  Cell,
} from 'recharts';
import { SuiteKpiCard, SuiteSectionCard } from './ExecutiveDashboardKit';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { Sec44AbCashTestPanel } from './audit/Sec44AbCashTestPanel';
import { PartnershipFirmTaxAuditSuite } from './audit/PartnershipFirmTaxAuditSuite';
import { getAuraCardProps } from '../utils/aura3d';

interface AuditSuiteWorkspaceProps {
  state: AppState;
  activeTab: string;
  currentUser?: AppUser | null;
  onChangeTab: (tab: string) => void;
  onSaveWorkpaper: (wp: AuditEngagementPaper) => void;
  onSeedAll23Areas: (papers: AuditEngagementPaper[]) => void;
  onDeleteWorkpaper: (id: string) => void;
}

const AUDIT_AREAS_META: Array<{
  area: AuditAreaKey;
  sa: string;
  defaultRisk: 'Low' | 'Medium' | 'High';
  procedure: string;
}> = [
  { area: 'Planning', sa: 'SA 300', defaultRisk: 'Medium', procedure: 'Establish overall audit strategy, scope, timing & engagement team.' },
  { area: 'Engagement Documentation', sa: 'SA 210 / 230', defaultRisk: 'Low', procedure: 'Signed Engagement Letter, Independence declaration & Audit File index.' },
  { area: 'Risk Assessment', sa: 'SA 315', defaultRisk: 'High', procedure: 'Identify ROMM at financial statement and assertion levels incl. fraud risk (SA 240).' },
  { area: 'Materiality', sa: 'SA 320', defaultRisk: 'Medium', procedure: 'Determine Overall Materiality, Performance Materiality (75%) & trivial threshold.' },
  { area: 'Internal Control Checklist', sa: 'SA 315 / IFC', defaultRisk: 'Medium', procedure: 'Evaluate maker-checker controls, authorization matrix & IT general controls.' },
  { area: 'Bank Verification', sa: 'SA 505', defaultRisk: 'Medium', procedure: 'Obtain direct bank confirmations & verify 31-Mar BRS clearing items.' },
  { area: 'Cash Verification', sa: 'SA 501', defaultRisk: 'Medium', procedure: 'Physical cash count certificate & Sec 40A(3)/Cl. 36 ₹10,000 cash limit check.' },
  { area: 'Debtor Verification', sa: 'SA 505 / Sch III', defaultRisk: 'Medium', procedure: 'Ageing (<6m, 6m-1y, 1-2y, 2-3y, >3y) & external balance confirmations.' },
  { area: 'Creditor Verification', sa: 'SA 505 / 43B(h)', defaultRisk: 'High', procedure: 'MSME Udyam tag verification & 15/45-day Sec 43B(h) / Cl. 37(g) overdue test.' },
  { area: 'Inventory Verification', sa: 'SA 501 / AS-2', defaultRisk: 'High', procedure: 'Physical stock count observation & NRV vs Cost valuation excluding GST ITC.' },
  { area: 'Fixed Asset Verification', sa: 'SA 501 / Sch II', defaultRisk: 'Medium', procedure: 'FAR physical tagging, put-to-use <180d check & Book vs IT WDV reconciliation.' },
  { area: 'Loan Verification', sa: 'SA 500 / 269SS', defaultRisk: 'Medium', procedure: 'Sanction letters, lender statements, Sec 269SS/269T loan mode & TDS 194A.' },
  { area: 'Statutory Dues', sa: 'CARO / 43B', defaultRisk: 'High', procedure: 'Verify timely deposit of PF, ESI (before Sec 36(1)(va) due date), PT, GST & Income Tax.' },
  { area: 'GST Verification', sa: '3CD Cl. 44 / GSTR-9C', defaultRisk: 'High', procedure: 'Reconcile P&L Turnover with GSTR-1/3B and Purchase ITC with GSTR-2B & 17(5).' },
  { area: 'TDS Verification', sa: '3CD Cl. 34 / 40(a)', defaultRisk: 'High', procedure: 'Verify expenses subject to Ch. XVII-B (1961) / Cl. 392-393 (2025) & 24Q/26Q/27Q.' },
  { area: 'Revenue Verification', sa: 'SA 500 / AS-9', defaultRisk: 'High', procedure: 'Cut-off testing for March/April invoices, export realization & AIS matching.' },
  { area: 'Expense Verification', sa: 'SA 500 / Sec 37', defaultRisk: 'Medium', procedure: 'Vouch personal vs business classification, prior-period items & 40A(2)(b) RPT.' },
  { area: 'Journal Testing', sa: 'SA 240', defaultRisk: 'High', procedure: 'Test manual year-end adjusting journal entries for management override of controls.' },
  { area: 'Audit Evidence', sa: 'SA 500', defaultRisk: 'Low', procedure: 'Cross-reference working papers to Vault documents & sampling sheets (SA 530).' },
  { area: 'Audit Observations', sa: 'SA 260 / 265', defaultRisk: 'Medium', procedure: 'Log misstatements (SA 450) & control deficiencies communicated to TCWG.' },
  { area: 'Management Representation', sa: 'SA 580', defaultRisk: 'Low', procedure: 'Signed MRL obtained on client letterhead prior to audit report date.' },
  { area: 'Audit Completion', sa: 'SA 560 / 570', defaultRisk: 'Low', procedure: 'Subsequent events review, Going Concern evaluation & Partner Quality Review.' },
  { area: 'Audit Report', sa: 'SA 700 / UDIN', defaultRisk: 'Low', procedure: 'Generate Independent Auditor Report / Form 3CA-3CB-3CD with valid ICAI UDIN.' },
];

export const AuditSuiteWorkspace: React.FC<AuditSuiteWorkspaceProps> = ({
  state,
  activeTab,
  currentUser,
  onChangeTab,
  onSaveWorkpaper,
  onSeedAll23Areas,
  onDeleteWorkpaper,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const canUseAuditAi = Boolean(
    currentUser &&
      (isUserAuthorizedForAiDepartment(currentUser, 'D_TAX_AUDIT') ||
        isUserAuthorizedForAiDepartment(currentUser, 'E_STATUTORY_AUDIT') ||
        isUserAuthorizedForAiDepartment(currentUser, 'F_INTERNAL_AUDIT'))
  );
  const { ui, clients = [], deductors = [] } = state;
  const activeClient = ui.client || clients[0]?.code || deductors[0]?.code || 'GENERAL';
  const activeClientName =
    clients.find((c) => c.code === activeClient)?.name ||
    deductors.find((d) => d.code === activeClient)?.name ||
    activeClient;

  const yearMode = ui.yearMode || 'fy';
  const resolution = useMemo(
    () => determineGoverningTaxAct({ fy: ui.fy, yearMode, ty: ui.ty }),
    [ui.fy, yearMode, ui.ty]
  );

  const clientPapers = useMemo(
    () =>
      (state.auditWorkpapers || []).filter(
        (w) => w.fy === ui.fy && (!ui.client || w.code === ui.client)
      ),
    [state.auditWorkpapers, ui.fy, ui.client]
  );

  const financials = useMemo(
    () =>
      computeFinancialStatements({
        ledgers: state.ledgerAccounts || [],
        groups: state.accountGroups || [],
        vouchers: state.accountingVouchers || [],
        fy: ui.fy,
        clientCode: ui.client || undefined,
      }),
    [state.ledgerAccounts, state.accountGroups, state.accountingVouchers, ui.fy, ui.client]
  );

  // Materiality Calculator state (grounded in client's computed financials; 0 when blank)
  const [matTurnover, setMatTurnover] = useState<number>(financials.totalIncome || 0);
  const [matPbt, setMatPbt] = useState<number>(Math.max(0, financials.netProfitLoss) || 0);
  const [matAssets, setMatAssets] = useState<number>(financials.totalAssets || 0);
  const [matBasis, setMatBasis] = useState<'turnover' | 'pbt' | 'assets'>('pbt');

  const computedMateriality = useMemo(() => {
    const overall =
      matBasis === 'turnover'
        ? Math.round(matTurnover * 0.0075)
        : matBasis === 'pbt'
        ? Math.round(matPbt * 0.05)
        : Math.round(matAssets * 0.01);
    const performance = Math.round(overall * 0.75);
    const trivial = Math.round(overall * 0.05);
    return { overall, performance, trivial };
  }, [matTurnover, matPbt, matAssets, matBasis]);

  const [selectedArea, setSelectedArea] = useState<AuditAreaKey>('Planning');
  const [editorDraft, setEditorDraft] = useState<Partial<AuditEngagementPaper>>({
    riskLevel: 'Medium',
    sampleTested: '100% of high-value entries > Performance Materiality',
    exceptionsFound: 0,
    conclusion: '',
    supportingDocRef: '',
    status: 'Open',
    preparedBy: state.appUsers?.[0]?.name || 'Audit Senior',
    reviewedBy: 'Engagement Manager',
    approvedBy: state.signer?.name || 'FCA Partner',
  });

  const handleSeedMissingAreas = () => {
    const existingAreas = new Set(clientPapers.map((p) => p.area));
    const toCreate: AuditEngagementPaper[] = AUDIT_AREAS_META.filter(
      (m) => !existingAreas.has(m.area)
    ).map((m) => ({
      id: `awp-${uid()}`,
      code: activeClient,
      fy: ui.fy,
      area: m.area,
      saReference: m.sa,
      governingItAct: resolution.governingAct,
      riskLevel: m.defaultRisk,
      materialityAmount: computedMateriality.overall,
      sampleTested: 'Standard Stratified Sample',
      exceptionsFound: 0,
      conclusion: m.procedure,
      supportingDocRef: '',
      status: 'Open',
      preparedBy: state.appUsers?.[0]?.name || 'Audit Senior',
      reviewedBy: 'Audit Manager',
      approvedBy: state.signer?.name || 'FCA Partner',
      updatedAt: todayISO(),
    }));
    if (toCreate.length === 0) {
      notify('All 23 Audit Working Papers already initialized for this client & year', 'info');
      return;
    }
    onSeedAll23Areas(toCreate);
    notify(`Seeded ${toCreate.length} ICAI Audit Working Papers`, 'success');
  };

  const handleSaveSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = AUDIT_AREAS_META.find((m) => m.area === selectedArea) || AUDIT_AREAS_META[0];
    const existing = clientPapers.find((p) => p.area === selectedArea);
    const wp: AuditEngagementPaper = {
      id: existing?.id || `awp-${uid()}`,
      code: activeClient,
      fy: ui.fy,
      area: selectedArea,
      saReference: meta.sa,
      governingItAct: resolution.governingAct,
      riskLevel: editorDraft.riskLevel || meta.defaultRisk,
      materialityAmount: computedMateriality.overall,
      sampleTested: editorDraft.sampleTested || 'Stratified Sample Tested',
      exceptionsFound: Number(editorDraft.exceptionsFound) || 0,
      conclusion: editorDraft.conclusion || meta.procedure,
      supportingDocRef: editorDraft.supportingDocRef || '',
      status: editorDraft.status || 'Open',
      preparedBy: editorDraft.preparedBy || 'Audit Senior',
      reviewedBy: editorDraft.reviewedBy || 'Audit Manager',
      approvedBy: editorDraft.approvedBy || state.signer?.name || 'FCA Partner',
      updatedAt: todayISO(),
    };
    onSaveWorkpaper(wp);
    notify(`Audit Area "${selectedArea}" Saved`, 'success', `Status: ${wp.status}`);
  };

  const handleExportAuditExcel = () => {
    const wb = XLSX.utils.book_new();
    const rows = [
      ['Area', 'SA Ref', 'Governing IT Act', 'Risk', 'Materiality (₹)', 'Sample Tested', 'Exceptions', 'Conclusion', 'Status', 'Prepared By', 'Approved By'],
      ...clientPapers.map((p) => [
        p.area,
        p.saReference,
        p.governingItAct,
        p.riskLevel,
        p.materialityAmount,
        p.sampleTested,
        p.exceptionsFound,
        p.conclusion,
        p.status,
        p.preparedBy,
        p.approvedBy,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Audit_Workpapers');
    XLSX.writeFile(wb, `Audit_File_${activeClient}_FY_${ui.fy}.xlsx`);
    notify('Audit File Exported to Excel', 'success');
  };

  const handleExportAuditPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(9, 19, 38);
    doc.rect(0, 0, 210, 24, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 24, 210, 1.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`${state.firm.name || 'Chartered Accountants'} — Statutory & Tax Audit Summary`, 12, 11);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Client: ${activeClientName} (${activeClient}) | ${resolution.yearLabel} | ${resolution.actTitle}`, 12, 18);

    let y = 34;
    doc.setTextColor(20, 30, 50);
    doc.setFont('helvetica', 'bold');
    doc.text(`Materiality (SA 320): Overall Rs. ${computedMateriality.overall.toLocaleString('en-IN')} | Performance Rs. ${computedMateriality.performance.toLocaleString('en-IN')}`, 12, y);
    y += 8;

    clientPapers.forEach((p, idx) => {
      if (y > 272) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.text(`${idx + 1}. ${p.area} (${p.saReference}) — Risk: ${p.riskLevel} · Status: ${p.status}`, 12, y);
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      doc.text(`   Conclusion: ${(p.conclusion || '').slice(0, 92)}`, 12, y);
      y += 6;
    });

    doc.save(`Audit_Summary_${activeClient}_FY_${ui.fy}.pdf`);
    notify('Audit Summary PDF Generated', 'success');
  };

  const approvedCount = clientPapers.filter((p) => p.status === 'Approved').length;
  const totalExceptions = clientPapers.reduce((s, p) => s + (p.exceptionsFound || 0), 0);
  const clientUdins = (state.udinRegister || []).filter((u) => !ui.client || u.code === ui.client);

  return (
    <div className="space-y-4 aura-stage">
      {/* Header Banner — Slate Steel Blue (#426A91) & Soft Powder Blue (#9DB8D2) */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white dark:bg-slate-900 text-[#18243A] dark:text-slate-100 rounded-xl border border-[#DCE3EC] dark:border-slate-800 border-l-4 border-l-[#426A91] p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs"
      >
        <div className="aura-card-content">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#426A91] dark:text-[#9DB8D2] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#426A91] dark:text-[#9DB8D2]" />
            <span>Audit &amp; Assurance Workspace (23 Working Paper Areas · Dual IT Act)</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            {activeClientName} ({activeClient}) · {resolution.actTitle} ({resolution.yearLabel}) · ICAI Standards on Auditing + {resolution.governingAct === 'ACT_2025' ? 'Cl. 63 Audit' : 'Sec 44AB 3CD'}
          </p>
        </div>
        <div className="aura-card-content flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={handleSeedMissingAreas}
            className="px-3 py-1.5 rounded-lg bg-[#426A91] text-white font-bold hover:bg-[#345678] cursor-pointer whitespace-nowrap"
          >
            Initialize All 23 Areas
          </button>
          <button
            type="button"
            onClick={handleExportAuditExcel}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-[#DCE3EC] dark:border-slate-700 font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#16835B]" /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportAuditPdf}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-[#DCE3EC] dark:border-slate-700 font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#426A91]" /> PDF
          </button>
        </div>
      </div>

      {/* KPI Strip — Distinct Slate Steel Blue (#426A91 / #9DB8D2) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SuiteKpiCard
          label="Working Papers Progress"
          value={`${clientPapers.length} / 23`}
          sublabel={`${approvedCount} Partner Approved`}
          accentColor="#426A91"
          icon={<ClipboardCheck className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="SA 320 Materiality & Risk"
          value={money(computedMateriality.overall)}
          sublabel={`Perf: ${money(computedMateriality.performance)}`}
          accentColor="#9DB8D2"
          icon={<Calculator className="w-4 h-4" />}
          onClick={() => onChangeTab('planning')}
        />
        <SuiteKpiCard
          label="Observations & Exceptions"
          value={totalExceptions}
          sublabel="SA 450 Misstatement Log"
          accentColor={totalExceptions > 0 ? '#B17A27' : '#16835B'}
          icon={<ShieldCheck className="w-4 h-4" />}
          onClick={() => onChangeTab('reports')}
        />
        <SuiteKpiCard
          label="Tax Audit 3CA/3CB/3CD & UDIN"
          value={clientUdins.length}
          sublabel={`${(state.auditClauses || []).filter((c) => !ui.client || c.code === ui.client).length} 3CD clauses · 18-digit UDIN`}
          accentColor="#426A91"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={() => onChangeTab('firm_tax_audit')}
        />
      </div>

      {/* Sub-view Switcher */}
      <SuiteSubTabStrip
        ariaLabel="Audit Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={[
          { id: 'dashboard', label: 'Engagement Matrix (23 Areas)' },
          { id: 'planning', label: 'Materiality & Risk (SA 315/320)' },
          { id: 'workpapers', label: 'Working Paper Editor' },
          { id: 'reports', label: 'Audit Observations & MRL / Report' },
          { id: 'cash_test_44ab', label: 'Sec 44AB 5% Cash Test' },
          { id: 'firm_tax_audit', label: 'Partnership Firm Tax Audit' },
          ...(canUseAuditAi ? [{ id: 'ai_workforce', label: 'AI Audit Agents (D/E/F)' }] : []),
        ]}
      />

      {activeTab === 'ai_workforce' && canUseAuditAi ? (
        <AiAuditWorkforcePanel
          activeClient={activeClient}
          clientName={activeClientName}
          activeFy={ui.fy}
          currentUser={currentUser}
        />
      ) : activeTab === 'cash_test_44ab' ? (
        <Sec44AbCashTestPanel
          clientName={activeClientName}
          fy={ui.fy}
          initialTurnover={financials.totalIncome || 0}
        />
      ) : activeTab === 'firm_tax_audit' ? (
        <PartnershipFirmTaxAuditSuite
          clientCode={activeClient}
          clientName={activeClientName}
          pan={clients.find((c) => c.code === activeClient)?.pan}
          fy={ui.fy}
          governingAct={resolution.actTitle}
          auditorName={state.signer?.name}
          liveTurnover={financials.totalIncome || 0}
          liveNetProfit={financials.netProfitLoss || 0}
          clientMsmeEntries={(state.msmeEntries || []).filter((m) => m.fy === ui.fy && (!ui.client || m.code === ui.client))}
        />
      ) : activeTab === 'planning' ? (
        <div
          {...getAuraCardProps(2, -2, 1.003)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs shadow-xs"
        >
          <div className="aura-card-content flex items-center gap-2 font-bold text-sm text-[#0f2145] dark:text-[#f5d061]">
            <Calculator className="w-4 h-4" />
            <span>SA 320 Engagement Materiality &amp; Performance Materiality Calculator</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Benchmark Basis</span>
              <select
                value={matBasis}
                onChange={(e) => setMatBasis(e.target.value as any)}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-bold"
              >
                <option value="pbt">5% of Profit Before Tax (PBT)</option>
                <option value="turnover">0.75% of Revenue / Turnover</option>
                <option value="assets">1% of Total Assets</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Annual Turnover (₹)</span>
              <input
                type="number"
                value={matTurnover}
                onChange={(e) => setMatTurnover(Number(e.target.value) || 0)}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Profit Before Tax (₹)</span>
              <input
                type="number"
                value={matPbt}
                onChange={(e) => setMatPbt(Number(e.target.value) || 0)}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Total Assets (₹)</span>
              <input
                type="number"
                value={matAssets}
                onChange={(e) => setMatAssets(Number(e.target.value) || 0)}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-500 uppercase font-bold">Overall Materiality</div>
              <div className="text-xl font-black font-mono text-[#0f2145] dark:text-[#f5d061] mt-1">
                {money(computedMateriality.overall)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 uppercase font-bold">Performance Materiality (75%)</div>
              <div className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                {money(computedMateriality.performance)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 uppercase font-bold">Clearly Trivial Threshold (5%)</div>
              <div className="text-xl font-black font-mono text-slate-700 dark:text-slate-300 mt-1">
                {money(computedMateriality.trivial)}
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'workpapers' ? (
        <form
          {...getAuraCardProps(1.8, -2, 1.002)}
          onSubmit={handleSaveSingle}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs shadow-xs"
        >
          <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
              Audit Working Paper Editor ({resolution.governingAct === 'ACT_2025' ? 'IT Act 2025' : 'IT Act 1961'} + ICAI SA)
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              Materiality: {money(computedMateriality.overall)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Audit Area (23 Standard Areas)</span>
              <select
                value={selectedArea}
                onChange={(e) => {
                  const area = e.target.value as AuditAreaKey;
                  setSelectedArea(area);
                  const existing = clientPapers.find((p) => p.area === area);
                  const meta = AUDIT_AREAS_META.find((m) => m.area === area)!;
                  if (existing) {
                    setEditorDraft(existing);
                  } else {
                    setEditorDraft({
                      riskLevel: meta.defaultRisk,
                      sampleTested: 'Standard Stratified Sample',
                      exceptionsFound: 0,
                      conclusion: meta.procedure,
                      supportingDocRef: '',
                      status: 'Open',
                      preparedBy: state.appUsers?.[0]?.name || 'Audit Senior',
                      reviewedBy: 'Audit Manager',
                      approvedBy: state.signer?.name || 'FCA Partner',
                    });
                  }
                }}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-bold"
              >
                {AUDIT_AREAS_META.map((m) => (
                  <option key={m.area} value={m.area}>
                    {m.area} ({m.sa})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Risk Level (SA 315)</span>
              <select
                value={editorDraft.riskLevel}
                onChange={(e) => setEditorDraft({ ...editorDraft, riskLevel: e.target.value as any })}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Review &amp; Sign-Off Status</span>
              <select
                value={editorDraft.status}
                onChange={(e) => setEditorDraft({ ...editorDraft, status: e.target.value as any })}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-bold"
              >
                <option value="Open">Open</option>
                <option value="Under Review">Under Review</option>
                <option value="Approved">Partner Approved</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="font-semibold">Sample Tested (SA 530)</span>
              <input
                value={editorDraft.sampleTested || ''}
                onChange={(e) => setEditorDraft({ ...editorDraft, sampleTested: e.target.value })}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Exceptions Found</span>
              <input
                type="number"
                min={0}
                value={editorDraft.exceptionsFound ?? 0}
                onChange={(e) => setEditorDraft({ ...editorDraft, exceptionsFound: Number(e.target.value) || 0 })}
                className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-semibold">Audit Procedure Executed &amp; Final Conclusion</span>
            <textarea
              rows={3}
              value={editorDraft.conclusion || ''}
              onChange={(e) => setEditorDraft({ ...editorDraft, conclusion: e.target.value })}
              className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-800"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Prepared By</span>
              <input
                value={editorDraft.preparedBy || ''}
                onChange={(e) => setEditorDraft({ ...editorDraft, preparedBy: e.target.value })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Reviewed By</span>
              <input
                value={editorDraft.reviewedBy || ''}
                onChange={(e) => setEditorDraft({ ...editorDraft, reviewedBy: e.target.value })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Approved By</span>
              <input
                value={editorDraft.approvedBy || ''}
                onChange={(e) => setEditorDraft({ ...editorDraft, approvedBy: e.target.value })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-800"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Evidence Ref / UDIN</span>
              <input
                value={editorDraft.supportingDocRef || ''}
                onChange={(e) => setEditorDraft({ ...editorDraft, supportingDocRef: e.target.value })}
                className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-800 font-mono"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1d4ed8] text-white font-bold hover:bg-[#1e40af] flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-[#f5d061]" /> Save Working Paper
            </button>
          </div>
        </form>
      ) : activeTab === 'reports' ? (
        <div
          {...getAuraCardProps(1.8, -2, 1.002)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs shadow-xs"
        >
          <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1e3a8a]">
              Audit Completion, MRL Checklist &amp; UDIN Cross-Reference
            </h3>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print Audit Dossier
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white">Mandatory Statutory &amp; Tax Audit Sign-Offs</div>
              <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <li>• Dual IT Act Audit Applicability: <strong>{resolution.actTitle}</strong></li>
                <li>• Form 3CD Clause 22 MSME 43B(h) &amp; Clause 26 Statutory Dues verified</li>
                <li>• Form 3CD Clause 34 TDS ({resolution.governingAct === 'ACT_2025' ? 'Cl. 392–394' : 'Sec 192–206C'}) &amp; Cl. 44 GST Expenditure verified</li>
                <li>• Management Representation Letter (SA 580) &amp; Subsequent Events (SA 560)</li>
              </ul>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white">Linked ICAI UDINs ({clientUdins.length})</div>
              {clientUdins.length === 0 ? (
                <p className="text-slate-500">No UDINs logged for this client in Common Utilities yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {clientUdins.map((u) => (
                    <div key={u.id} className="flex justify-between font-mono text-[11px] border-b border-slate-100 dark:border-slate-800 pb-1">
                      <span>{u.udinNumber} ({u.docCategory})</span>
                      <span>{fmtD(u.genDate)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ENGAGEMENT MATRIX (ALL 23 AREAS) */
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SuiteSectionCard
              title="Working Paper Completion Status (23 Areas)"
              subtitle="Partner Sign-off & Review Pipeline Across SA Engagement Matrix"
            >
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { status: 'Approved', count: approvedCount },
                      { status: 'Under Review', count: clientPapers.filter((p) => p.status === 'Under Review').length },
                      { status: 'Open', count: clientPapers.filter((p) => p.status === 'Open').length },
                      { status: 'Unseeded', count: Math.max(0, 23 - clientPapers.length) },
                    ]}
                    margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 11, fontWeight: 600 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [`${v} Area(s)`, 'Working Papers']} />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={32}>
                      <Cell fill="#059669" />
                      <Cell fill="#1d4ed8" />
                      <Cell fill="#d97706" />
                      <Cell fill="#94a3b8" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SuiteSectionCard>

            <SuiteSectionCard
              title="SA 315 Risk Profile Distribution"
              subtitle="High / Medium / Low Risk Allocation Across 23 Audit Areas"
            >
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(['High', 'Medium', 'Low'] as const).map((lvl) => ({
                      risk: `${lvl} Risk`,
                      count: AUDIT_AREAS_META.filter((m) => {
                        const existing = clientPapers.find((p) => p.area === m.area);
                        return (existing?.riskLevel || m.defaultRisk) === lvl;
                      }).length,
                    }))}
                    margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="risk" tick={{ fontSize: 11, fontWeight: 600 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [`${v} Area(s)`, 'Audit Areas']} />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={36}>
                      <Cell fill="#e11d48" />
                      <Cell fill="#d97706" />
                      <Cell fill="#0f2145" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SuiteSectionCard>
          </div>

          <div
            {...getAuraCardProps(1.5, -1.5, 1.001)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
          >
            <div className="aura-card-content overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Audit Working Paper Area</th>
                  <th className="py-2.5 px-3">ICAI SA</th>
                  <th className="py-2.5 px-3">Risk</th>
                  <th className="py-2.5 px-3">Exceptions</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {AUDIT_AREAS_META.map((meta, idx) => {
                  const wp = clientPapers.find((p) => p.area === meta.area);
                  return (
                    <tr key={meta.area} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">{meta.area}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-md">
                          {wp?.conclusion || meta.procedure}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{meta.sa}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            (wp?.riskLevel || meta.defaultRisk) === 'High'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : (wp?.riskLevel || meta.defaultRisk) === 'Medium'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {wp?.riskLevel || meta.defaultRisk}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono">{wp ? wp.exceptionsFound : '—'}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-bold text-[11px] ${
                            wp?.status === 'Approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : wp
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {wp ? wp.status : 'Not Started'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedArea(meta.area);
                            setEditorDraft(
                              wp || {
                                riskLevel: meta.defaultRisk,
                                sampleTested: 'Standard Stratified Sample',
                                exceptionsFound: 0,
                                conclusion: meta.procedure,
                                supportingDocRef: '',
                                status: 'Open',
                                preparedBy: state.appUsers?.[0]?.name || 'Audit Senior',
                                reviewedBy: 'Audit Manager',
                                approvedBy: state.signer?.name || 'FCA Partner',
                              }
                            );
                            onChangeTab('workpapers');
                          }}
                          className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
                        >
                          {wp ? 'Edit / Sign-Off' : 'Prepare'}
                        </button>
                        {wp && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirmAction({
                                title: 'Remove Working Paper?',
                                message: `Delete ${wp.area} working paper?`,
                                danger: true,
                                confirmLabel: 'Delete',
                              });
                              if (ok) onDeleteWorkpaper(wp.id);
                            }}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}
    </div>
  );
};
