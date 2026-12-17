import React, { useMemo, useState } from 'react';
import {
  AppState,
  ClientLedgerMappingRule,
  LedgerAccount,
  LedgerClassificationStatus5,
} from '../../types';
import { fmtD, money, uid } from '../../utils/tds';
import {
  classifyStatementLinesWithClientRules,
  mergeDuplicateLedgersSafe,
  renameLedgerSafe,
} from '../../utils/enterpriseAccountingEngine';
import { useUiFeedback } from '../UiFeedback';
import { CheckCircle2, GitMerge, Pencil, Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';

interface LedgerClassificationAndMergePanelProps {
  state: AppState;
  activeClient: string;
  activeFy: string;
  currentUser: string;
  ledgers: LedgerAccount[];
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

const ALL_5_CLASSIFICATIONS: LedgerClassificationStatus5[] = [
  'Automatically Classified – High Confidence',
  'Suggested – Review Required',
  'Unmapped',
  'Suspense',
  'Manually Approved',
];

export const LedgerClassificationAndMergePanel: React.FC<LedgerClassificationAndMergePanelProps> = ({
  state,
  activeClient,
  activeFy,
  currentUser,
  ledgers,
  onMutateState,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [ruleForm, setRuleForm] = useState({
    ruleName: '',
    pattern: '',
    matchField: 'any' as ClientLedgerMappingRule['matchField'],
    txnDirection: 'Both' as ClientLedgerMappingRule['txnDirection'],
    targetLedgerId: ledgers[0]?.id || '',
    tdsSection: '',
  });
  const [renameTargetId, setRenameTargetId] = useState(ledgers[0]?.id || '');
  const [renameNewName, setRenameNewName] = useState('');
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');

  const clientRules = useMemo(
    () => (state.clientLedgerMappingRules || []).filter((r) => r.code === activeClient),
    [state.clientLedgerMappingRules, activeClient]
  );

  const clientLines = useMemo(
    () =>
      (state.bankStatementLines || []).filter(
        (l) => l.code === activeClient && l.fy === activeFy && l.reviewStatus !== 'Rejected'
      ),
    [state.bankStatementLines, activeClient, activeFy]
  );

  const filteredLines = useMemo(
    () =>
      statusFilter === 'All'
        ? clientLines
        : clientLines.filter((l) => (l.classificationStatus || 'Suggested – Review Required') === statusFilter),
    [clientLines, statusFilter]
  );

  const counts = useMemo(() => {
    const map: Record<LedgerClassificationStatus5, number> = {
      'Automatically Classified – High Confidence': 0,
      'Suggested – Review Required': 0,
      Unmapped: 0,
      Suspense: 0,
      'Manually Approved': 0,
    };
    clientLines.forEach((l) => {
      const st = l.classificationStatus || 'Suggested – Review Required';
      map[st] = (map[st] || 0) + 1;
    });
    return map;
  }, [clientLines]);

  const handleRunAutoClassify = () => {
    const res = classifyStatementLinesWithClientRules({
      lines: state.bankStatementLines || [],
      rules: state.clientLedgerMappingRules || [],
      ledgers,
      clientCode: activeClient,
    });
    onMutateState(
      (prev) => ({
        ...prev,
        bankStatementLines: res.updatedLines,
      }),
      `Ran client-isolated auto ledger classification for ${activeClient}`
    );
    notify(
      'Ledger Auto-Classification Complete',
      'success',
      `High Confidence: ${res.counts['Automatically Classified – High Confidence']} · Review Required: ${res.counts['Suggested – Review Required']}`
    );
  };

  const handleCreateClientRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleForm.ruleName.trim() || !ruleForm.pattern.trim()) {
      notify('Enter Rule Name and Match Pattern', 'warning');
      return;
    }
    const target = ledgers.find((l) => l.id === ruleForm.targetLedgerId) || ledgers[0];
    if (!target) {
      notify('Create or seed Chart of Accounts first', 'warning');
      return;
    }
    const newRule: ClientLedgerMappingRule = {
      id: `clmr-${uid()}`,
      code: activeClient, // Strict client isolation key
      ruleName: ruleForm.ruleName.trim(),
      pattern: ruleForm.pattern.trim(),
      matchField: ruleForm.matchField,
      txnDirection: ruleForm.txnDirection,
      targetLedgerId: target.id,
      targetLedgerName: target.name,
      tdsSection: ruleForm.tdsSection.trim() || undefined,
      createdBy: currentUser,
      createdAt: new Date().toISOString(),
      active: true,
    };
    onMutateState(
      (prev) => ({
        ...prev,
        clientLedgerMappingRules: [newRule, ...(prev.clientLedgerMappingRules || [])],
      }),
      `Added client-isolated ledger mapping rule "${newRule.ruleName}" for ${activeClient}`
    );
    setRuleForm((p) => ({ ...p, ruleName: '', pattern: '', tdsSection: '' }));
    notify('Client Mapping Rule Saved', 'success', `Strictly isolated to ${activeClient}`);
  };

  const handleRenameLedger = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTargetId || !renameNewName.trim()) {
      notify('Select ledger and enter new name', 'warning');
      return;
    }
    onMutateState(
      (prev) => renameLedgerSafe(prev, { clientCode: activeClient, ledgerId: renameTargetId, newName: renameNewName }),
      `Renamed ledger to "${renameNewName.trim()}" across vouchers & rules (${activeClient})`
    );
    setRenameNewName('');
    notify('Ledger Safely Renamed', 'success', 'Updated across vouchers, mappings, and bank rules.');
  };

  const handleMergeLedgers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) {
      notify('Select two different ledgers to merge', 'warning');
      return;
    }
    const src = ledgers.find((l) => l.id === mergeSourceId);
    const tgt = ledgers.find((l) => l.id === mergeTargetId);
    if (!src || !tgt) return;

    const ok = await confirmAction({
      title: `Merge "${src.name}" into "${tgt.name}"?`,
      message: `All voucher lines, bank rules, opening balances, and Dr/Cr allocations from "${src.name}" will move into "${tgt.name}". This cannot be undone.`,
      confirmLabel: 'Merge Duplicate Ledgers',
    });
    if (!ok) return;

    onMutateState(
      (prev) =>
        mergeDuplicateLedgersSafe(prev, {
          clientCode: activeClient,
          sourceLedgerId: mergeSourceId,
          targetLedgerId: mergeTargetId,
          actor: currentUser,
        }),
      `Merged duplicate ledger "${src.name}" into "${tgt.name}"`
    );
    setMergeSourceId('');
    notify('Duplicate Ledgers Merged Safely', 'success', `${src.name} → ${tgt.name}`);
  };

  return (
    <div className="space-y-4">
      {/* Header & 5-Status Summary */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
            Automatic Ledger Classification &amp; Safe Ledger Consolidation
          </h3>
          <p className="text-xs text-slate-500">
            Client-isolated rules for {activeClient} · Preserves original narrations · Never auto-posts uncertain matches.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunAutoClassify}
          className="px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#1e3a8a] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Run Auto-Classify Engine
        </button>
      </div>

      {/* 5 Status Filter Bar */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStatusFilter('All')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            statusFilter === 'All' ? 'bg-[#0f2145] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          All ({clientLines.length})
        </button>
        {ALL_5_CLASSIFICATIONS.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              statusFilter === st ? 'bg-[#0f2145] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {st} ({counts[st] || 0})
          </button>
        ))}
      </div>

      {/* Classification Review Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
              <th className="p-2.5">Date</th>
              <th className="p-2.5">Original Bank Narration</th>
              <th className="p-2.5 text-right">Amount</th>
              <th className="p-2.5">Classification Status</th>
              <th className="p-2.5">Reason &amp; Confidence</th>
              <th className="p-2.5">Target Ledger</th>
              <th className="p-2.5 text-right">Approve</th>
            </tr>
          </thead>
          <tbody>
            {filteredLines.slice(0, 80).map((ln) => (
              <tr key={ln.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="p-2.5 font-mono tabular-nums whitespace-nowrap">{fmtD(ln.txnDate)}</td>
                <td className="p-2.5 max-w-[260px]">
                  <div className="font-medium truncate">{ln.originalNarration || ln.narration}</div>
                  {ln.partyName && <div className="text-[11px] text-slate-500">Party: {ln.partyName}</div>}
                </td>
                <td className="p-2.5 text-right font-mono tabular-nums font-bold">
                  {ln.credit > 0 ? `+ ${money(ln.credit)}` : `- ${money(ln.debit)}`}
                </td>
                <td className="p-2.5 font-semibold">
                  <span
                    className={
                      ln.classificationStatus === 'Manually Approved' || ln.classificationStatus === 'Automatically Classified – High Confidence'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : ln.classificationStatus === 'Suggested – Review Required'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }
                  >
                    {ln.classificationStatus || 'Suggested – Review Required'}
                  </span>
                </td>
                <td className="p-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                  {ln.classificationReason || 'Default heuristic'} {ln.aiConfidence ? `(${Math.round(ln.aiConfidence * 100)}%)` : ''}
                </td>
                <td className="p-2.5">
                  <select
                    value={ln.suggestedLedger || ''}
                    onChange={(e) =>
                      onMutateState((prev) => ({
                        ...prev,
                        bankStatementLines: (prev.bankStatementLines || []).map((b) =>
                          b.id === ln.id ? { ...b, suggestedLedger: e.target.value } : b
                        ),
                      }))
                    }
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 max-w-[200px]"
                  >
                    {ln.suggestedLedger && <option value={ln.suggestedLedger}>{ln.suggestedLedger}</option>}
                    {ledgers.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() =>
                      onMutateState((prev) => ({
                        ...prev,
                        bankStatementLines: (prev.bankStatementLines || []).map((b) =>
                          b.id === ln.id
                            ? { ...b, classificationStatus: 'Manually Approved', reviewStatus: 'Approved' }
                            : b
                        ),
                      }))
                    }
                    className="px-2.5 py-1 rounded border border-emerald-300 text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Approve
                  </button>
                </td>
              </tr>
            ))}
            {filteredLines.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-500">
                  No bank statement transactions found for classification under {activeClient}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Client-Isolated Rules + Rename & Duplicate Merge */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={handleCreateClientRule} className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Client-Isolated Mapping Rules ({clientRules.length} active for {activeClient})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              value={ruleForm.ruleName}
              onChange={(e) => setRuleForm((p) => ({ ...p, ruleName: e.target.value }))}
              placeholder="Rule name (e.g. AWS Cloud)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              value={ruleForm.pattern}
              onChange={(e) => setRuleForm((p) => ({ ...p, pattern: e.target.value }))}
              placeholder="Contains text (e.g. AMAZON WEB)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <select
              value={ruleForm.targetLedgerId}
              onChange={(e) => setRuleForm((p) => ({ ...p, targetLedgerId: e.target.value }))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {ledgers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold whitespace-nowrap cursor-pointer"
            >
              Add Client Rule
            </button>
          </div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {clientRules.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 p-2 rounded border border-slate-100 dark:border-slate-800">
                <div>
                  <span className="font-semibold">{r.ruleName}</span> · Match "<span className="font-mono">{r.pattern}</span>" → <strong>{r.targetLedgerName}</strong>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onMutateState((prev) => ({
                      ...prev,
                      clientLedgerMappingRules: (prev.clientLedgerMappingRules || []).filter((x) => x.id !== r.id),
                    }))
                  }
                  className="text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </form>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
          <form onSubmit={handleRenameLedger} className="space-y-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="font-bold flex items-center gap-1.5">
              <Pencil className="w-3.5 h-3.5" /> Safe Ledger Rename
            </div>
            <select
              value={renameTargetId}
              onChange={(e) => setRenameTargetId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {ledgers.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <input
              value={renameNewName}
              onChange={(e) => setRenameNewName(e.target.value)}
              placeholder="New Ledger Name..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <button type="submit" className="w-full py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              Rename Across Vouchers &amp; Rules
            </button>
          </form>

          <form onSubmit={handleMergeLedgers} className="space-y-2">
            <div className="font-bold flex items-center gap-1.5">
              <GitMerge className="w-3.5 h-3.5" /> Merge Duplicate Ledgers
            </div>
            <select
              value={mergeSourceId}
              onChange={(e) => setMergeSourceId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">Source Ledger (Will be merged)</option>
              {ledgers.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <select
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">Target Ledger (Retained)</option>
              {ledgers.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <button type="submit" className="w-full py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold cursor-pointer">
              Merge Ledgers Safely
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
