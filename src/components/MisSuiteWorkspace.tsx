import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { AppState } from '../types';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import { computeFinancialStatements } from '../utils/accountingEngine';
import { isOverdue, money } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  BarChart,
  Bar,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from 'recharts';
import {
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  Scale,
  Sparkles,
} from 'lucide-react';
import { SuiteKpiCard, SuiteSectionCard } from './ExecutiveDashboardKit';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { getAuraCardProps } from '../utils/aura3d';

interface MisSuiteWorkspaceProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tab: string) => void;
}

export const MisSuiteWorkspace: React.FC<MisSuiteWorkspaceProps> = ({
  state,
  activeTab,
  onChangeTab,
}) => {
  const { notify } = useUiFeedback();
  const { ui, clients = [], deductors = [] } = state;
  const activeClient = ui.client || '';
  const activeClientName =
    clients.find((c) => c.code === activeClient)?.name ||
    deductors.find((d) => d.code === activeClient)?.name ||
    (activeClient || `All Practice Clients (${clients.length || deductors.length})`);

  const yearMode = ui.yearMode || 'fy';
  const resolution = useMemo(
    () => determineGoverningTaxAct({ fy: ui.fy, yearMode, ty: ui.ty }),
    [ui.fy, yearMode, ui.ty]
  );

  const financials = useMemo(
    () =>
      computeFinancialStatements({
        ledgers: state.ledgerAccounts || [],
        groups: state.accountGroups || [],
        vouchers: state.accountingVouchers || [],
        fy: ui.fy,
        clientCode: activeClient || undefined,
      }),
    [state.ledgerAccounts, state.accountGroups, state.accountingVouchers, ui.fy, activeClient]
  );

  // Fixed Asset Book vs IT Act Depreciation Aggregation
  const assetMetrics = useMemo(() => {
    const assets = (state.fixedAssets || []).filter(
      (a) => a.fy === ui.fy && (!activeClient || a.code === activeClient)
    );
    let bookDep = 0;
    let taxDep = 0;
    assets.forEach((a) => {
      const baseBooks = Math.max(0, a.openingWdvBooks + a.additions180Plus + a.additionsUnder180 - a.deletions);
      bookDep += Math.round((baseBooks * a.bookDepRatePct) / 100);
      const baseFullTax = Math.max(0, a.openingWdvTax + a.additions180Plus - a.deletions);
      taxDep += Math.round((baseFullTax * a.taxDepRatePct) / 100 + (a.additionsUnder180 * a.taxDepRatePct * 0.5) / 100);
    });
    const timingDiff = taxDep - bookDep;
    const deferredTaxImpact = Math.round(Math.abs(timingDiff) * 0.25168);
    return { count: assets.length, bookDep, taxDep, timingDiff, deferredTaxImpact };
  }, [state.fixedAssets, ui.fy, activeClient]);

  // Tax Computations & Effective Tax Rate Benchmark
  const taxAnalytics = useMemo(() => {
    const comps = (state.taxComputations || []).filter(
      (c) => c.fy === ui.fy && (!activeClient || c.code === activeClient)
    );
    const totalIncome = comps.reduce(
      (s, c) =>
        s +
        (c.salaryIncome || 0) +
        (c.housePropertyIncome || 0) +
        (c.businessIncome || 0) +
        (c.capitalGains || 0) +
        (c.otherSources || 0),
      0
    );
    const oldTax = comps.reduce((s, c) => s + (c.oldRegimeTax || 0), 0);
    const newTax = comps.reduce((s, c) => s + (c.newRegimeTax || 0), 0);
    const optimalTax = comps.reduce((s, c) => s + Math.min(c.oldRegimeTax || 0, c.newRegimeTax || 0), 0);
    const regimeSavings = Math.max(0, Math.max(oldTax, newTax) - optimalTax);
    const effectiveTaxRatePct = totalIncome > 0 ? (optimalTax / totalIncome) * 100 : 0;
    return { count: comps.length, totalIncome, oldTax, newTax, optimalTax, regimeSavings, effectiveTaxRatePct };
  }, [state.taxComputations, ui.fy, activeClient]);

  // Statutory Compliance Summary
  const complianceStats = useMemo(() => {
    const tdsList = (state.records || []).filter((r) => r.fy === ui.fy && (!activeClient || r.code === activeClient));
    const tdsFiled = tdsList.filter((r) => r.status === 'Filed').length;
    const gstList = (state.gstReturns || []).filter((g) => g.fy === ui.fy && (!activeClient || g.code === activeClient));
    const gstFiled = gstList.filter((g) => g.status === 'Filed' || g.status === 'Nil Filed').length;
    const itrList = (state.itrFilings || []).filter((i) => i.fy === ui.fy && (!activeClient || i.code === activeClient));
    const itrFiled = itrList.filter((i) => i.status === 'e-Verified' || i.status === 'Processed u/s 143(1)').length;

    return [
      { suite: 'TDS/TCS Returns', Total: tdsList.length, Completed: tdsFiled, Pending: Math.max(0, tdsList.length - tdsFiled) },
      { suite: 'GST Filings', Total: gstList.length, Completed: gstFiled, Pending: Math.max(0, gstList.length - gstFiled) },
      { suite: 'Income Tax ITR', Total: itrList.length, Completed: itrFiled, Pending: Math.max(0, itrList.length - itrFiled) },
    ];
  }, [state.records, state.gstReturns, state.itrFilings, ui.fy, activeClient]);

  const [tdsTrendForm, setTdsTrendForm] = useState<'ALL' | '24Q' | '26Q' | '27Q' | '27EQ'>('ALL');

  const quarterlyTdsTrends = useMemo(() => {
    const quarters = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
    const fyTds = (state.records || []).filter((r) => {
      if (r.fy !== ui.fy) return false;
      if (activeClient && r.code !== activeClient) return false;
      if (tdsTrendForm !== 'ALL' && r.form !== tdsTrendForm) return false;
      return true;
    });

    const rows = quarters.map((q) => {
      const qRecs = fyTds.filter((r) => r.q === q);
      const filed = qRecs.filter((r) => r.status === 'Filed').length;
      const overdue = qRecs.filter((r) => isOverdue(r)).length;
      const prepared = qRecs.filter((r) => r.status === 'Prepared' && !isOverdue(r)).length;
      const pending = qRecs.filter((r) => r.status !== 'Filed' && r.status !== 'Prepared' && !isOverdue(r)).length;
      const total = qRecs.length;
      const compliancePct = total > 0 ? Math.round((filed / total) * 100) : 0;
      return {
        quarter: q,
        label:
          q === 'Q1'
            ? 'Q1 (Apr-Jun)'
            : q === 'Q2'
            ? 'Q2 (Jul-Sep)'
            : q === 'Q3'
            ? 'Q3 (Oct-Dec)'
            : 'Q4 (Jan-Mar)',
        Filed: filed,
        Prepared: prepared,
        Pending: pending,
        Overdue: overdue,
        total,
        compliancePct,
      };
    });

    const nonZeroQuarters = rows.filter((r) => r.total > 0);
    const maxCompliance = nonZeroQuarters.length > 0 ? Math.max(...nonZeroQuarters.map((r) => r.compliancePct)) : 0;
    const peakQuarters =
      maxCompliance > 0
        ? nonZeroQuarters.filter((r) => r.compliancePct === maxCompliance).map((r) => r.quarter)
        : [];
    const peakFiledVolume = nonZeroQuarters.length > 0 ? Math.max(...nonZeroQuarters.map((r) => r.Filed)) : 0;
    const totalReturns = rows.reduce((s, r) => s + r.total, 0);
    const totalFiled = rows.reduce((s, r) => s + r.Filed, 0);
    const totalOverdue = rows.reduce((s, r) => s + r.Overdue, 0);
    const overallCompliancePct = totalReturns > 0 ? Math.round((totalFiled / totalReturns) * 100) : 0;

    return {
      rows,
      peakQuarters,
      maxCompliance,
      peakFiledVolume,
      totalReturns,
      totalFiled,
      totalOverdue,
      overallCompliancePct,
    };
  }, [state.records, ui.fy, activeClient, tdsTrendForm]);

  // Core Financial Ratios
  const ratios = useMemo(() => {
    const rev = financials.totalIncome;
    const netProfit = financials.netProfitLoss;
    const netMarginPct = rev > 0 ? (netProfit / rev) * 100 : 0;
    const expenseRatioPct = rev > 0 ? (financials.totalExpense / rev) * 100 : 0;
    const equityOrCap = financials.trialBalance
      .filter((r) => r.nature === 'Equity')
      .reduce((s, r) => s + (r.closingCr - r.closingDr), 0);
    const roePct = equityOrCap > 0 ? (netProfit / equityOrCap) * 100 : 0;
    const totalLiab = Math.max(1, financials.totalLiabilitiesAndEquity - equityOrCap);
    const assetCoverage = financials.totalAssets > 0 ? financials.totalAssets / totalLiab : 0;
    return { netMarginPct, expenseRatioPct, roePct, assetCoverage, equityOrCap };
  }, [financials]);

  const handleExportMisExcel = () => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      ['MIS & Financial Analysis Metric', 'Value'],
      ['Client Scope', activeClientName],
      ['Period & Statutory Regime', `${resolution.yearLabel} (${resolution.actTitle})`],
      ['Accounting Revenue (Total Income)', financials.totalIncome],
      ['Accounting Expenses', financials.totalExpense],
      ['Net Profit / Loss', financials.netProfitLoss],
      ['Net Profit Margin (%)', `${ratios.netMarginPct.toFixed(2)}%`],
      ['Return on Equity (%)', `${ratios.roePct.toFixed(2)}%`],
      ['Book Depreciation (Sch II)', assetMetrics.bookDep],
      ['Tax Depreciation (IT Act Sec 32 / Cl. 33)', assetMetrics.taxDep],
      ['Deferred Tax Timing Impact (25.17%)', assetMetrics.deferredTaxImpact],
      ['Optimal Tax Liability (Old vs New)', taxAnalytics.optimalTax],
      ['Effective Tax Rate (%)', `${taxAnalytics.effectiveTaxRatePct.toFixed(2)}%`],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Executive_MIS');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(complianceStats), 'Statutory_Progress');
    XLSX.writeFile(wb, `Executive_MIS_${activeClient || 'Practice'}_FY_${ui.fy}.xlsx`);
    notify('Executive MIS Exported to Excel', 'success');
  };

  const handleExportMisPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(9, 19, 38);
    doc.rect(0, 0, 210, 24, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, 24, 210, 1.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`${state.firm.name || 'Practice Suite'} — Executive MIS & Tax Benchmark`, 12, 11);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Scope: ${activeClientName} | ${resolution.yearLabel} | ${resolution.actTitle}`, 12, 18);

    let y = 34;
    doc.setTextColor(20, 30, 50);
    doc.setFontSize(10);
    const lines = [
      `1. Accounting Turnover: Rs. ${financials.totalIncome.toLocaleString('en-IN')}`,
      `2. Net Profit / (Loss): Rs. ${financials.netProfitLoss.toLocaleString('en-IN')} (${ratios.netMarginPct.toFixed(2)}%)`,
      `3. Book Depreciation vs IT Tax Dep: Rs. ${assetMetrics.bookDep.toLocaleString('en-IN')} vs Rs. ${assetMetrics.taxDep.toLocaleString('en-IN')}`,
      `4. Deferred Tax Impact (@25.17%): Rs. ${assetMetrics.deferredTaxImpact.toLocaleString('en-IN')}`,
      `5. Old vs New Tax Regime Optimal Liability: Rs. ${taxAnalytics.optimalTax.toLocaleString('en-IN')} (ETR ${taxAnalytics.effectiveTaxRatePct.toFixed(2)}%)`,
    ];
    lines.forEach((ln) => {
      doc.text(ln, 12, y);
      y += 7;
    });
    doc.save(`Executive_MIS_${activeClient || 'Practice'}_FY_${ui.fy}.pdf`);
    notify('MIS Report PDF Exported', 'success');
  };

  return (
    <div className="aura-stage space-y-4">
      {/* Header Banner */}
      <div
        {...getAuraCardProps(2, -1)}
        className="aura-suite-card backdrop-blur-md bg-gradient-to-r from-[#fffdf7]/95 via-white/95 to-[#f8fafc]/95 dark:from-slate-900/95 dark:via-slate-900/95 dark:to-slate-950/95 text-slate-900 dark:text-slate-100 rounded-xl border border-amber-200 dark:border-amber-700/60 border-b-2 border-b-[#d4af37] p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs"
      >
        <div className="aura-card-content">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[#9a6b06] dark:text-[#f5d061] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#1d4ed8] dark:text-sky-400" />
            <span>MIS &amp; Management Reporting Suite (Live Practice Intelligence)</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            Scope: <strong className="text-slate-900 dark:text-slate-100">{activeClientName}</strong> · {resolution.actTitle} ({resolution.yearLabel})
          </p>
        </div>
        <div className="aura-card-content flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={handleExportMisExcel}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold flex items-center gap-1 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportMisPdf}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-rose-600" /> PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg bg-[#f5d061] hover:bg-[#e5c158] text-slate-900 border border-[#d4af37] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Tabs */}
      <SuiteSubTabStrip
        ariaLabel="MIS Analytics Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={[
          { id: 'dashboard', label: 'Executive Ratios & KPIs' },
          { id: 'taximpact', label: '1961 vs 2025 Tax & ETR Analysis' },
          { id: 'compliance', label: 'Practice Compliance Matrix' },
        ]}
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SuiteKpiCard
          label="Revenue / Turnover"
          value={money(financials.totalIncome)}
          sublabel={`Net Margin: ${ratios.netMarginPct.toFixed(1)}%`}
          tone="navy"
          icon={<BarChart3 className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Net Profit / (Loss)"
          value={money(financials.netProfitLoss)}
          sublabel={`ROE: ${ratios.roePct.toFixed(1)}%`}
          tone={financials.netProfitLoss >= 0 ? 'emerald' : 'rose'}
          icon={<Scale className="w-4 h-4" />}
        />
        <SuiteKpiCard
          label="Effective Tax Rate"
          value={`${taxAnalytics.effectiveTaxRatePct.toFixed(2)}%`}
          sublabel={`Saved ${money(taxAnalytics.regimeSavings)} via Regime Opt.`}
          tone="amber"
          icon={<Scale className="w-4 h-4" />}
          onClick={() => onChangeTab('taximpact')}
        />
        <SuiteKpiCard
          label="Book vs IT Dep Gap"
          value={money(assetMetrics.timingDiff)}
          sublabel={`DTA/DTL Impact: ${money(assetMetrics.deferredTaxImpact)}`}
          tone="burgundy"
          icon={<BarChart3 className="w-4 h-4" />}
        />
      </div>

      {activeTab === 'taximpact' ? (
        <div
          {...getAuraCardProps(1.8, -2, 1.002)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs"
        >
          <div className="aura-card-content flex items-center gap-2 font-bold text-sm text-[#0f2145] dark:text-[#f5d061]">
            <Scale className="w-4 h-4" />
            <span>Dual Statutory Impact Comparison (IT Act 1961 vs IT Act 2025 &amp; Old vs New Regime)</span>
          </div>
          <div className="aura-card-content overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-3">Evaluation Parameter</th>
                  <th className="py-2 px-3">Engine A: IT Act 1961 (FY ≤ 2025-26)</th>
                  <th className="py-2 px-3">Engine B: IT Act 2025 (TY ≥ 2026-27)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                <tr>
                  <td className="py-2.5 px-3 font-bold">Total Assessed Income (Saved Computations)</td>
                  <td className="py-2.5 px-3 font-mono">{money(taxAnalytics.totalIncome)}</td>
                  <td className="py-2.5 px-3 font-mono">{money(taxAnalytics.totalIncome)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">Old Regime vs New Regime Aggregate Tax</td>
                  <td className="py-2.5 px-3 font-mono">Old: {money(taxAnalytics.oldTax)} / New: {money(taxAnalytics.newTax)}</td>
                  <td className="py-2.5 px-3 font-mono">Clause 202 Default New: {money(taxAnalytics.newTax)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">IT Depreciation Allowance</td>
                  <td className="py-2.5 px-3 font-mono">Sec 32: {money(assetMetrics.taxDep)}</td>
                  <td className="py-2.5 px-3 font-mono">Clause 33: {money(assetMetrics.taxDep)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold">MSME 43B(h) &amp; Statutory Disallowances</td>
                  <td className="py-2.5 px-3">Sec 43B(h) / 40(a)(ia) Tracking Active</td>
                  <td className="py-2.5 px-3">Clause 37(g) / Cl. 35 Parity Preserved</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="aura-stage grid grid-cols-1 lg:grid-cols-3 gap-4">
          <SuiteSectionCard
            title={`Statutory Completion Across Suites (FY ${ui.fy})`}
            subtitle="Completed vs Pending filings"
          >
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={complianceStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="suite" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Completed" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Pending" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SuiteSectionCard>

          <SuiteSectionCard
            title="Financial Performance & Tax Bridge"
            subtitle="Revenue · Expense · Net Profit · Old vs New Tax"
          >
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { metric: 'Revenue', amount: Math.round(financials.totalIncome || 0) },
                    { metric: 'Expense', amount: Math.round(financials.totalExpense || 0) },
                    { metric: 'Net Profit', amount: Math.round(financials.netProfitLoss || 0) },
                    { metric: 'New Tax', amount: Math.round(taxAnalytics.newTax || 0) },
                  ]}
                  margin={{ top: 8, right: 8, left: 6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: any) => [money(Number(v) || 0), 'Amount (₹)']} />
                  <Bar dataKey="amount" radius={[4, 4, 0, 0]} barSize={32}>
                    <Cell fill="#0f2145" />
                    <Cell fill="#b45309" />
                    <Cell fill="#059669" />
                    <Cell fill="#881337" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SuiteSectionCard>

          <SuiteSectionCard
            title="ICAI Schedule III Financial Ratios"
            subtitle="Core profitability & solvency indicators"
          >
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              <div className="py-2 flex justify-between">
                <span>Net Profit Ratio (%)</span>
                <span className="font-mono font-bold tabular-nums">{ratios.netMarginPct.toFixed(2)}%</span>
              </div>
              <div className="py-2 flex justify-between">
                <span>Operating Expense Ratio (%)</span>
                <span className="font-mono font-bold tabular-nums">{ratios.expenseRatioPct.toFixed(2)}%</span>
              </div>
              <div className="py-2 flex justify-between">
                <span>Return on Equity (ROE %)</span>
                <span className="font-mono font-bold tabular-nums">{ratios.roePct.toFixed(2)}%</span>
              </div>
              <div className="py-2 flex justify-between">
                <span>Asset-to-Liability Coverage</span>
                <span className="font-mono font-bold tabular-nums">{ratios.assetCoverage.toFixed(2)}x</span>
              </div>
              <div className="py-2 flex justify-between">
                <span>Fixed Assets Register</span>
                <span className="font-mono font-bold tabular-nums">{assetMetrics.count} assets</span>
              </div>
            </div>
          </SuiteSectionCard>

          <div className="lg:col-span-3">
            <SuiteSectionCard
              title={`Quarterly TDS / TCS Compliance Trends (FY ${ui.fy})`}
              subtitle="4-Quarter status velocity (Filed · Prepared · Pending · Overdue) with Compliance % overlay and Peak Period highlight"
              rightSlot={
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {(['ALL', '24Q', '26Q', '27Q', '27EQ'] as const).map((formKey) => (
                    <button
                      key={formKey}
                      type="button"
                      onClick={() => setTdsTrendForm(formKey)}
                      className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                        tdsTrendForm === formKey
                          ? 'bg-[#0f2145] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {formKey === 'ALL' ? 'All Forms' : formKey}
                    </button>
                  ))}
                </div>
              }
            >
              <div className="space-y-4">
                <div className="aura-stage grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div
                    {...getAuraCardProps(3, -2, 1.006)}
                    className="aura-suite-card backdrop-blur-md rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/35 p-3"
                  >
                    <div className="aura-card-content">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Peak Compliance Period
                      </div>
                      <div className="text-base font-black text-emerald-900 dark:text-emerald-200 mt-0.5 tabular-nums">
                        {quarterlyTdsTrends.peakQuarters.length > 0
                          ? `${quarterlyTdsTrends.peakQuarters.join(', ')} (${quarterlyTdsTrends.maxCompliance}%)`
                          : 'No Filings Yet'}
                      </div>
                    </div>
                  </div>
                  <div
                    {...getAuraCardProps(3, -2, 1.006)}
                    className="aura-suite-card backdrop-blur-md rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-800/65 p-3"
                  >
                    <div className="aura-card-content">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Overall Annual TDS Compliance
                      </div>
                      <div className="text-base font-black text-[#0f2145] dark:text-[#f5d061] mt-0.5 tabular-nums">
                        {quarterlyTdsTrends.overallCompliancePct}% ({quarterlyTdsTrends.totalFiled}/{quarterlyTdsTrends.totalReturns})
                      </div>
                    </div>
                  </div>
                  <div
                    {...getAuraCardProps(3, -2, 1.006)}
                    className="aura-suite-card backdrop-blur-md rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-800/65 p-3"
                  >
                    <div className="aura-card-content">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Peak Quarter Filed Volume
                      </div>
                      <div className="text-base font-black text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {quarterlyTdsTrends.peakFiledVolume} Return(s)
                      </div>
                    </div>
                  </div>
                  <div
                    {...getAuraCardProps(3, -2, 1.006)}
                    className={`aura-suite-card backdrop-blur-md rounded-lg border p-3 ${quarterlyTdsTrends.totalOverdue > 0 ? 'border-rose-200 bg-rose-50/85 dark:border-rose-800 dark:bg-rose-950/35' : 'border-slate-200 bg-slate-50/85 dark:border-slate-700 dark:bg-slate-800/65'}`}
                  >
                    <div className="aura-card-content">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Overdue / Actionable Across Q1–Q4
                      </div>
                      <div className={`text-base font-black mt-0.5 tabular-nums ${quarterlyTdsTrends.totalOverdue > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {quarterlyTdsTrends.totalOverdue} Overdue
                      </div>
                    </div>
                  </div>
                </div>

                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={quarterlyTdsTrends.rows}
                      margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 600 }} />
                      <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        formatter={(value: any, name: any) =>
                          name === 'Compliance %' ? [`${value}%`, name] : [`${value} return(s)`, name]
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="Filed" stackId="status" fill="#059669" radius={[0, 0, 0, 0]} barSize={36} />
                      <Bar yAxisId="left" dataKey="Prepared" stackId="status" fill="#0284c7" barSize={36} />
                      <Bar yAxisId="left" dataKey="Pending" stackId="status" fill="#d97706" barSize={36} />
                      <Bar yAxisId="left" dataKey="Overdue" stackId="status" fill="#e11d48" radius={[4, 4, 0, 0]} barSize={36} />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="compliancePct"
                        name="Compliance %"
                        stroke="#0f2145"
                        strokeWidth={2.5}
                        dot={{ r: 5, fill: '#d4af37', stroke: '#0f2145', strokeWidth: 2 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <div className="aura-stage grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  {quarterlyTdsTrends.rows.map((row) => {
                    const isPeak = quarterlyTdsTrends.peakQuarters.includes(row.quarter);
                    return (
                      <div
                        key={row.quarter}
                        {...getAuraCardProps(3, -2, 1.006)}
                        className={`aura-suite-card backdrop-blur-md rounded-lg border p-2.5 flex flex-col gap-1 ${
                          isPeak
                            ? 'border-emerald-400 bg-emerald-50/75 dark:border-emerald-700 dark:bg-emerald-950/35'
                            : 'border-slate-200 bg-white/95 dark:border-slate-700 dark:bg-slate-900/95'
                        }`}
                      >
                        <div className="aura-card-content flex items-center justify-between gap-1">
                          <strong className="text-[#0f2145] dark:text-[#f5d061]">{row.label}</strong>
                          {isPeak && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Peak
                            </span>
                          )}
                        </div>
                        <div className="aura-card-content font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                          Filed: <strong>{row.Filed}</strong> · Prep: <strong>{row.Prepared}</strong> · Pend: <strong>{row.Pending}</strong> · Overdue: <strong className="text-rose-700 dark:text-rose-400">{row.Overdue}</strong>
                        </div>
                        <div className="aura-card-content flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-slate-500">Compliance</span>
                          <span className="font-mono font-black tabular-nums text-[#0f2145] dark:text-emerald-300">
                            {row.compliancePct}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </SuiteSectionCard>
          </div>
        </div>
      )}
    </div>
  );
};
