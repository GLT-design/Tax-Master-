import React, { useMemo, useState } from 'react';
import {
  ChecklistSuiteReturnType,
  StatutoryChecklistTask,
} from '../types';
import {
  buildDefaultStatutoryChecklists,
  uid,
} from '../utils/tds';
import {
  CheckSquare,
  Edit3,
  ListChecks,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Square,
  Trash2,
} from 'lucide-react';
import { getAuraCardProps } from '../utils/aura3d';

const RETURN_SUBTYPE_OPTIONS: Record<ChecklistSuiteReturnType, string[]> = {
  GST: ['GSTR-1', 'GSTR-2B / 3B', 'GSTR-3B', 'GSTR-9 / 9C', 'CMP-08', 'ITC-04', 'All GST'],
  IT: ['ITR-1..7 / ITR-U', 'AIS / 26AS', 'Form 3CD', 'Advance Tax', 'All IT'],
  TDS: ['24Q / 26Q / 27Q', '27EQ (TCS)', 'Challan 281', 'FVU / 27A', 'Form 16 / 16A', 'All TDS'],
};

const RETURN_CATEGORY_META: Record<
  ChecklistSuiteReturnType,
  { label: string; fullTitle: string }
> = {
  GST: { label: 'GST', fullTitle: 'GST Returns (GSTR-1, 2B, 3B, 9, CMP-08)' },
  IT: { label: 'IT', fullTitle: 'Income Tax Returns (ITR-1..7, ITR-U, AIS, 3CD)' },
  TDS: { label: 'TDS', fullTitle: 'TDS / TCS Statements (24Q, 26Q, 27Q, 27EQ, FVU)' },
};

interface ComplianceChecklistProps {
  items: StatutoryChecklistTask[];
  onAddTask: (task: StatutoryChecklistTask) => void;
  onUpdateTask: (task: StatutoryChecklistTask) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onResetDefaultsForCategory: (category: ChecklistSuiteReturnType, defaults: StatutoryChecklistTask[]) => void;
}

export const ComplianceChecklist: React.FC<ComplianceChecklistProps> = ({
  items,
  onAddTask,
  onUpdateTask,
  onToggleTask,
  onDeleteTask,
  onResetDefaultsForCategory,
}) => {
  const [activeCategory, setActiveCategory] = useState<ChecklistSuiteReturnType>('GST');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubType, setEditSubType] = useState('');
  const [editPriority, setEditPriority] = useState<'High' | 'Medium' | 'Low'>('Medium');
  const [editDescription, setEditDescription] = useState('');

  // New task form state
  const [newTitle, setNewTitle] = useState('');
  const [newSubType, setNewSubType] = useState(RETURN_SUBTYPE_OPTIONS.GST[0]);
  const [newPriority, setNewPriority] = useState<'High' | 'Medium' | 'Low'>('High');
  const [newDescription, setNewDescription] = useState('');

  const handleSelectCategory = (cat: ChecklistSuiteReturnType) => {
    setActiveCategory(cat);
    setNewSubType(RETURN_SUBTYPE_OPTIONS[cat][0]);
    setEditingId(null);
  };

  const categoryStats = useMemo(() => {
    const out: Record<ChecklistSuiteReturnType, { total: number; done: number }> = {
      GST: { total: 0, done: 0 },
      IT: { total: 0, done: 0 },
      TDS: { total: 0, done: 0 },
    };
    items.forEach((item) => {
      if (out[item.returnCategory]) {
        out[item.returnCategory].total += 1;
        if (item.completed) out[item.returnCategory].done += 1;
      }
    });
    return out;
  }, [items]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (item.returnCategory !== activeCategory) return false;
      if (!q) return true;
      return [item.title, item.description || '', item.returnSubType || '', item.priority]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, activeCategory, search]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    onAddTask({
      id: uid(),
      returnCategory: activeCategory,
      returnSubType: newSubType,
      title,
      description: newDescription.trim(),
      priority: newPriority,
      completed: false,
      updatedAt: new Date().toISOString(),
    });
    setNewTitle('');
    setNewDescription('');
  };

  const startEdit = (item: StatutoryChecklistTask) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditSubType(item.returnSubType || RETURN_SUBTYPE_OPTIONS[item.returnCategory][0]);
    setEditPriority(item.priority);
    setEditDescription(item.description || '');
  };

  const saveEdit = (item: StatutoryChecklistTask) => {
    if (!editTitle.trim()) return;
    onUpdateTask({
      ...item,
      title: editTitle.trim(),
      returnSubType: editSubType,
      priority: editPriority,
      description: editDescription.trim(),
      updatedAt: new Date().toISOString(),
    });
    setEditingId(null);
  };

  const handleRestoreDefaults = () => {
    const freshDefaults = buildDefaultStatutoryChecklists()
      .filter((d) => d.returnCategory === activeCategory)
      .map((d) => ({ ...d, id: uid(), updatedAt: new Date().toISOString() }));
    onResetDefaultsForCategory(activeCategory, freshDefaults);
  };

  const activeCounts = categoryStats[activeCategory];
  const pct = activeCounts.total > 0 ? Math.round((activeCounts.done / activeCounts.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-[#d4af37]" />
              <span>Statutory Return Compliance Checklist Builder</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Define custom verification task lists per statutory return type (GST, IT, TDS). Changes appear live as interactive task markers on each suite dashboard.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load Standard {activeCategory} Template</span>
          </button>
        </div>

        {/* Category Segmented Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['GST', 'IT', 'TDS'] as ChecklistSuiteReturnType[]).map((cat) => {
              const st = categoryStats[cat];
              const isSelected = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#0f2145] text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                  }`}
                >
                  {RETURN_CATEGORY_META[cat].label} ({st.done}/{st.total})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {RETURN_CATEGORY_META[activeCategory].fullTitle} · {pct}% done
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${activeCategory} tasks...`}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md pl-8 pr-3 py-1 text-xs w-52 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Add Custom Task Form */}
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Task Title ({activeCategory}) *
            </label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={`e.g. Verify ${activeCategory} reconciliation & working papers`}
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Return Form
            </label>
            <select
              value={newSubType}
              onChange={(e) => setNewSubType(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {RETURN_SUBTYPE_OPTIONS[activeCategory].map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Priority
            </label>
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as 'High' | 'Medium' | 'Low')}
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <div className="md:col-span-3 flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Verification Note (Optional)
              </label>
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Section / rule reference..."
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#091326] text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Task</span>
            </button>
          </div>
        </form>

        {/* Task List */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {visibleItems.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  item.completed ? 'bg-slate-50/80 dark:bg-slate-900/50' : 'bg-white dark:bg-slate-900 hover:bg-slate-50/60 dark:hover:bg-slate-800/60'
                }`}
              >
                {isEditing ? (
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="sm:col-span-5 border border-slate-300 rounded px-2 py-1 bg-white font-semibold"
                    />
                    <select
                      value={editSubType}
                      onChange={(e) => setEditSubType(e.target.value)}
                      className="sm:col-span-2 border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      {RETURN_SUBTYPE_OPTIONS[activeCategory].map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as 'High' | 'Medium' | 'Low')}
                      className="sm:col-span-2 border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                    <input
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Verification notes..."
                      className="sm:col-span-3 border border-slate-300 rounded px-2 py-1 bg-white"
                    />
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onToggleTask(item.id)}
                      className="mt-0.5 text-[#0f2145] hover:text-[#091326] cursor-pointer shrink-0"
                      aria-label={item.completed ? 'Mark task pending' : 'Mark task complete'}
                    >
                      {item.completed ? (
                        <CheckSquare className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-bold ${
                          item.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {item.returnSubType || activeCategory}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            item.priority === 'High'
                              ? 'text-rose-700'
                              : item.priority === 'Medium'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          Priority: {item.priority}
                        </span>
                        {item.description && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.description}</span>
                          </>
                        )}
                        {item.completed && item.completedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-mono">
                              Completed {new Date(item.completedAt).toLocaleDateString()}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 shrink-0 text-xs">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => saveEdit(item)}
                        className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="p-1.5 text-slate-500 hover:text-[#0f2145] dark:text-[#f5d061] cursor-pointer"
                        title="Edit task"
                        aria-label="Edit checklist task"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(item.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer"
                        title="Delete task"
                        aria-label="Delete checklist task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {visibleItems.length === 0 && (
            <div className="py-8 px-4 text-center text-xs text-slate-500 space-y-2">
              <div>
                No {activeCategory} checklist items match your current filter. Add a custom task above or load the standard statutory template.
              </div>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Load {activeCategory} Checklist Template</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SuiteChecklistWidgetProps {
  returnCategory: ChecklistSuiteReturnType;
  items: StatutoryChecklistTask[];
  onToggleTask: (id: string) => void;
  onQuickAddTask: (task: StatutoryChecklistTask) => void;
  onManageInUtilities?: () => void;
}

export const SuiteChecklistWidget: React.FC<SuiteChecklistWidgetProps> = ({
  returnCategory,
  items,
  onToggleTask,
  onQuickAddTask,
  onManageInUtilities,
}) => {
  const [quickTitle, setQuickTitle] = useState('');

  const suiteItems = useMemo(
    () => items.filter((i) => i.returnCategory === returnCategory),
    [items, returnCategory]
  );

  const completedCount = suiteItems.filter((i) => i.completed).length;
  const pct = suiteItems.length > 0 ? Math.round((completedCount / suiteItems.length) * 100) : 0;

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const t = quickTitle.trim();
    if (!t) return;
    onQuickAddTask({
      id: uid(),
      returnCategory,
      returnSubType: RETURN_SUBTYPE_OPTIONS[returnCategory][0],
      title: t,
      priority: 'Medium',
      completed: false,
      updatedAt: new Date().toISOString(),
    });
    setQuickTitle('');
  };

  return (
    <div
      {...getAuraCardProps(2, -2, 1.003)}
      className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
    >
      <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
            <ListChecks className="w-4 h-4 text-[#d4af37]" />
            <span>{returnCategory} Return Compliance Checklist</span>
          </h3>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {completedCount} of {suiteItems.length} completed ({pct}%)
          </div>
        </div>

        {onManageInUtilities && (
          <button
            type="button"
            onClick={onManageInUtilities}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3 h-3" />
            <span>Customize List</span>
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-[#0f2145] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Interactive Task Markers */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
        {suiteItems.map((task) => (
          <button
            key={task.id}
            type="button"
            onClick={() => onToggleTask(task.id)}
            className={`w-full text-left px-3 py-2 flex items-start gap-2.5 cursor-pointer transition-colors ${
              task.completed ? 'bg-slate-50/70 dark:bg-slate-900/50' : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="mt-0.5 shrink-0">
              {task.completed ? (
                <CheckSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Square className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={`block text-xs font-semibold ${
                  task.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {task.title}
              </span>
              <span className="block text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                {task.returnSubType || returnCategory}
                <span aria-hidden="true"> · </span>
                <span
                  className={
                    task.priority === 'High'
                      ? 'text-rose-700 dark:text-rose-400 font-semibold'
                      : task.priority === 'Medium'
                      ? 'text-amber-700 dark:text-amber-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {task.priority} Priority
                </span>
                {task.description ? ` · ${task.description}` : ''}
              </span>
            </span>
          </button>
        ))}

        {suiteItems.length === 0 && (
          <div className="py-5 px-3 text-center text-xs text-slate-500 dark:text-slate-400">
            No {returnCategory} checklist items defined yet. Add one below or configure templates in Utilities.
          </div>
        )}
      </div>

      {/* Quick Add Inline Task Marker */}
      <form onSubmit={handleQuickAdd} className="flex items-center gap-2 text-xs">
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder={`Add quick ${returnCategory} task marker...`}
          className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#091326] text-white font-bold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </form>
    </div>
  );
};
