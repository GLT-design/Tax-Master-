import React from 'react';
import { Deductor, FilingRecord, QuarterKey, UIState } from '../types';
import {
  qInfo,
  tdsDue,
  fmtD,
  FORMS,
  STATUSES,
  formOf,
  formIdx,
  timelinessBadge,
  keyDet,
  isOpen,
  isOverdue,
  QK,
  diff,
  todayISO,
} from '../utils/tds';
import {
  Plus,
  Zap,
  Search,
  Copy,
  Edit2,
  Trash2,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Printer,
  PenTool,
  TableProperties,
  Calculator,
  Layers,
  CheckSquare,
  BarChart3,
} from 'lucide-react';
import { ReturnManualWorkspace } from './ReturnManualWorkspace';
import { FilingTimeline } from './FilingTimeline';
import { BulkStatusModal } from './BulkStatusModal';
import { QuarterlyFilingDistributionChart } from './tds/QuarterlyFilingDistributionChart';
import { useUiFeedback } from './UiFeedback';

interface FilingTabProps {
  ui: UIState;
  records: FilingRecord[];
  deductors: Deductor[];
  onSelectQuarter: (q: QuarterKey) => void;
  onFilterForm: (form: string) => void;
  onFilterStatus: (status: string) => void;
  onSearchChange: (q: string) => void;
  onAddFiling: () => void;
  onQuickAddStandard: () => void;
  onBulkAddForm: (form: string) => void;
  onEditFiling: (record: FilingRecord, initialTab?: 'details' | 'calculator' | 'notes') => void;
  onDuplicateFiling: (record: FilingRecord) => void;
  onDeleteFiling: (id: string) => void;
  onPrintTab: () => void;
  onSaveRecord?: (record: FilingRecord) => void;
  onChangeClient?: (clientCode: string) => void;
  onBulkUpdateStatus?: (
    recordIds: string[],
    status: string,
    options?: { filedDate?: string; prepDate?: string; remarks?: string }
  ) => void;
  highlightedFilingId?: string | null;
  onClearHighlight?: () => void;
}

export const FilingTab: React.FC<FilingTabProps> = ({
  ui,
  records,
  deductors,
  onSelectQuarter,
  onFilterForm,
  onFilterStatus,
  onSearchChange,
  onAddFiling,
  onQuickAddStandard,
  onBulkAddForm,
  onEditFiling,
  onDuplicateFiling,
  onDeleteFiling,
  onPrintTab,
  onSaveRecord,
  onChangeClient,
  onBulkUpdateStatus,
  highlightedFilingId,
  onClearHighlight,
}) => {
  // Mode: 'timeline' = visual timeline & gap tracker; 'register' = register table; 'workspace' = manual typing spaces
  const [viewMode, setViewMode] = React.useState<'timeline' | 'register' | 'workspace'>('timeline');
  const [showStatusChart, setShowStatusChart] = React.useState(true);
  const [activeForm, setActiveForm] = React.useState<string>(() => {
    return ui.form !== 'all' ? ui.form : '140 (26Q)';
  });

  React.useEffect(() => {
    if (ui.form && ui.form !== 'all') {
      setActiveForm(ui.form);
    }
  }, [ui.form]);

  // Bulk Selection & Priority Filter State
  const [selectedRecordIds, setSelectedRecordIds] = React.useState<string[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = React.useState(false);
  const [bulkInitialStatus, setBulkInitialStatus] = React.useState<string>('Filed');
  const [priorityFilter, setPriorityFilter] = React.useState<'all' | 'high' | 'medium' | 'low'>('all');

  // Auto-open register and scroll directly to linked filing record when navigated from Due Date Alert
  React.useEffect(() => {
    if (!highlightedFilingId) return;
    setPriorityFilter('all');
    setViewMode('register');
    const t = setTimeout(() => {
      const el = document.getElementById(`filing-row-${highlightedFilingId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => clearTimeout(t);
  }, [highlightedFilingId]);

  const fy0 = parseInt(ui.fy, 10) || 2026;
  const currentQInfo = qInfo(ui.qtab, fy0);
  const statutoryDate = tdsDue(ui.qtab, fy0);
  const today = todayISO();

  const getPriorityTier = React.useCallback(
    (r: FilingRecord): 'high' | 'medium' | 'low' | 'closed' => {
      if (!isOpen(r)) return 'closed';
      if (!r.due) return 'low';
      const daysLeft = diff(r.due, today);
      if (daysLeft <= 3) return 'high';
      if (daysLeft <= 7) return 'medium';
      return 'low';
    },
    [today]
  );

  // Filings for current FY and quarter, and client filter
  const quarterRecords = records.filter(
    (r) =>
      r.fy === ui.fy &&
      r.q === ui.qtab &&
      (!ui.client || r.code === ui.client)
  );

  const highPriorityCount = quarterRecords.filter((r) => getPriorityTier(r) === 'high').length;
  const mediumPriorityCount = quarterRecords.filter((r) => getPriorityTier(r) === 'medium').length;
  const lowPriorityCount = quarterRecords.filter((r) => getPriorityTier(r) === 'low').length;

  // Filtered records for Timeline when priority filter is active
  const timelineFilteredRecords = React.useMemo(() => {
    if (priorityFilter === 'all') return records;
    return records.filter((r) => getPriorityTier(r) === priorityFilter);
  }, [records, priorityFilter, getPriorityTier]);

  // Filtered by form, status, priority, search
  const filteredRecords = quarterRecords.filter((r) => {
    if (ui.form !== 'all' && r.form !== ui.form) return false;
    if (ui.status && r.status !== ui.status) return false;
    if (priorityFilter !== 'all' && getPriorityTier(r) !== priorityFilter) return false;
    if (ui.search) {
      const q = ui.search.toLowerCase();
      const d = deductors.find((x) => x.code === r.code) || ({} as Deductor);
      const hay = [
        r.code,
        d.name,
        d.short,
        d.tan,
        r.form,
        r.ack,
        r.remarks,
        r.notes,
        r.status,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Sort by form, then deductor code, then due date
  const sortedRecords = [...filteredRecords].sort(
    (a, b) =>
      formIdx(a.form) - formIdx(b.form) ||
      a.code.localeCompare(b.code) ||
      (a.due || '').localeCompare(b.due || '')
  );

  // KPIs
  const filedCount = quarterRecords.filter((r) => r.status === 'Filed').length;
  const pendingCount = quarterRecords.filter(isOpen).length;
  const overdueCount = quarterRecords.filter(isOverdue).length;

  // Group records by form
  const groupedRecords: { [key: string]: FilingRecord[] } = {};
  sortedRecords.forEach((r) => {
    if (!groupedRecords[r.form]) groupedRecords[r.form] = [];
    groupedRecords[r.form].push(r);
  });

  const getStatusBadgeClass = (status: string) => {
    return `badge-${status.replace(/\s/g, '')}`;
  };

  const selectedFilingRecords = React.useMemo(() => {
    return records.filter((r) => selectedRecordIds.includes(r.id));
  }, [records, selectedRecordIds]);

  const handleToggleRecord = (id: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedRecordIds(sortedRecords.map((r) => r.id));
    } else {
      setSelectedRecordIds([]);
    }
  };

  const { notify } = useUiFeedback();
  const handleOpenBulkModal = (status: string = 'Filed') => {
    if (selectedRecordIds.length === 0) {
      notify('Please select at least one filing record using the checkboxes.', 'warning');
      return;
    }
    setBulkInitialStatus(status);
    setBulkModalOpen(true);
  };

  const handleConfirmBulkUpdate = (
    recordIds: string[],
    targetStatus: string,
    options: { filedDate?: string; prepDate?: string; remarks?: string }
  ) => {
    if (onBulkUpdateStatus) {
      onBulkUpdateStatus(recordIds, targetStatus, options);
    }
    setBulkModalOpen(false);
    setSelectedRecordIds([]);
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher: Visual Timeline vs Register Table vs Manual Workspace */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setViewMode('timeline')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              viewMode === 'timeline'
                ? 'bg-[#0f2145] text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>Visual Timeline &amp; Gap Tracker</span>
          </button>

          <button
            onClick={() => setViewMode('register')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              viewMode === 'register'
                ? 'bg-[#0f2145] text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <TableProperties className="w-3.5 h-3.5" />
            <span>Quarterly Filing Register (Table)</span>
          </button>

          <button
            onClick={() => setViewMode('workspace')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              viewMode === 'workspace'
                ? 'bg-[#0f2145] text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <PenTool className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>Manual Typing Spaces</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-medium">
          {viewMode === 'timeline' ? (
            <span className="text-slate-700 dark:text-slate-300 font-semibold">
              Visual Timeline: Due dates vs filing dates gap tracking
            </span>
          ) : viewMode === 'workspace' ? (
            <span className="text-slate-700 dark:text-slate-300 font-semibold">
              Manual Typing Spaces: Enter challans, deductees &amp; return fields directly
            </span>
          ) : (
            <span>All client returns across forms &amp; quarters · Click &ldquo;Type&rdquo; to open</span>
          )}
          {viewMode !== 'workspace' && (
            <button
              type="button"
              onClick={() => setShowStatusChart((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#881337] font-semibold cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" />
              <span>{showStatusChart ? 'Hide Chart' : 'Show Chart'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Recharts Quarterly Filing Status Distribution (Filed vs Pending per Quarter) */}
      {viewMode !== 'workspace' && showStatusChart && (
        <QuarterlyFilingDistributionChart
          records={records}
          fy={ui.fy}
          activeQuarter={ui.qtab}
          clientCode={ui.client}
          clientName={deductors.find((d) => d.code === ui.client)?.name}
          onSelectQuarter={onSelectQuarter}
        />
      )}

      {/* Priority / Urgency Filter Strip (Active across Timeline & Register) */}
      {viewMode !== 'workspace' && (
        <div className="no-print bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider text-[11px]">
              Priority Filter ({ui.qtab}):
            </span>

            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setPriorityFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  priorityFilter === 'all'
                    ? 'bg-[#0f2145] text-white font-bold shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                All ({quarterRecords.length})
              </button>

              <button
                type="button"
                onClick={() => setPriorityFilter('high')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  priorityFilter === 'high'
                    ? 'bg-rose-700 text-white font-bold shadow-xs'
                    : 'text-rose-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Due within 3 days (or already overdue)"
              >
                High · Due ≤ 3d ({highPriorityCount})
              </button>

              <button
                type="button"
                onClick={() => setPriorityFilter('medium')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  priorityFilter === 'medium'
                    ? 'bg-amber-600 text-white font-bold shadow-xs'
                    : 'text-amber-900 hover:bg-amber-100'
                }`}
                title="Due within 4 to 7 days"
              >
                Medium · Due ≤ 7d ({mediumPriorityCount})
              </button>

              <button
                type="button"
                onClick={() => setPriorityFilter('low')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  priorityFilter === 'low'
                    ? 'bg-slate-700 text-white font-bold shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200'
                }`}
                title="Open filings due in more than 7 days"
              >
                Low · Due &gt; 7d ({lowPriorityCount})
              </button>
            </div>
          </div>

          {priorityFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setPriorityFilter('all')}
              className="text-[11px] font-bold text-[#0f2145] hover:underline cursor-pointer"
            >
              Reset Priority Filter
            </button>
          )}
        </div>
      )}

      {/* Direct Filing Link Highlight Banner */}
      {highlightedFilingId && (() => {
        const target = records.find((r) => r.id === highlightedFilingId);
        if (!target) return null;
        return (
          <div className="no-print bg-amber-50 border border-[#d4af37] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
            <div className="flex items-center gap-2 text-slate-900">
              <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">Focused Filing Record:</span>
              <span className="font-mono font-bold">{target.code}</span>
              <span>· {target.form} ({target.q} / FY {target.fy})</span>
              <span className="text-slate-600">· Due {fmtD(target.due)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onEditFiling(target, 'details')}
                className="px-2.5 py-1 rounded bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
              >
                Open Filing Modal
              </button>
              {onClearHighlight && (
                <button
                  onClick={onClearHighlight}
                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Persistent / Floating Bulk Action Bar */}
      {selectedRecordIds.length > 0 && (
        <div className="no-print bg-[#0f2145] text-white p-3 px-4 rounded-xl shadow-lg border border-rose-900 flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-150 sticky top-2 z-30">
          <div className="flex items-center gap-2.5">
            <span className="bg-[#d4af37] text-slate-950 font-black px-2.5 py-0.5 rounded-full text-xs">
              {selectedRecordIds.length} Selected
            </span>
            <span className="text-xs font-semibold">
              Bulk Status Update on checked returns
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleOpenBulkModal('Filed')}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark as 'Filed'</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenBulkModal('Prepared')}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition cursor-pointer"
            >
              Mark as 'Prepared'
            </button>

            <button
              type="button"
              onClick={() => handleOpenBulkModal('In Preparation')}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer"
            >
              'In Preparation'
            </button>

            <button
              type="button"
              onClick={() => handleOpenBulkModal('Pending')}
              className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white font-bold text-xs border border-white/30 transition cursor-pointer flex items-center gap-1"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Other Status...</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedRecordIds([])}
              className="px-2.5 py-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 text-xs font-medium cursor-pointer"
            >
              Clear Selection
            </button>
          </div>
        </div>
      )}

      {/* Render View Mode */}
      {viewMode === 'timeline' ? (
        <FilingTimeline
          records={timelineFilteredRecords}
          deductors={deductors}
          selectedQuarter={ui.qtab}
          selectedFy={ui.fy}
          onEditFiling={onEditFiling}
          onOpenManualWorkspace={(clientCode, form) => {
            if (onChangeClient) onChangeClient(clientCode);
            setActiveForm(form);
            setViewMode('workspace');
          }}
          onPrintTimeline={() => onPrintTab()}
          selectedRecordIds={selectedRecordIds}
          onToggleSelectRecord={handleToggleRecord}
        />
      ) : viewMode === 'workspace' ? (
        <ReturnManualWorkspace
          selectedClientCode={ui.client || (deductors[0] ? deductors[0].code : '')}
          selectedQuarter={ui.qtab}
          selectedForm={activeForm}
          selectedFy={ui.fy}
          yearMode={ui.yearMode}
          deductors={deductors}
          records={records}
          onSaveRecord={(updated) => {
            if (onSaveRecord) onSaveRecord(updated);
          }}
          onChangeClient={(code) => {
            if (onChangeClient) onChangeClient(code);
          }}
          onChangeQuarter={(q) => {
            onSelectQuarter(q);
          }}
          onChangeForm={(f) => {
            setActiveForm(f);
            onFilterForm(f);
          }}
          onCloseWorkspace={() => setViewMode('register')}
          onPrintReturn={() => onPrintTab()}
        />
      ) : (
        <>
          {/* Quarter Tabs */}
          <div className="no-print flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-700 pb-px">
            {QK.map((q) => {
              const info = qInfo(q, fy0);
              const count = records.filter(
                (r) =>
                  r.fy === ui.fy &&
                  r.q === q &&
                  (!ui.client || r.code === ui.client)
              ).length;
              const isActive = ui.qtab === q;

              return (
                <button
                  key={q}
                  onClick={() => onSelectQuarter(q)}
                  className={`py-2 px-4 rounded-t-lg text-xs font-bold transition flex flex-col items-start min-w-[120px] border-t border-l border-r cursor-pointer ${
                    isActive
                      ? 'bg-white border-rose-300 text-[#0f2145] shadow-xs border-b-2 border-b-white -mb-px'
                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 border-transparent text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 w-full justify-between">
                    <span>{q}</span>
                    <span className="text-[10px] opacity-75 font-normal">
                      ({count})
                    </span>
                  </div>
                  <span className="text-[10px] font-normal text-slate-500">
                    {info.short} {info.yEnd}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Quarter Summary Strip & KPIs */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#0f2145] dark:text-[#f5d061] m-0">
            {currentQInfo.name} · FY {ui.fy}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Tax Period: <strong>{currentQInfo.span}</strong> · Tax Year:{' '}
            <strong>{ui.ty}</strong> · Statutory Due Date:{' '}
            <strong className="text-rose-900 font-mono">
              {fmtD(statutoryDate)}
            </strong>
          </p>
        </div>

        {/* Small KPI badges */}
        <div className="flex items-center gap-2 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-center">
            <span className="text-[10px] text-slate-500 block uppercase font-bold">Total</span>
            <span className="font-bold text-slate-800 text-sm">{quarterRecords.length}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-center">
            <span className="text-[10px] text-emerald-700 block uppercase font-bold">Filed</span>
            <span className="font-bold text-emerald-800 text-sm">{filedCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-center">
            <span className="text-[10px] text-amber-700 block uppercase font-bold">Pending</span>
            <span className="font-bold text-amber-800 text-sm">{pendingCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-rose-50 border border-slate-200 dark:border-slate-700 text-center">
            <span className="text-[10px] text-rose-700 block uppercase font-bold">Overdue</span>
            <span className="font-bold text-rose-800 text-sm">{overdueCount}</span>
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onAddFiling}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold transition shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Filing
          </button>

          <button
            onClick={onQuickAddStandard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-amber-50/80 hover:bg-amber-100 text-amber-900 font-semibold transition cursor-pointer"
            title="Adds Form 138, 140, 144, 143 for selected client"
          >
            <Zap className="w-3.5 h-3.5 text-amber-600" />
            Add 4 Standard Returns (Selected Deductor)
          </button>

          <select
            onChange={(e) => {
              if (e.target.value) {
                onBulkAddForm(e.target.value);
                e.target.value = '';
              }
            }}
            defaultValue=""
            className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-700 font-medium focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
          >
            <option value="" disabled>
              Add one form for ALL deductors…
            </option>
            {FORMS.map((f) => (
              <option key={f.f} value={f.f}>
                Form {f.f}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search box */}
          <div className="relative inline-flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
            <input
              type="search"
              value={ui.search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search code, name, ack…"
              className="bg-slate-50 border border-slate-300 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none w-48 sm:w-56"
            />
          </div>

          {/* Status filter */}
          <select
            value={ui.status}
            onChange={(e) => onFilterStatus(e.target.value)}
            className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-700 font-medium focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
          >
            <option value="">All statuses</option>
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <button
            onClick={onPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer"
            title="Print quarterly filing register"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Register</span>
          </button>
        </div>
      </div>

      {/* Form Chips */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          onClick={() => onFilterForm('all')}
          className={`px-3 py-1 rounded-full font-medium transition cursor-pointer ${
            ui.form === 'all'
              ? 'bg-[#0f2145] text-white font-bold shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          All Forms <span className="opacity-75">({quarterRecords.length})</span>
        </button>

        {FORMS.map((f) => {
          const c = quarterRecords.filter((r) => r.form === f.f).length;
          const isSelected = ui.form === f.f;
          return (
            <button
              key={f.f}
              onClick={() => onFilterForm(f.f)}
              className={`px-3 py-1 rounded-full font-medium transition cursor-pointer ${
                isSelected
                  ? 'bg-[#0f2145] text-white font-bold shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Form {f.f} <span className="opacity-75">({c})</span>
            </button>
          );
        })}
      </div>

      {/* Main Filings Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10 shadow-xs">
              <tr>
                <th className="py-2.5 px-2 text-center border border-rose-900/40 w-8">
                  <input
                    type="checkbox"
                    checked={sortedRecords.length > 0 && selectedRecordIds.length === sortedRecords.length}
                    onChange={(e) => handleToggleSelectAll(e.target.checked)}
                    className="rounded text-[#d4af37] focus:ring-0 cursor-pointer w-3.5 h-3.5"
                    title="Select All records in current view"
                  />
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 min-w-[180px]">
                  Code · Deductor · TAN
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 min-w-[110px]">
                  Form
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 text-center whitespace-nowrap">
                  Due Date
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 text-center whitespace-nowrap">
                  Status
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 text-center whitespace-nowrap">
                  Prepared On
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 text-center whitespace-nowrap">
                  Filed On
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 whitespace-nowrap">
                  Ack / Receipt No
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 text-center whitespace-nowrap">
                  Timeliness
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 min-w-[160px]">
                  Key Details
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 min-w-[140px]">
                  Remarks
                </th>
                <th className="py-2.5 px-3 border border-rose-900/40 text-center whitespace-nowrap w-20">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {Object.keys(groupedRecords).map((formKey) => {
                const fmDef = formOf(formKey);
                const recs = groupedRecords[formKey];

                return (
                  <React.Fragment key={formKey}>
                    {/* Category Header Row */}
                    <tr className="bg-slate-100 dark:bg-slate-800 border-y border-slate-200 dark:border-slate-700">
                      <td
                        colSpan={12}
                        className="py-1.5 px-3 font-bold text-[#0f2145] dark:text-[#f5d061] text-xs uppercase tracking-wide"
                      >
                        Form {fmDef.f} – {fmDef.d}{' '}
                        <span className="font-normal text-slate-500 normal-case">
                          ({recs.length} return{recs.length === 1 ? '' : 's'})
                        </span>
                      </td>
                    </tr>

                    {/* Records in this form */}
                    {recs.map((r) => {
                      const d =
                        deductors.find((x) => x.code === r.code) ||
                        ({} as Deductor);
                      const tBadge = timelinessBadge(r);
                      const isChecked = selectedRecordIds.includes(r.id);
                      const isHighlighted = highlightedFilingId === r.id;

                      return (
                        <tr
                          key={r.id}
                          id={`filing-row-${r.id}`}
                          className={`border-b border-slate-200 transition ${
                            isHighlighted
                              ? 'bg-amber-100/80 ring-2 ring-inset ring-[#d4af37]'
                              : isChecked
                              ? 'bg-amber-100/40 hover:bg-amber-100/60'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <td className="py-2 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleRecord(r.id)}
                              className="rounded text-[#0f2145] dark:text-[#f5d061] focus:ring-0 cursor-pointer w-3.5 h-3.5"
                            />
                          </td>

                          <td className="py-2 px-3">
                            <div className="font-bold text-slate-900">
                              {r.code}{' '}
                              {d.short && (
                                <span className="font-normal text-slate-600">
                                  · {d.short}
                                </span>
                              )}
                            </div>
                            <div className="text-slate-800 font-medium">
                              {d.name || '—'}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {d.tan || '—'}
                            </div>
                          </td>

                          <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                            {r.form}
                          </td>

                          <td className="py-2 px-3 text-center whitespace-nowrap font-mono text-slate-700">
                            <div>{fmtD(r.due)}</div>
                            {isOpen(r) && r.due && (() => {
                              const tier = getPriorityTier(r);
                              const dLeft = diff(r.due, today);
                              if (tier === 'high') {
                                return (
                                  <div className="text-[10px] font-sans font-bold text-rose-700">
                                    High Priority {dLeft < 0 ? `(${Math.abs(dLeft)}d late)` : dLeft === 0 ? '(Today)' : `(${dLeft}d left)`}
                                  </div>
                                );
                              }
                              if (tier === 'medium') {
                                return (
                                  <div className="text-[10px] font-sans font-bold text-amber-700">
                                    Medium ({dLeft}d left)
                                  </div>
                                );
                              }
                              return null;
                            })()}
                          </td>

                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getStatusBadgeClass(
                                r.status
                              )}`}
                            >
                              {r.status}
                            </span>
                          </td>

                          <td className="py-2 px-3 text-center whitespace-nowrap font-mono text-slate-600">
                            {fmtD(r.prep) || '—'}
                          </td>

                          <td className="py-2 px-3 text-center whitespace-nowrap font-mono text-slate-700 font-medium">
                            {fmtD(r.filed) || '—'}
                          </td>

                          <td className="py-2 px-3 whitespace-nowrap font-mono font-medium text-slate-900">
                            {r.ack || '—'}
                          </td>

                          <td className="py-2 px-3 text-center whitespace-nowrap text-[11.5px]">
                            {tBadge.type === 'ontime' && (
                              <span className="text-emerald-700 font-bold">
                                {tBadge.text}
                              </span>
                            )}
                            {tBadge.type === 'late' && (
                              <span className="text-rose-700 font-bold bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-rose-300">
                                {tBadge.text}
                              </span>
                            )}
                            {tBadge.type === 'overdue' && (
                              <span className="text-rose-700 font-bold flex items-center justify-center gap-1 bg-rose-50 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                                {tBadge.text}
                              </span>
                            )}
                            {tBadge.type === 'due' && (
                              <span className="text-slate-600 font-medium">
                                {tBadge.text}
                              </span>
                            )}
                            {tBadge.type === 'na' && (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-2 px-3 text-[11px] text-slate-600 leading-relaxed">
                            {(r.x?.secCode || r.x?.challanNo) && (
                              <div className="flex flex-wrap gap-1 mb-1 font-mono text-[10px]">
                                {r.x?.secCode && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0f2145] border border-slate-200 font-bold">
                                    Sec: {r.x.secCode}
                                  </span>
                                )}
                                {r.x?.challanNo && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-bold">
                                    Challan No: {r.x.challanNo}
                                  </span>
                                )}
                              </div>
                            )}
                            <div>{keyDet(r) || '—'}</div>
                          </td>

                          <td className="py-2 px-3 text-[11px] text-slate-600 whitespace-pre-line leading-relaxed">
                            {r.remarks || '—'}
                          </td>

                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => {
                                  if (onChangeClient) onChangeClient(r.code);
                                  setActiveForm(r.form);
                                  setViewMode('workspace');
                                }}
                                className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-[#0f2145] dark:text-[#f5d061] border border-amber-300 transition cursor-pointer flex items-center gap-1 text-[11px] font-bold"
                                title="Open Return in Manual Typing Spaces"
                              >
                                <PenTool className="w-3 h-3 text-[#d4af37]" />
                                <span>Type</span>
                              </button>
                              <button
                                onClick={() => onEditFiling(r, 'calculator')}
                                className="p-1 rounded text-slate-600 hover:text-[#0f2145] hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                title="Open Section 234E & Interest Calculator"
                              >
                                <Calculator className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                              </button>
                              <button
                                onClick={() => onEditFiling(r, 'details')}
                                className="p-1 rounded text-slate-600 hover:text-[#0f2145] hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                title="Edit filing metadata"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => onDuplicateFiling(r)}
                                className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                                title="Duplicate to another quarter or form"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => onDeleteFiling(r.id)}
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                title="Delete record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}

              {sortedRecords.length === 0 && (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-500">
                    {deductors.length === 0 ? (
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-slate-700">
                          No deductors added yet.
                        </p>
                        <p className="text-xs text-slate-500">
                          Please add your client / deductor entities first under "Deductor Information".
                        </p>
                      </div>
                    ) : quarterRecords.length === 0 ? (
                      <div className="space-y-3">
                        <p className="text-sm font-medium text-slate-700">
                          No filings recorded for {currentQInfo.name} in FY {ui.fy}.
                        </p>
                        <p className="text-xs text-slate-500">
                          Click "+ Add Filing" to record individual returns, or use "Add 4 Standard Returns" for the selected deductor.
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-2">
                          <button
                            onClick={onAddFiling}
                            className="px-4 py-2 bg-[#0f2145] text-white rounded-md font-bold text-xs hover:bg-[#162d59] cursor-pointer"
                          >
                            + Add Filing
                          </button>
                          <button
                            onClick={() => setViewMode('workspace')}
                            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-md font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            <span>Open Manual Typing Spaces</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No filings match your current form or status filter.
                      </p>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Bulk Status Update Confirmation Modal */}
      <BulkStatusModal
        isOpen={bulkModalOpen}
        selectedRecords={selectedFilingRecords}
        deductors={deductors}
        initialStatus={bulkInitialStatus}
        onClose={() => setBulkModalOpen(false)}
        onConfirm={handleConfirmBulkUpdate}
      />
    </div>
  );
};
