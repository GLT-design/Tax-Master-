import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileJson,
  Loader2,
  Search,
} from 'lucide-react';

export interface EnterpriseColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  defaultVisible?: boolean;
  align?: 'left' | 'right' | 'center';
  widthClass?: string;
  sortValue?: (row: T) => string | number;
  exportValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

interface EnterpriseDataTableProps<T> {
  rows: T[];
  columns: EnterpriseColumn<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  searchText?: (row: T) => string;
  exportFileName?: string;
  emptyMessage?: string;
  loading?: boolean;
  errorMessage?: string;
  defaultPageSize?: 10 | 25 | 50 | 100;
  toolbarExtras?: React.ReactNode;
  renderExpandedRow?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
}

export function EnterpriseDataTable<T>({
  rows,
  columns,
  rowKey,
  searchPlaceholder = 'Search records...',
  searchText,
  exportFileName = 'taxmaster_export',
  emptyMessage = 'No records match the current filter criteria.',
  loading = false,
  errorMessage,
  defaultPageSize = 10,
  toolbarExtras,
  renderExpandedRow,
  onRowClick,
}: EnterpriseDataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    columns.forEach((c) => {
      init[c.key] = c.defaultVisible !== false;
    });
    return init;
  });

  const activeColumns = useMemo(
    () => columns.filter((c) => visibleCols[c.key] !== false),
    [columns, visibleCols]
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      if (searchText) {
        return searchText(row).toLowerCase().includes(q);
      }
      return JSON.stringify(row).toLowerCase().includes(q);
    });
  }, [rows, query, searchText]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return filteredRows;
    const copy = [...filteredRows];
    copy.sort((a, b) => {
      const av = col.sortValue ? col.sortValue(a) : col.exportValue ? col.exportValue(a) : '';
      const bv = col.sortValue ? col.sortValue(b) : col.exportValue ? col.exportValue(b) : '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const cmp = String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredRows, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const toggleSort = (col: EnterpriseColumn<T>) => {
    if (!col.sortable) return;
    if (sortKey === col.key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleExportCsv = () => {
    const headers = activeColumns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const lines = sortedRows.map((row) =>
      activeColumns
        .map((c) => {
          const val = c.exportValue ? c.exportValue(row) : c.sortValue ? c.sortValue(row) : '';
          return `"${String(val ?? '').replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    const blob = new Blob([[headers, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFileName}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(sortedRows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFileName}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="rounded-xl border border-[#DCE3EC] bg-white shadow-xs overflow-hidden text-xs">
      {/* Toolbar */}
      <div className="p-3 bg-slate-50/80 border-b border-[#DCE3EC] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-[#0f2145]/25"
            />
          </div>
          {toolbarExtras}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 relative">
          <div className="relative">
            <button
              type="button"
              onClick={() => setColMenuOpen((o) => !o)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5 text-[#0f2145]" />
              <span>Columns</span>
            </button>
            {colMenuOpen && (
              <div className="absolute right-0 mt-1 w-52 rounded-lg border border-slate-200 bg-white shadow-lg p-2 z-30 space-y-1">
                {columns.map((col) => (
                  <label
                    key={col.key}
                    className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 cursor-pointer text-[11px] font-medium text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={visibleCols[col.key] !== false}
                      onChange={(e) =>
                        setVisibleCols((prev) => ({
                          ...prev,
                          [col.key]: e.target.checked,
                        }))
                      }
                    />
                    <span className="truncate">{col.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0f2145] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="px-2.5 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#173061] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* States */}
      {errorMessage ? (
        <div className="p-6 text-center text-rose-700 bg-rose-50/70 font-semibold">{errorMessage}</div>
      ) : loading ? (
        <div className="p-10 flex items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#0f2145]" />
          <span>Loading structured records...</span>
        </div>
      ) : pagedRows.length === 0 ? (
        <div className="p-10 text-center text-slate-500">{emptyMessage}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-[#0f2145] text-white border-b border-[#d4af37]/40">
              <tr>
                {renderExpandedRow && <th className="w-8 px-2 py-2.5" aria-label="Expand row" />}
                {activeColumns.map((col) => (
                  <th
                    key={col.key}
                    onClick={() => toggleSort(col)}
                    className={`px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    } ${col.sortable ? 'cursor-pointer select-none hover:bg-white/10' : ''} ${col.widthClass || ''}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{col.label}</span>
                      {col.sortable &&
                        (sortKey === col.key ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-[#d4af37]" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-[#d4af37]" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        ))}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedRows.map((row) => {
                const key = rowKey(row);
                const expanded = Boolean(expandedKeys[key]);
                return (
                  <React.Fragment key={key}>
                    <tr
                      onClick={() => onRowClick?.(row)}
                      className={`hover:bg-slate-50/90 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
                    >
                      {renderExpandedRow && (
                        <td className="px-2 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedKeys((p) => ({ ...p, [key]: !p[key] }));
                            }}
                            className="p-1 rounded hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                            title={expanded ? 'Collapse details' : 'Expand details'}
                          >
                            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      )}
                      {activeColumns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-3 py-2.5 align-middle ${
                            col.align === 'right'
                              ? 'text-right'
                              : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                          }`}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                    {renderExpandedRow && expanded && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={activeColumns.length + 1} className="px-4 py-3 border-t border-slate-200/70">
                          {renderExpandedRow(row)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      <div className="px-3.5 py-2.5 bg-slate-50/80 border-t border-[#DCE3EC] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="font-mono tabular-nums">
          Showing {sortedRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
          {Math.min(safePage * pageSize, sortedRows.length)} of {sortedRows.length} record(s)
        </div>
        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="px-2 py-1 rounded border border-slate-300 bg-white font-mono"
            aria-label="Rows per page"
          >
            {[10, 25, 50, 100].map((sz) => (
              <option key={sz} value={sz}>
                {sz} / page
              </option>
            ))}
          </select>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono font-semibold">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
