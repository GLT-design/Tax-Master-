import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitCompare,
  Play,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  AppState,
  AppUser,
  MasterReconDocSourceType,
  MasterReconTransferBatch,
  MasterTaxReconciliationRun,
} from '../../types';
import { money, uid } from '../../utils/tds';
import {
  approveAndPostTransferBatch,
  buildMasterReconTransferBatch,
  buildMasterTaxReconciliationRun,
  exportMasterReconCsv,
  exportMasterReconExcel,
  exportMasterReconPdf,
} from '../../utils/masterTaxReconciliationEngine';
import { hasSuiteFeaturePermission } from '../../utils/accessGovernanceEngine';
import { useUiFeedback } from '../UiFeedback';

interface Props {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState: (updater: (prev: AppState) => AppState) => void;
  defaultClientCode?: string;
  defaultFy?: string;
}

const DESTINATION_MODULES: MasterReconTransferBatch['destinationModule'][] = [
  'TDS – Salary Returns (138 / 24Q)',
  'TDS – Non-Salary Returns (140 / 26Q)',
  'TDS – NRI Returns (144 / 27Q)',
  'TCS Returns (143 / 27EQ)',
  'Salary TDS Certificates (Form 130 / 16)',
  'Other TDS Certificates (Form 131 / 16A)',
  'Special TDS Certificates (Form 132 / 141)',
  'TCS Certificates (Form 133 / 27D)',
  'TDS Correction & Statement History',
  'TDS Defaults & Rectification',
  'Income Tax – Tax Credit Reconciliation (26AS)',
  'Income Tax – Form 168 / AIS / TIS',
];

export const MasterTaxReconciliationCenter: React.FC<Props> = ({
  state,
  currentUser,
  onMutateState,
  defaultClientCode,
  defaultFy,
}) => {
  const feedback = useUiFeedback();
  const actorName = currentUser?.name || currentUser?.username || 'Practice Operator';
  const canApprove =
    hasSuiteFeaturePermission(currentUser, 'tds', 'approveReconciliations') ||
    hasSuiteFeaturePermission(currentUser, 'incometax', 'approveReconciliations') ||
    hasSuiteFeaturePermission(currentUser, 'tds', 'approve');

  const clientOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state.clients || []) map.set(c.code, c.name);
    for (const d of state.deductors || []) if (!map.has(d.code)) map.set(d.code, d.name);
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [state.clients, state.deductors]);

  const [selectedClient, setSelectedClient] = useState(
    defaultClientCode || state.ui.client || clientOptions[0]?.code || 'GENERAL'
  );
  const [selectedFy, setSelectedFy] = useState(defaultFy || state.ui.fy || '2026-27');
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Transfer staging controls
  const [xferSource, setXferSource] = useState<MasterReconDocSourceType>('Form 26AS');
  const [xferDest, setXferDest] = useState<MasterReconTransferBatch['destinationModule']>(
    'Income Tax – Tax Credit Reconciliation (26AS)'
  );

  const runs = useMemo(() => {
    return (state.masterTaxReconciliationRuns || []).filter(
      (r) => (!selectedClient || r.code === selectedClient) && (!selectedFy || r.fy === selectedFy)
    );
  }, [state.masterTaxReconciliationRuns, selectedClient, selectedFy]);

  const activeRun: MasterTaxReconciliationRun | null = runs[0] || null;

  const handleRunMasterRecon = () => {
    const run = buildMasterTaxReconciliationRun(state, {
      clientCode: selectedClient,
      fy: selectedFy,
      actor: actorName,
    });
    onMutateState((prev) => ({
      ...prev,
      masterTaxReconciliationRuns: [
        run,
        ...(prev.masterTaxReconciliationRuns || []).filter((r) => r.id !== run.id),
      ].slice(0, 40),
      auditLogs: [
        {
          id: uid(),
          timestamp: new Date().toISOString(),
          module: 'TDS Control' as const,
          summary: `Executed Master Tax Reconciliation (${run.code} · ${run.fy}: ${run.metrics.matchedCount} matched, ${run.metrics.reviewRequiredCount} review) by ${actorName}`,
          code: run.code,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 200),
    }));
    feedback.notify(
      'Master Tax Reconciliation Completed',
      'success',
      `${run.metrics.totalTransactionsIdentified} cross-source line(s) analysed with TIS/AIS anti-double-counting.`
    );
  };

  const handleCreateTransferPreview = () => {
    if (!activeRun) return;
    const batch = buildMasterReconTransferBatch({
      run: activeRun,
      sourceDocType: xferSource,
      destinationModule: xferDest,
      actor: actorName,
    });
    onMutateState((prev) => ({
      ...prev,
      masterReconTransfers: [batch, ...(prev.masterReconTransfers || [])].slice(0, 80),
    }));
    feedback.notify(
      'Transfer Preview Staged',
      'info',
      `Preview batch (${batch.recordCount} row(s)) awaiting CA approval before destination posting.`
    );
  };

  const handleApproveTransfer = (batchId: string) => {
    if (!canApprove) {
      feedback.notify(
        'Approval Permission Required',
        'error',
        'You need "Approve Reconciliations" permission to post staged reconciliation batches.'
      );
      return;
    }
    const res = approveAndPostTransferBatch({
      state,
      batchId,
      actor: actorName,
      run: activeRun || undefined,
    });
    if (!res.ok) {
      feedback.notify('Transfer Failed', 'error', res.message);
      return;
    }
    onMutateState(() => res.nextState);
    feedback.notify('Batch Approved & Posted', 'success', res.message);
  };

  const handleRejectTransfer = (batchId: string) => {
    onMutateState((prev) => ({
      ...prev,
      masterReconTransfers: (prev.masterReconTransfers || []).map((b) =>
        b.id === batchId ? { ...b, status: 'Rejected' } : b
      ),
    }));
  };

  const filteredLines = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.lines.filter((l) => {
      if (domainFilter !== 'ALL' && l.comparisonDomain !== domainFilter) return false;
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      return true;
    });
  }, [activeRun, domainFilter, statusFilter]);

  const domains = useMemo(() => {
    if (!activeRun) return [];
    return Array.from(new Set(activeRun.lines.map((l) => l.comparisonDomain)));
  }, [activeRun]);

  const pendingTransfers = useMemo(() => {
    return (state.masterReconTransfers || []).filter(
      (b) => (!selectedClient || b.code === selectedClient) && (!selectedFy || b.fy === selectedFy)
    );
  }, [state.masterReconTransfers, selectedClient, selectedFy]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <GitCompare className="w-5 h-5" />
            <span>MASTER AUTOMATED TAX RECONCILIATION CENTRE</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Unified 11-domain cross-source verification across Form 26AS, Form 168, AIS, TIS (strict non-double-counting), Forms 16/16A/130–133, Returns 138–144, Conso, Justification &amp; Challans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedClient}
            onChange={(e) => setSelectedClient(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium"
          >
            {clientOptions.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
          <select
            value={selectedFy}
            onChange={(e) => setSelectedFy(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
          >
            <option value="2026-27">TY 2026-27 (Act 2025)</option>
            <option value="2025-26">FY 2025-26 (Act 1961)</option>
            <option value="2024-25">FY 2024-25 (Act 1961)</option>
            <option value="2023-24">FY 2023-24 (Act 1961)</option>
          </select>

          <button
            type="button"
            onClick={handleRunMasterRecon}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3469] text-white font-semibold cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run Master Reconciliation</span>
          </button>

          {activeRun && (
            <>
              <button
                type="button"
                onClick={() => exportMasterReconExcel(activeRun)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportMasterReconCsv(activeRun)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-sky-600" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportMasterReconPdf(activeRun)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-rose-600" />
                <span>PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Safeguards Banner */}
      <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Integrity Guardrails Active:</strong> TIS &amp; AIS are never double-counted · Name-only similarity hits flag &ldquo;Awaiting Verification&rdquo; without confirming tax credit · Original extracted amounts remain immutable.
          </span>
        </div>
        {activeRun && activeRun.marchAprilTransitionFlagsCount > 0 && (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" />
            {activeRun.marchAprilTransitionFlagsCount} Mar–Apr 2026 transition flag(s)
          </span>
        )}
      </div>

      {!activeRun ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <GitCompare className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Ready to Compile Master Tax Reconciliation Statement
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto mt-1">
            Click <strong>Run Master Reconciliation</strong> above to cross-match all uploaded Document Intelligence files (26AS, 168, AIS, TIS, ITR, Bank), Certificates (130–133 / 16 / 16A / 27D), Conso files, Justification reports, and Challans for {selectedClient} ({selectedFy}).
          </p>
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Docs Analysed</div>
              <div className="text-lg font-bold font-mono tabular-nums">{activeRun.metrics.totalDocumentsAnalysed}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Matched Lines</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-600">{activeRun.metrics.matchedCount}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Unmatched / Variance</div>
              <div className="text-lg font-bold font-mono tabular-nums text-rose-600">{activeRun.metrics.unmatchedCount}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Review Required</div>
              <div className="text-lg font-bold font-mono tabular-nums text-amber-600">{activeRun.metrics.reviewRequiredCount}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Source Credit</div>
              <div className="text-base font-bold font-mono tabular-nums">{money(activeRun.metrics.totalSourceAmount)}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Variance Gap</div>
              <div className="text-base font-bold font-mono tabular-nums text-rose-600">{money(activeRun.metrics.totalDifferencesAmount)}</div>
            </div>
          </div>

          {/* Filter Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
            <select
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All Comparison Domains ({domains.length})</option>
              {domains.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All Statuses</option>
              <option value="Matched">Matched</option>
              <option value="Amount Difference">Amount Difference</option>
              <option value="Missing Source">Missing Source</option>
              <option value="Awaiting Verification">Awaiting Verification</option>
              <option value="Period Difference">Period Difference</option>
              <option value="Resolved">Resolved</option>
            </select>

            <span className="ml-auto text-[11px] text-slate-500">
              Showing {filteredLines.length} of {activeRun.lines.length} comparison lines
            </span>
          </div>

          {/* Master Reconciliation Statement Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left">Domain &amp; Particulars</th>
                    <th className="px-3 py-2 text-left">Source Record</th>
                    <th className="px-3 py-2 text-right">Source Amt</th>
                    <th className="px-3 py-2 text-left">Compared Against</th>
                    <th className="px-3 py-2 text-right">Compared Amt</th>
                    <th className="px-3 py-2 text-right">Difference</th>
                    <th className="px-3 py-2 text-left">Status &amp; Suggested Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLines.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No reconciliation lines available for the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredLines.map((l) => (
                      <tr key={l.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2.5 max-w-[230px]">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {l.comparisonDomain}
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                            {l.particulars}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {l.panOrTan} · {l.statutoryPeriod}
                          </div>
                          {l.transitionRuleFlag && (
                            <div className="mt-1 text-[10px] text-amber-700 dark:text-amber-400 font-medium">
                              {l.transitionRuleFlag}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 max-w-[180px]">
                          <div className="font-semibold">{l.sourceDocType}</div>
                          <div className="text-[11px] text-slate-500">{l.sourceRef}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {money(l.sourceAmount)}
                        </td>
                        <td className="px-3 py-2.5 max-w-[180px]">
                          <div className="font-semibold">{l.comparedDocType}</div>
                          <div className="text-[11px] text-slate-500">{l.comparedRef}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{l.matchBasis}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {money(l.comparedAmount)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums font-bold ${
                            Math.abs(l.difference) <= 5 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {money(l.difference)}
                        </td>
                        <td className="px-3 py-2.5 max-w-[250px]">
                          <div
                            className={`font-bold ${
                              l.status === 'Matched' || l.status === 'Resolved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : l.status === 'Awaiting Verification' || l.status === 'Period Difference'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {l.status}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            {l.possibleReason}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">{l.suggestedAction}</div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Part 7: Controlled Preview-and-Approval Transfer Queue */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>Controlled Reconciliation Transfer Queue (Preview &amp; CA Approval Required)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Stage verified records from reconciliation into target return/certificate modules without overwriting unverified entries.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={xferSource}
                  onChange={(e) => setXferSource(e.target.value as MasterReconDocSourceType)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {(activeRun.sourcesIncluded.length > 0
                    ? activeRun.sourcesIncluded
                    : (['Form 26AS', 'Form 168', 'AIS', 'TIS', 'Form 16', 'Form 130'] as MasterReconDocSourceType[])
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400">→</span>
                <select
                  value={xferDest}
                  onChange={(e) =>
                    setXferDest(e.target.value as MasterReconTransferBatch['destinationModule'])
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 max-w-xs"
                >
                  {DESTINATION_MODULES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCreateTransferPreview}
                  className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer"
                >
                  Stage Transfer Preview
                </button>
              </div>
            </div>

            {pendingTransfers.length > 0 && (
              <div className="space-y-2 text-xs">
                {pendingTransfers.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {b.sourceDocType} → {b.destinationModule} ({b.recordCount} row(s))
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{b.previewSummary}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold text-[11px] ${
                          b.status === 'Approved & Posted'
                            ? 'text-emerald-600'
                            : b.status === 'Rejected'
                            ? 'text-rose-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {b.status}
                      </span>
                      {b.status === 'Preview Pending Approval' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApproveTransfer(b.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Approve &amp; Post</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectTransfer(b.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 text-rose-600 text-[11px] font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
