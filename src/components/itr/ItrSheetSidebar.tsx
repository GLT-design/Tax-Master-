import React, { useMemo, useState } from 'react';
import { CanonicalItrFormId, ItrSheetStatus } from '../../types';
import { OFFICIAL_ITR_FORMS_CATALOG } from '../../utils/itrFormCatalog';
import { Search } from 'lucide-react';

interface ItrSheetSidebarProps {
  formId: CanonicalItrFormId;
  activeSheetId: string;
  sheetStatuses: Record<string, ItrSheetStatus>;
  onSelectSheet: (sheetId: string) => void;
}

export const ItrSheetSidebar: React.FC<ItrSheetSidebarProps> = ({
  formId,
  activeSheetId,
  sheetStatuses,
  onSelectSheet,
}) => {
  const [query, setQuery] = useState('');
  const spec = OFFICIAL_ITR_FORMS_CATALOG[formId];

  const filteredSheets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return spec.sheets;
    return spec.sheets.filter(
      (sh) => sh.utilityName.toLowerCase().includes(q) || sh.description.toLowerCase().includes(q)
    );
  }, [spec.sheets, query]);

  const counts = useMemo(() => {
    let complete = 0;
    let errors = 0;
    let partial = 0;
    spec.sheets.forEach((sh) => {
      const st = sheetStatuses[sh.id] || 'Not Started';
      if (st === 'Complete') complete++;
      else if (st === 'Has Errors') errors++;
      else if (st === 'Partly Filled') partial++;
    });
    return { complete, errors, partial, total: spec.sheets.length };
  }, [spec.sheets, sheetStatuses]);

  return (
    <aside className="w-full lg:w-72 shrink-0 bg-gradient-to-b from-[#0f2145] via-[#132b59] to-[#0b1b3a] text-white border border-[#1f3d75] rounded-xl flex flex-col overflow-hidden shadow-sm">
      <div className="p-3 border-b border-white/15 bg-[#0a1733]/70 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-[#f5d061]">
            {spec.formId} Utility Sheets ({spec.sheets.length})
          </div>
          <div className="text-[11px] font-mono tabular-nums text-blue-100">
            {counts.complete}/{counts.total} ready
          </div>
        </div>
        <div className="text-[11px] text-blue-200/85">
          <span>Utility {spec.utilityVersion}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>Schema {spec.schemaVersion}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{counts.errors} errors</span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-blue-200/75 absolute left-2.5 top-2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter utility sheets..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-white/20 rounded-lg bg-[#142c5c] text-white placeholder:text-blue-200/65 focus:outline-none focus:border-[#f5d061]"
          />
        </div>
      </div>

      <nav className="divide-y divide-white/10">
        {filteredSheets.map((sh, idx) => {
          const st = sheetStatuses[sh.id] || 'Not Started';
          const isActive = activeSheetId === sh.id;
          const statusClass =
            st === 'Complete'
              ? 'text-emerald-300'
              : st === 'Has Errors'
              ? 'text-rose-300'
              : st === 'Partly Filled'
              ? 'text-amber-300'
              : 'text-blue-200/75';
          return (
            <button
              key={sh.id}
              type="button"
              onClick={() => onSelectSheet(sh.id)}
              className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-[#881337] to-[#9f1239] text-white font-semibold border-y border-[#f5d061]/45'
                  : 'hover:bg-white/10 text-blue-50'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs truncate">
                  <span className="font-mono text-[10.5px] text-blue-200/75 mr-1.5">{idx + 1}.</span>
                  <span>{sh.utilityName}</span>
                </div>
              </div>
              <span className={`text-[10.5px] font-medium shrink-0 ${statusClass}`}>
                {st}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
