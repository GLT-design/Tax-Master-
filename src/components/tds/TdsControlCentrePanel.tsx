import React, { useMemo, useState } from 'react';
import {
  AppState,
  QuarterKey,
  TdsControlChecklistItem,
  TdsControlStage,
} from '../../types';
import { buildDynamicTdsControlChecklist } from '../../utils/tdsIntelligenceEngine';
import { is2025Act, QK, todayISO, uid } from '../../utils/tds';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useUiFeedback } from '../UiFeedback';

interface TdsControlCentrePanelProps {
  state: AppState;
  fy: string;
  quarter: QuarterKey;
  onUpdateControlItems: (items: TdsControlChecklistItem[], auditNote?: string) => void;
}

const CONTROL_STAGES: TdsControlStage[] = [
  'Deductor Verification',
  'Transaction Verification',
  'Challan and Payment Verification',
  'Return Preparation',
  'FVU and Filing',
];

export const TdsControlCentrePanel: React.FC<TdsControlCentrePanelProps> = ({
  state,
  fy,
  quarter,
  onUpdateControlItems,
}) => {
  const { notify } = useUiFeedback();
  const [selectedQuarter, setSelectedQuarter] = useState<QuarterKey>(quarter || 'Q1');
  const [selectedForm, setSelectedForm] = useState<string>('26Q');
  const [activeStage, setActiveStage] = useState<'ALL' | TdsControlStage>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TdsControlChecklistItem['priority']>('ALL');
  const [showAddForm, setShowAddForm] = useState(false);
  const [customTaskTitle, setCustomTaskTitle] = useState('');
  const [customTaskStage, setCustomTaskStage] = useState<TdsControlStage>('Return Preparation');
  const [customTaskPriority, setCustomTaskPriority] = useState<TdsControlChecklistItem['priority']>('High');
  const [customTaskAssignee, setCustomTaskAssignee] = useState('Partner Review');

  const act2025 = is2025Act(
    state.ui?.yearMode === 'ty' ? state.ui?.ty : fy,
    state.ui?.yearMode || 'fy'
  );

  const checklist = useMemo(
    () =>
      buildDynamicTdsControlChecklist({
        fy,
        quarter: selectedQuarter,
        act2025,
        formType: selectedForm,
        records: state.records || [],
        deductors: state.deductors || [],
        existingItems: state.tdsControlItems || [],
      }),
    [fy, selectedQuarter, act2025, selectedForm, state.records, state.deductors, state.tdsControlItems]
  );

  const stageProgress = useMemo(() => {
    return CONTROL_STAGES.map((stage) => {
      const items = checklist.filter((i) => i.stage === stage);
      const done = items.filter((i) => i.completed || i.status === 'Completed').length;
      const escalated = items.filter((i) => i.status === 'Escalated').length;
      return {
        stage,
        total: items.length,
        done,
        escalated,
        pct: items.length > 0 ? Math.round((done / items.length) * 100) : 0,
      };
    });
  }, [checklist]);

  const totalDone = checklist.filter((i) => i.completed || i.status === 'Completed').length;
  const overallPct = checklist.length > 0 ? Math.round((totalDone / checklist.length) * 100) : 0;
  const escalatedCount = checklist.filter((i) => i.status === 'Escalated').length;

  const filteredItems = useMemo(() => {
    return checklist.filter((item) => {
      if (activeStage !== 'ALL' && item.stage !== activeStage) return false;
      if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [checklist, activeStage, priorityFilter]);

  const persistUpdate = (updatedItem: TdsControlChecklistItem, note?: string) => {
    const existingList = state.tdsControlItems || [];
    const idx = existingList.findIndex((x) => x.id === updatedItem.id);
    const nextList =
      idx >= 0
        ? existingList.map((x) => (x.id === updatedItem.id ? updatedItem : x))
        : [updatedItem, ...existingList];
    onUpdateControlItems(nextList, note);
  };

  const handleToggleComplete = (item: TdsControlChecklistItem) => {
    const nextDone = !item.completed;
    const updated: TdsControlChecklistItem = {
      ...item,
      completed: nextDone,
      status: nextDone ? 'Completed' : 'Pending',
      updatedAt: new Date().toISOString(),
      auditNotes: [
        `${new Date().toISOString().slice(0, 16).replace('T', ' ')}: Marked ${nextDone ? 'Completed' : 'Pending'}`,
        ...(item.auditNotes || []),
      ].slice(0, 10),
    };
    persistUpdate(updated, `TDS Control Centre [${selectedQuarter}]: ${item.title} -> ${updated.status}`);
  };

  const handleFieldChange = (
    item: TdsControlChecklistItem,
    patch: Partial<Pick<TdsControlChecklistItem, 'status' | 'assignee' | 'dueDate' | 'remarks'>>
  ) => {
    const nextStatus = patch.status || item.status;
    const updated: TdsControlChecklistItem = {
      ...item,
      ...patch,
      completed: nextStatus === 'Completed' ? true : patch.status ? false : item.completed,
      updatedAt: new Date().toISOString(),
    };
    persistUpdate(updated);
  };

  const handleAddCustomTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTaskTitle.trim()) return;
    const newItem: TdsControlChecklistItem = {
      id: `tds-custom-${uid()}`,
      stage: customTaskStage,
      title: customTaskTitle.trim(),
      description: `Custom firm verification control for ${selectedForm} (${selectedQuarter} FY ${fy}).`,
      statutoryRef: 'Internal Practice Control',
      priority: customTaskPriority,
      status: 'Pending',
      quarter: selectedQuarter,
      fy,
      formType: selectedForm,
      dueDate: todayISO(),
      assignee: customTaskAssignee.trim() || 'Partner Review',
      remarks: '',
      completed: false,
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const nextList = [newItem, ...(state.tdsControlItems || [])];
    onUpdateControlItems(nextList, `Added TDS Control Task: ${newItem.title} (${selectedQuarter})`);
    setCustomTaskTitle('');
    setShowAddForm(false);
    notify('Control Task Added', 'success', `Added "${newItem.title}" to ${customTaskStage}.`);
  };

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#881337] dark:text-[#f5d061]">
            <ClipboardCheck className="w-4 h-4" />
            <span>TDS &amp; TCS Compliance Control Centre (5 Statutory Stages)</span>
          </div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            {selectedForm} · {selectedQuarter} · FY {fy} ({act2025 ? '2025 Act Cl. 392–394' : '1961 Act Ch. XVII-B'})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Overall Stage Readiness: <strong className="font-mono text-slate-800 dark:text-slate-200">{overallPct}%</strong> ({totalDone}/{checklist.length} verified)
            {escalatedCount > 0 ? ` · ${escalatedCount} escalated alert(s)` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedQuarter}
            onChange={(e) => setSelectedQuarter(e.target.value as QuarterKey)}
            className="border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 font-semibold"
          >
            {QK.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
          <select
            value={selectedForm}
            onChange={(e) => setSelectedForm(e.target.value)}
            className="border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 font-semibold"
          >
            <option value="24Q">Form 24Q (Salary)</option>
            <option value="26Q">Form 26Q (Domestic Non-Salary)</option>
            <option value="27Q">Form 27Q (Non-Resident / Sec 195)</option>
            <option value="27EQ">Form 27EQ (TCS)</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as any)}
            className="border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 font-semibold"
          >
            <option value="ALL">All Priorities</option>
            <option value="Critical">Critical Only</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Control Task</span>
          </button>
        </div>
      </div>

      {/* Escalation Alert Banner */}
      {escalatedCount > 0 && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 flex items-center gap-2.5 text-xs text-rose-900 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Escalation Active:</strong> {escalatedCount} control step(s) for {selectedQuarter} ({selectedForm}) are overdue or within 7 days of statutory due date and remain incomplete.
          </span>
        </div>
      )}

      {/* 5 Statutory Stage Progress Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {stageProgress.map((sp, idx) => {
          const isSelected = activeStage === sp.stage;
          return (
            <button
              key={sp.stage}
              type="button"
              onClick={() => setActiveStage(isSelected ? 'ALL' : sp.stage)}
              className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                isSelected
                  ? 'border-[#881337] bg-[#fff1f2] dark:bg-rose-950/30 dark:border-[#f5d061]'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                <span>STAGE {idx + 1}</span>
                <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {sp.done}/{sp.total}
                </span>
              </div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-white mt-1 line-clamp-2 min-h-[2rem]">
                {sp.stage}
              </div>
              <div className="w-full h-1.5 rounded bg-slate-200 dark:bg-slate-700 mt-2 overflow-hidden">
                <div
                  className={`h-full transition-all ${sp.pct === 100 ? 'bg-emerald-600' : 'bg-[#881337]'}`}
                  style={{ width: `${sp.pct}%` }}
                />
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1 flex justify-between">
                <span>{sp.pct}% ready</span>
                {sp.escalated > 0 && <span className="text-rose-600 font-bold">{sp.escalated} escalated</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Add Custom Control Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddCustomTask}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs"
        >
          <label className="flex flex-col gap-1 md:col-span-2">
            <span className="font-bold">Control Step Title *</span>
            <input
              required
              value={customTaskTitle}
              onChange={(e) => setCustomTaskTitle(e.target.value)}
              placeholder="e.g. Obtain Sec 197 LDC Copy from ABC Logistics"
              className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded px-2.5 py-1.5"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">Verification Stage</span>
            <select
              value={customTaskStage}
              onChange={(e) => setCustomTaskStage(e.target.value as TdsControlStage)}
              className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded px-2.5 py-1.5"
            >
              {CONTROL_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-bold">Priority / Assignee</span>
            <div className="flex gap-1.5">
              <select
                value={customTaskPriority}
                onChange={(e) => setCustomTaskPriority(e.target.value as any)}
                className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded px-2 py-1.5"
              >
                <option>Critical</option>
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
              <input
                value={customTaskAssignee}
                onChange={(e) => setCustomTaskAssignee(e.target.value)}
                placeholder="Assignee"
                className="flex-1 min-w-0 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded px-2 py-1.5"
              />
            </div>
          </label>
          <div className="md:col-span-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-[#881337] text-white font-bold cursor-pointer"
            >
              Save Control Item
            </button>
          </div>
        </form>
      )}

      {/* Control Items Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">Done</th>
                <th className="py-2.5 px-3">Stage &amp; Statutory Verification Control</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Responsible</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Remarks / Audit Trail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredItems.map((item) => {
                const prioCls =
                  item.priority === 'Critical'
                    ? 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-800'
                    : item.priority === 'High'
                    ? 'text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-800'
                    : item.priority === 'Medium'
                    ? 'text-sky-800 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/40 dark:border-sky-800'
                    : 'text-slate-700 bg-slate-100 border-slate-300 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700';

                return (
                  <tr key={item.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 align-top">
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(item)}
                        className="cursor-pointer inline-flex items-center justify-center"
                        aria-label={`Toggle ${item.title}`}
                      >
                        {item.completed ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <span className="w-5 h-5 rounded border-2 border-slate-300 dark:border-slate-600 inline-block hover:border-[#881337]" />
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-3 min-w-[260px]">
                      <div className="text-[10.5px] font-bold text-[#881337] dark:text-[#f5d061]">
                        {item.stage} · {item.statutoryRef}
                      </div>
                      <div
                        className={`font-bold text-slate-900 dark:text-white mt-0.5 ${
                          item.completed ? 'line-through text-slate-400 dark:text-slate-500' : ''
                        }`}
                      >
                        {item.title}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.description}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${prioCls}`}>
                        {item.priority}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          handleFieldChange(item, { status: e.target.value as TdsControlChecklistItem['status'] })
                        }
                        className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2 py-1 text-[11px] font-semibold"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In Review">In Review</option>
                        <option value="Completed">Completed</option>
                        <option value="Escalated">Escalated</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="text"
                        value={item.assignee}
                        onChange={(e) => handleFieldChange(item, { assignee: e.target.value })}
                        className="w-32 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2 py-1 text-[11px]"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="date"
                        value={item.dueDate}
                        onChange={(e) => handleFieldChange(item, { dueDate: e.target.value })}
                        className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2 py-1 text-[11px] font-mono"
                      />
                    </td>
                    <td className="py-3 px-3 min-w-[200px]">
                      <input
                        type="text"
                        value={item.remarks}
                        placeholder="Add verification note..."
                        onChange={(e) => handleFieldChange(item, { remarks: e.target.value })}
                        className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded px-2 py-1 text-[11px]"
                      />
                      {item.auditNotes && item.auditNotes.length > 0 && (
                        <div className="text-[10px] text-slate-400 mt-1 font-mono truncate" title={item.auditNotes[0]}>
                          {item.auditNotes[0]}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-3 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Changes save automatically to Practice Workspace State &amp; Audit Trail.</span>
        </span>
        {activeStage !== 'ALL' && (
          <button
            type="button"
            onClick={() => setActiveStage('ALL')}
            className="font-bold text-[#881337] dark:text-[#f5d061] hover:underline cursor-pointer"
          >
            Show All 5 Stages
          </button>
        )}
      </div>
    </div>
  );
};
