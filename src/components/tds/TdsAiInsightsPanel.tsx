import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AppState } from '../../types';
import { analyzeTdsWorkspaceIntelligence, TdsInsightItem } from '../../utils/tdsIntelligenceEngine';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Info,
  Lightbulb,
  ShieldAlert,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { useUiFeedback } from '../UiFeedback';

interface TdsAiInsightsPanelProps {
  state: AppState;
  fy: string;
  quarter: string;
  clientCode: string;
  onJumpToFiling?: () => void;
  onJumpToFvu?: () => void;
}

const InsightRowCard: React.FC<{
  item: TdsInsightItem;
  expanded: boolean;
  onToggleExpand: () => void;
}> = ({ item, expanded, onToggleExpand }) => {
  const sevBadgeClass =
    item.severity === 'Critical'
      ? 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-800'
      : item.severity === 'High'
      ? 'text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-800'
      : item.severity === 'Medium'
      ? 'text-sky-800 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/40 dark:border-sky-800'
      : 'text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="p-3.5 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className={`px-2 py-0.5 rounded border font-bold ${sevBadgeClass}`}>
              {item.severity}
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400">
              {item.clientCode} · {item.deductorName} · {item.form} ({item.quarter})
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-slate-600 dark:text-slate-300">
              Confidence {item.confidencePct}%
            </span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{item.title}</div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.summary}</p>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
            <strong>Statutory Basis:</strong> {item.statutoryBasis} <span aria-hidden="true">·</span>{' '}
            <strong>Source:</strong> {item.sourceReference}
          </div>
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
              {item.category === 'Potential Savings' ? 'Est. Optimization' : 'Est. Impact'}
            </div>
            <div className="text-base font-extrabold font-mono tabular-nums text-[#881337] dark:text-[#f5d061]">
              ₹ {item.estimatedImpactInr.toLocaleString('en-IN')}
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <span>{expanded ? 'Hide Working' : 'Calculation & Evidence'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2.5 text-xs">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Calculation Working
            </div>
            <div className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200 mt-0.5">
              {item.calculationWorking}
            </div>
          </div>
          {item.supportingRecords.length > 0 && (
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Supporting Deductee Transactions (Sample)
              </div>
              <div className="border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5">Deductee Name</th>
                      <th className="py-1.5 px-2.5 font-mono">PAN</th>
                      <th className="py-1.5 px-2.5 font-mono">Section</th>
                      <th className="py-1.5 px-2.5 text-right font-mono">Amount Paid (₹)</th>
                      <th className="py-1.5 px-2.5 text-right font-mono">TDS Deducted (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {item.supportingRecords.map((sr, i) => (
                      <tr key={`${sr.recordId}-${i}`}>
                        <td className="py-1.5 px-2.5 font-semibold text-slate-800 dark:text-slate-200">
                          {sr.deducteeName}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono">{sr.pan}</td>
                        <td className="py-1.5 px-2.5 font-mono">{sr.section}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                          {sr.amountPaid.toLocaleString('en-IN')}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold">
                          {sr.tdsDeducted.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const TdsAiInsightsPanel: React.FC<TdsAiInsightsPanelProps> = ({
  state,
  fy,
  quarter,
  clientCode,
  onJumpToFiling,
  onJumpToFvu,
}) => {
  const { notify } = useUiFeedback();
  const [scopeQuarter, setScopeQuarter] = useState<string>(quarter || 'ALL');
  const [activeBucket, setActiveBucket] = useState<'all' | 'savings' | 'errors' | 'optimisation'>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const report = useMemo(
    () =>
      analyzeTdsWorkspaceIntelligence(state, {
        fy,
        quarter: scopeQuarter,
        clientCode,
      }),
    [state, fy, scopeQuarter, clientCode]
  );

  const visibleItems = useMemo(() => {
    if (activeBucket === 'savings') return report.savingsInsights;
    if (activeBucket === 'errors') return report.errorInsights;
    if (activeBucket === 'optimisation') return report.optimisationInsights;
    return [
      ...report.errorInsights,
      ...report.optimisationInsights,
      ...report.savingsInsights,
    ];
  }, [activeBucket, report]);

  const handleExportExcel = () => {
    const allItems = [
      ...report.errorInsights,
      ...report.optimisationInsights,
      ...report.savingsInsights,
    ];
    if (allItems.length === 0) {
      notify('No insights to export', 'info', 'Current scope has zero flagged TDS insights or errors.');
      return;
    }
    const rows = allItems.map((it) => ({
      Category: it.category,
      Severity: it.severity,
      DeductorCode: it.clientCode,
      DeductorName: it.deductorName,
      Form: it.form,
      Quarter: it.quarter,
      Title: it.title,
      StatutoryBasis: it.statutoryBasis,
      CalculationWorking: it.calculationWorking,
      EstimatedImpactINR: it.estimatedImpactInr,
      ConfidencePct: it.confidencePct,
      SourceReference: it.sourceReference,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'TDS_AI_Insights');
    XLSX.writeFile(wb, `TDS_AI_Insights_${fy}_${scopeQuarter}.xlsx`);
    notify('AI Insights Exported', 'success', `Exported ${rows.length} insight rows to Excel.`);
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#881337] dark:text-[#f5d061]">
            <Sparkles className="w-4 h-4" />
            <span>AI-Powered TDS Insights &amp; Tax Optimisation</span>
          </div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            {report.actLabel} · FY {report.fy} ({scopeQuarter === 'ALL' ? 'All Quarters' : scopeQuarter})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Evidence-backed intelligence generated strictly from {report.totalRecordsAnalysed} filing record(s) &amp;{' '}
            {report.totalDeducteesAnalysed} deductee entries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={scopeQuarter}
            onChange={(e) => setScopeQuarter(e.target.value)}
            className="border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Quarters (Q1–Q4)</option>
            <option value="Q1">Q1 (Apr–Jun)</option>
            <option value="Q2">Q2 (Jul–Sep)</option>
            <option value="Q3">Q3 (Oct–Dec)</option>
            <option value="Q4">Q4 (Jan–Mar)</option>
          </select>
          {onJumpToFiling && (
            <button
              type="button"
              onClick={onJumpToFiling}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open Quarterly Filings
            </button>
          )}
          {onJumpToFvu && (
            <button
              type="button"
              onClick={onJumpToFvu}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open FVU Validator
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Insights Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Compliance Health Score</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {report.complianceHealthScore}/100
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {report.highRiskDeductorCount} high-risk deductor(s) flagged
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Potential TDS Savings</span>
            <TrendingDown className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            ₹ {report.potentialSavingsInr.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {report.savingsInsights.length} excess/LDC/threshold findings
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Short Deduction / Challan Risk</span>
            <ShieldAlert className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-1">
            ₹ {report.criticalExposureInr.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {report.errorInsights.length} deductor &amp; PAN error(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Est. 201(1A) / 234E Exposure</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            ₹ {report.interestAndFeeExposureInr.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {report.optimisationInsights.length} pre-filing optimisation alert(s)
          </div>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          {
            id: 'all',
            label: `All Findings (${report.errorInsights.length + report.optimisationInsights.length + report.savingsInsights.length})`,
          },
          { id: 'errors', label: `Deductor Error Intelligence (${report.errorInsights.length})` },
          { id: 'savings', label: `Potential TDS Savings (${report.savingsInsights.length})` },
          { id: 'optimisation', label: `Quarterly Pre-Filing (${report.optimisationInsights.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveBucket(tab.id as any)}
            className={`px-3 py-1.5 rounded-lg font-bold border cursor-pointer transition ${
              activeBucket === tab.id
                ? 'bg-[#881337] text-white border-[#881337]'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Insights List */}
      {visibleItems.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-6 text-center space-y-1">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
          <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
            Zero Deficiencies or Over-Deductions Detected in Active Scope
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-300">
            All scanned PAN/TAN formats, statutory withholding rates, challans, and filing deadlines conform cleanly.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => (
            <InsightRowCard
              key={item.id}
              item={item}
              expanded={Boolean(expandedIds[item.id])}
              onToggleExpand={() =>
                setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
              }
            />
          ))}
        </div>
      )}

      {/* Statutory Advisory Disclaimer */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-[#881337] dark:text-[#f5d061] shrink-0 mt-0.5" />
        <div>
          <span className="font-bold text-slate-800 dark:text-slate-100">Statutory Basis Disclaimer: </span>
          {report.advisoryDisclaimer}
        </div>
      </div>
    </div>
  );
};
