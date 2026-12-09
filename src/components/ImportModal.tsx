import React from 'react';
import { ExcelImportData } from '../types';
import { X, FileSpreadsheet, AlertTriangle } from 'lucide-react';

interface ImportModalProps {
  importData: ExcelImportData | null;
  onApply: (mode: 'merge' | 'replace') => void;
  onClose: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  importData,
  onApply,
  onClose,
}) => {
  if (!importData) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-lg w-full border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061]">
              Import from Excel Workbook
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <p className="text-slate-800 dark:text-slate-200 text-sm">
            Found{' '}
            <strong className="text-[#0f2145] dark:text-[#f5d061]">
              {importData.ds.length} deductor(s)
            </strong>{' '}
            and{' '}
            <strong className="text-[#0f2145] dark:text-[#f5d061]">
              {importData.rs.length} filing record(s)
            </strong>{' '}
            in <i>{importData.fileName}</i>.
          </p>

          <div className="space-y-2.5 p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            <div>
              <strong className="text-slate-900 dark:text-slate-100">Merge (Recommended):</strong> Adds new deductors and filing returns while updating existing ones (matched by Code No or TAN, and by deductor + FY + quarter + form). Existing unrelated records are preserved.
            </div>
            <div className="pt-1 border-t border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-400">
              <strong>Replace All:</strong> Completely clears existing deductors and returns first, loading only what is inside this Excel file.
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => onApply('merge')}
              className="px-4 py-2 rounded-md bg-[#0f2145] text-white hover:bg-[#162d59] font-bold shadow-xs cursor-pointer"
            >
              Merge
            </button>
            <button
              onClick={() => onApply('replace')}
              className="px-3.5 py-2 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:bg-rose-900/50 text-rose-700 dark:text-[#f5d061] font-bold cursor-pointer"
            >
              Replace All
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
