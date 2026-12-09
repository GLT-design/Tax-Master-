import React, { useMemo, useState } from 'react';
import { Deductor, DueDateCalendarItem, FilingRecord, QuarterKey } from '../types';
import { fmtD, okTan, okPan } from '../utils/tds';
import {
  buildDeductorQuarterlyTimeline,
  DeductorQuarterTimelineCell,
  DeductorQuarterTimelineStatus,
} from '../utils/tdsAnalytics';
import {
  UserPlus,
  Search,
  KeyRound,
  Edit2,
  Trash2,
  Check,
  AlertTriangle,
  Upload,
  Printer,
  Clock,
  ChevronRight,
} from 'lucide-react';

interface DeductorsTabProps {
  deductors: Deductor[];
  records?: FilingRecord[];
  fy?: string;
  dueDateCalendar?: DueDateCalendarItem[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  showPasswords: boolean;
  onTogglePasswords: (show: boolean) => void;
  onAddDeductor: () => void;
  onEditDeductor: (deductor: Deductor) => void;
  onDeleteDeductor: (code: string) => void;
  onEditFiling?: (record: FilingRecord) => void;
  onNavigateToClientFilings?: (clientCode: string) => void;
  onImportClick: () => void;
  onPrintTab: () => void;
}

const TIMELINE_STYLE_MAP: Record<
  DeductorQuarterTimelineStatus,
  { node: string; label: string; dot: string }
> = {
  Filed: {
    node: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-900 dark:text-emerald-200',
    label: 'Filed',
    dot: 'bg-emerald-600',
  },
  Prepared: {
    node: 'bg-sky-50 dark:bg-sky-950/40 border-sky-400 text-sky-900 dark:text-sky-200',
    label: 'Prepared',
    dot: 'bg-sky-600',
  },
  'In Preparation': {
    node: 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-900 dark:text-amber-200',
    label: 'In Prep',
    dot: 'bg-amber-600',
  },
  'Not Started': {
    node: 'bg-slate-100 dark:bg-slate-800 border-slate-400 text-slate-800 dark:text-slate-200',
    label: 'Not Started',
    dot: 'bg-slate-500',
  },
  Overdue: {
    node: 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 text-rose-900 dark:text-rose-200',
    label: 'Overdue',
    dot: 'bg-rose-600',
  },
  'No Filings': {
    node: 'bg-white dark:bg-slate-900 border-dashed border-slate-300 dark:border-slate-700 text-slate-400',
    label: 'No Schedule',
    dot: 'bg-slate-300',
  },
};

export const DeductorsTab: React.FC<DeductorsTabProps> = ({
  deductors,
  records = [],
  fy = '2026-27',
  dueDateCalendar,
  searchQuery,
  onSearchChange,
  showPasswords,
  onTogglePasswords,
  onAddDeductor,
  onEditDeductor,
  onDeleteDeductor,
  onEditFiling,
  onNavigateToClientFilings,
  onImportClick,
  onPrintTab,
}) => {
  const [timelineExpanded, setTimelineExpanded] = useState(true);
  const [selectedCell, setSelectedCell] = useState<{
    code: string;
    quarter: QuarterKey;
    cell: DeductorQuarterTimelineCell;
  } | null>(null);

  const filtered = deductors.filter((d) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return [
      d.code,
      d.short,
      d.name,
      d.tan,
      d.pan,
      d.accName,
      d.rpName,
      d.rpDesig,
      d.email,
      d.gstin || '',
      d.cin || '',
      d.entityType || '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const timelineRows = useMemo(
    () =>
      buildDeductorQuarterlyTimeline({
        deductors: filtered,
        records,
        fy,
        dueDateCalendar,
      }),
    [filtered, records, fy, dueDateCalendar]
  );

  const renderPassword = (pw: string) => {
    if (!pw) return '—';
    return showPasswords ? (
      <span className="font-mono text-slate-900 select-all">{pw}</span>
    ) : (
      <span className="tracking-widest text-slate-400">••••••••</span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onAddDeductor}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold transition shadow-xs cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Add Deductor
          </button>

          <button
            onClick={onImportClick}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-sky-600" />
            Import Excel
          </button>

          <div className="relative inline-flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search code, name, TAN, PAN, GSTIN…"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-[#d4af37] focus:outline-none w-56 sm:w-64"
            />
          </div>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700 dark:text-slate-200 select-none">
            <input
              type="checkbox"
              checked={showPasswords}
              onChange={(e) => onTogglePasswords(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-[#0f2145] dark:text-[#f5d061] border-slate-300 focus:ring-[#0f2145]"
            />
            <KeyRound className="w-3.5 h-3.5 text-slate-500" />
            <span>Show passwords</span>
          </label>

          <button
            onClick={onPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer"
            title="Print complete deductor directory"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Directory</span>
          </button>

          <span className="text-slate-500 font-medium">
            {filtered.length} deductor{filtered.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Interactive Quarterly Filing Timeline */}
      {filtered.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                  Interactive Quarterly Filing Timeline · FY {fy}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Color-coded quarterly progression per deductor. Click any quarter node to inspect forms or jump straight into the filing.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
              {(['Filed', 'Prepared', 'Not Started', 'Overdue'] as const).map((st) => (
                <span key={st} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className={`w-2.5 h-2.5 rounded-full ${TIMELINE_STYLE_MAP[st].dot}`} />
                  {st}
                </span>
              ))}
              <button
                type="button"
                onClick={() => setTimelineExpanded((v) => !v)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {timelineExpanded ? 'Hide Timeline' : 'Show Timeline'}
              </button>
            </div>
          </div>

          {timelineExpanded && (
            <div className="space-y-2.5 pr-1">
              {timelineRows.map((row) => {
                const isInspected = selectedCell?.code === row.deductor.code;
                return (
                  <div
                    key={row.deductor.code}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 p-3 space-y-2.5"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-[200px] lg:w-64 shrink-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {row.deductor.code} · {row.deductor.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          TAN: {row.deductor.tan || '—'} · {row.filedTotal}/{row.scheduledTotal} Filed ({row.completionPct}%)
                        </div>
                      </div>

                      {/* 4-Quarter Connected Timeline Track */}
                      <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                        {row.quarters.map((cell) => {
                          const style = TIMELINE_STYLE_MAP[cell.status];
                          const activeNode =
                            isInspected && selectedCell?.quarter === cell.quarter;
                          return (
                            <button
                              key={cell.quarter}
                              type="button"
                              onClick={() =>
                                setSelectedCell(
                                  activeNode
                                    ? null
                                    : { code: row.deductor.code, quarter: cell.quarter, cell }
                                )
                              }
                              className={`text-left p-2 rounded-lg border transition cursor-pointer ${style.node} ${
                                activeNode ? 'ring-2 ring-[#0f2145] dark:ring-[#f5d061]' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                                  {cell.quarter}
                                </span>
                                <span className="font-mono text-[10px]">
                                  {cell.totalCount > 0 ? `${cell.filedCount}/${cell.totalCount}` : '0'}
                                </span>
                              </div>
                              <div className="text-[10.5px] font-semibold mt-0.5 truncate">
                                {style.label}
                                {cell.isDueSoon && cell.status !== 'Filed' ? ' · Due Soon' : ''}
                              </div>
                              <div className="text-[10px] font-mono opacity-75">
                                Due {fmtD(cell.dueDate)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Interactive Inspection Panel for Selected Quarter */}
                    {isInspected && selectedCell && (
                      <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                            {row.deductor.code} · {selectedCell.quarter} Forms ({selectedCell.cell.records.length})
                          </div>
                          {selectedCell.cell.records.length === 0 ? (
                            <div className="text-[11px] text-slate-500">
                              No TDS/TCS returns scheduled for {selectedCell.quarter} FY {fy}.
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {selectedCell.cell.records.map((rec) => (
                                <button
                                  key={rec.id}
                                  type="button"
                                  onClick={() => onEditFiling?.(rec)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#0f2145] text-[11px] font-semibold cursor-pointer"
                                >
                                  <span>{rec.form}</span>
                                  <span className="text-slate-400">·</span>
                                  <span
                                    className={
                                      rec.status === 'Filed'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : rec.status === 'Prepared'
                                        ? 'text-sky-700 dark:text-sky-400'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }
                                  >
                                    {rec.status}
                                  </span>
                                  {onEditFiling && <ChevronRight className="w-3 h-3 text-slate-400" />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {onNavigateToClientFilings && (
                          <button
                            type="button"
                            onClick={() => onNavigateToClientFilings(row.deductor.code)}
                            className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-[11px] font-bold hover:bg-[#162d59] shrink-0 cursor-pointer"
                          >
                            Open Client Filings
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold sticky top-0 z-10 select-none shadow-xs">
              <tr>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 whitespace-nowrap">
                  Code
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 whitespace-nowrap">
                  Short Name
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 min-w-[200px]">
                  Deductor Name &amp; Address
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 whitespace-nowrap text-center">
                  TAN
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 whitespace-nowrap text-center">
                  PAN
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 min-w-[140px]">
                  Accountant
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 min-w-[160px]">
                  Responsible Person
                </th>
                <th colSpan={2} className="py-1 px-3 border border-slate-300 text-center bg-amber-50 text-amber-900">
                  Income Tax e-Filing Login
                </th>
                <th colSpan={2} className="py-1 px-3 border border-slate-300 text-center bg-sky-50 text-[#1e3a8a]">
                  TRACES Login
                </th>
                <th rowSpan={2} className="py-2.5 px-3 border border-slate-300 text-center w-20 bg-slate-100 text-slate-800">
                  Actions
                </th>
              </tr>
              <tr className="text-[10px] uppercase font-bold tracking-wider">
                <th className="py-1.5 px-2.5 border border-slate-300 bg-amber-50 text-amber-900">User ID</th>
                <th className="py-1.5 px-2.5 border border-slate-300 bg-amber-50 text-amber-900">Password</th>
                <th className="py-1.5 px-2.5 border border-slate-300 bg-sky-50 text-[#1e3a8a]">User ID</th>
                <th className="py-1.5 px-2.5 border border-slate-300 bg-sky-50 text-[#1e3a8a]">Password</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {filtered.map((d) => {
                const tanValid = okTan(d.tan);
                const panValid = okPan(d.pan);

                return (
                  <tr
                    key={d.code}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition group"
                  >
                    <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                      {d.code}
                    </td>

                    <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                      {d.short || '—'}
                    </td>

                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">
                        {d.name || '—'}
                      </div>
                      {(d.entityType || d.gstin || d.cin || d.msmeTag) && (
                        <div className="text-[10.5px] text-slate-600 font-mono mt-0.5">
                          {[d.entityType, d.gstin ? `GSTIN: ${d.gstin}` : '', d.cin ? `CIN: ${d.cin}` : '', d.msmeTag ? `UDYAM: ${d.msmeTag}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {d.address && (
                        <div className="text-[11px] text-slate-500 whitespace-pre-line line-clamp-1 mt-0.5">
                          {d.address}
                        </div>
                      )}
                      {d.email && (
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          {d.email}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3 text-center whitespace-nowrap font-mono">
                      <div className="inline-flex items-center gap-1">
                        <span className="font-semibold text-slate-800">
                          {d.tan || '—'}
                        </span>
                        {d.tan ? (
                          tanValid ? (
                            <span title="Valid TAN format" className="inline-flex">
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            </span>
                          ) : (
                            <span title="TAN format incorrect (expected 4 alpha, 5 numeric, 1 alpha)" className="inline-flex">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                            </span>
                          )
                        ) : null}
                      </div>
                    </td>

                    <td className="py-2 px-3 text-center whitespace-nowrap font-mono text-slate-700">
                      <div className="inline-flex items-center gap-1">
                        <span>{d.pan || '—'}</span>
                        {d.pan && !panValid && (
                          <span title="PAN format incorrect (expected 5 alpha, 4 numeric, 1 alpha)" className="inline-flex">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900">
                        {d.accName || '—'}
                      </div>
                      {d.accPhone && (
                        <div className="text-[11px] text-slate-500">
                          {d.accPhone}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900">
                        {d.rpName || '—'}
                      </div>
                      {d.rpDesig && (
                        <div className="text-[11px] text-slate-600 font-semibold">
                          {d.rpDesig}
                        </div>
                      )}
                      {d.rpPhone && (
                        <div className="text-[10.5px] text-slate-500">
                          {d.rpPhone}
                        </div>
                      )}
                    </td>

                    {/* e-Filing Login */}
                    <td className="py-2 px-2.5 text-slate-800 whitespace-nowrap font-mono bg-slate-50/80 dark:bg-slate-900/50">
                      {d.eUser || '—'}
                    </td>
                    <td className="py-2 px-2.5 text-slate-800 whitespace-nowrap bg-slate-50/80 dark:bg-slate-900/50">
                      {renderPassword(d.ePwd)}
                    </td>

                    {/* TRACES Login */}
                    <td className="py-2 px-2.5 text-slate-800 whitespace-nowrap font-mono bg-amber-50/20">
                      {d.tUser || '—'}
                    </td>
                    <td className="py-2 px-2.5 text-slate-800 whitespace-nowrap bg-amber-50/20">
                      {renderPassword(d.tPwd)}
                    </td>

                    {/* Actions */}
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => onEditDeductor(d)}
                          className="p-1 rounded text-slate-600 hover:text-[#0f2145] hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                          title="Edit deductor"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteDeductor(d.code)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                          title="Delete deductor"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-500">
                    {deductors.length === 0 ? (
                      <div className="space-y-3">
                        <p className="text-sm font-medium text-slate-700">
                          No deductors added yet.
                        </p>
                        <p className="text-xs text-slate-500 max-w-sm mx-auto">
                          Add your client / deductor entity details or import from an Excel register to begin.
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-2">
                          <button
                            onClick={onAddDeductor}
                            className="px-4 py-2 bg-[#0f2145] text-white rounded-md font-bold text-xs hover:bg-[#162d59] cursor-pointer"
                          >
                            + Add First Deductor
                          </button>
                          <button
                            onClick={onImportClick}
                            className="px-4 py-2 border border-slate-300 rounded-md font-semibold text-xs hover:bg-slate-50 text-slate-700 cursor-pointer"
                          >
                            Import from Excel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No deductors match your search criteria "{searchQuery}".
                      </p>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
