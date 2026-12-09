import React, { useState, useEffect } from 'react';
import { Deductor, FilingRecord } from '../types';
import {
  STATUSES,
  fmtD,
  todayISO,
  dLabel,
  formOf,
  tdsDue,
  diff,
} from '../utils/tds';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Layers,
  ArrowRight,
  FileCheck2,
  Sparkles,
  Info,
} from 'lucide-react';
import { useUiFeedback } from './UiFeedback';

interface BulkStatusModalProps {
  isOpen: boolean;
  selectedRecords: FilingRecord[];
  deductors: Deductor[];
  initialStatus?: string;
  onClose: () => void;
  onConfirm: (
    recordIds: string[],
    targetStatus: string,
    options: { filedDate?: string; prepDate?: string; remarks?: string }
  ) => void;
}

export const BulkStatusModal: React.FC<BulkStatusModalProps> = ({
  isOpen,
  selectedRecords,
  deductors,
  initialStatus = 'Filed',
  onClose,
  onConfirm,
}) => {
  const { notify } = useUiFeedback();
  const [targetStatus, setTargetStatus] = useState<string>(initialStatus);
  const [filedDate, setFiledDate] = useState<string>(todayISO());
  const [prepDate, setPrepDate] = useState<string>(todayISO());
  const [batchRemarks, setBatchRemarks] = useState<string>('');
  const [activeIds, setActiveIds] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTargetStatus(initialStatus || 'Filed');
      setFiledDate(todayISO());
      setPrepDate(todayISO());
      setBatchRemarks('');
      setActiveIds(selectedRecords.map((r) => r.id));
    }
  }, [isOpen, initialStatus, selectedRecords]);

  if (!isOpen || selectedRecords.length === 0) return null;

  const toggleRecord = (id: string) => {
    setActiveIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setActiveIds(selectedRecords.map((r) => r.id));
    } else {
      setActiveIds([]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIds.length === 0) {
      notify('Please select at least one record to update.', 'warning');
      return;
    }

    onConfirm(activeIds, targetStatus, {
      filedDate: targetStatus === 'Filed' ? filedDate : undefined,
      prepDate: targetStatus === 'Prepared' || targetStatus === 'Filed' ? prepDate : undefined,
      remarks: batchRemarks.trim() || undefined,
    });
  };

  const activeCount = activeIds.length;

  const getStatusBadge = (st: string) => {
    switch (st) {
      case 'Filed':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'Prepared':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'In Preparation':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      case 'Pending':
        return 'bg-slate-200 text-slate-800 border-slate-300';
      case 'Rejected':
        return 'bg-rose-100 text-rose-800 border-rose-300';
      case 'Not Applicable':
        return 'bg-slate-100 text-slate-500 border-slate-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-300';
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full border-t-4 border-t-[#0f2145] overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/90">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide bg-[#0f2145] text-white">
                Bulk Status Action
              </span>
              <span className="text-xs font-semibold text-slate-600">
                Simultaneous Multi-Record Update
              </span>
            </div>
            <h3 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] mt-0.5">
              Update Status for {selectedRecords.length} Selected Filing Record(s)
            </h3>
            <p className="text-xs text-slate-500">
              Apply status transitions simultaneously with centralized disk and URL synchronization.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-md hover:bg-slate-200/50 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {/* 1. Target Status Selector */}
          <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-300 space-y-3">
            <label className="font-bold text-slate-900 flex items-center justify-between">
              <span className="uppercase tracking-wider flex items-center gap-1.5 text-slate-800">
                <Layers className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                Select New Target Status *
              </span>
              <span className="text-[11px] text-slate-500 font-normal">
                Applying to {activeCount} checked record(s)
              </span>
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTargetStatus(st)}
                  className={`px-3 py-2 rounded-lg font-bold text-xs border transition cursor-pointer text-center ${
                    targetStatus === st
                      ? 'bg-[#0f2145] text-white border-[#0f2145] shadow-xs'
                      : 'bg-white hover:bg-amber-100/60 text-slate-700 border-slate-300'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Conditional Parameters (Filing Date, Prepared Date, Batch Remarks) */}
          {targetStatus === 'Filed' && (
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-300 space-y-3">
              <div className="flex items-center gap-1.5 font-bold text-emerald-950 text-xs">
                <FileCheck2 className="w-4 h-4 text-emerald-700" />
                <span>Marking Records as 'Filed' – Specify Submission Dates</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Date of Filing *</span>
                  <input
                    type="date"
                    required
                    value={filedDate}
                    onChange={(e) => setFiledDate(e.target.value)}
                    className="bg-white border border-slate-300 rounded p-2 text-slate-900 font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-500">
                    Recorded as the official filing date across all selected statements
                  </span>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Prepared Date (Auto-sync)</span>
                  <input
                    type="date"
                    value={prepDate}
                    onChange={(e) => setPrepDate(e.target.value)}
                    className="bg-white border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-500">
                    Ensures statutory preparation date coherence
                  </span>
                </label>
              </div>
            </div>
          )}

          {targetStatus === 'Prepared' && (
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-300 space-y-3">
              <div className="flex items-center gap-1.5 font-bold text-blue-950 text-xs">
                <Calendar className="w-4 h-4 text-blue-700" />
                <span>Marking Records as 'Prepared'</span>
              </div>

              <label className="flex flex-col gap-1 max-w-xs">
                <span className="font-semibold text-slate-700">Prepared On *</span>
                <input
                  type="date"
                  required
                  value={prepDate}
                  onChange={(e) => setPrepDate(e.target.value)}
                  className="bg-white border border-slate-300 rounded p-2 text-slate-900 font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                />
              </label>
            </div>
          )}

          {/* Batch Remarks & Notes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                <span>Optional Batch Remarks (Appended to each record)</span>
              </label>
              <span className="text-[10.5px] text-slate-400">Leave blank if no change</span>
            </div>

            <input
              type="text"
              value={batchRemarks}
              onChange={(e) => setBatchRemarks(e.target.value)}
              placeholder="e.g. Batch processed on TRACES portal / Token verified"
              className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
            />

            {/* Quick chips */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setBatchRemarks('Batch filed on TRACES portal on time.')}
                className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] border border-slate-300 cursor-pointer"
              >
                + "Filed on TRACES on time"
              </button>
              <button
                type="button"
                onClick={() => setBatchRemarks('Statement prepared and awaiting client DSC.')}
                className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] border border-slate-300 cursor-pointer"
              >
                + "Awaiting client DSC"
              </button>
              <button
                type="button"
                onClick={() => setBatchRemarks('Nil statement verified; no deduction default.')}
                className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] border border-slate-300 cursor-pointer"
              >
                + "Nil statement verified"
              </button>
            </div>
          </div>

          {/* 3. Preview Table of Selected Records */}
          <div className="space-y-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="select-all-modal-checkbox"
                  checked={activeCount === selectedRecords.length}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  className="rounded text-[#0f2145] dark:text-[#f5d061] focus:ring-0 cursor-pointer w-3.5 h-3.5"
                />
                <label
                  htmlFor="select-all-modal-checkbox"
                  className="font-bold text-slate-800 uppercase tracking-wider text-xs cursor-pointer select-none"
                >
                  Selected Records Preview ({activeCount} / {selectedRecords.length})
                </label>
              </div>

              <span className="text-[11px] text-slate-500">
                Uncheck any row to exclude from bulk update
              </span>
            </div>

            <div className="border border-slate-300 rounded-lg overflow-hidden overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 sticky top-0 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5 text-center w-8">#</th>
                    <th className="py-2 px-3">Deductor &amp; TAN</th>
                    <th className="py-2 px-2.5">Form</th>
                    <th className="py-2 px-2.5 text-center">Quarter</th>
                    <th className="py-2 px-2.5 text-center">Due Date</th>
                    <th className="py-2 px-2.5 text-center">Current Status</th>
                    <th className="py-2 px-2.5 text-center">New Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedRecords.map((r, i) => {
                    const d = deductors.find((x) => x.code === r.code) || ({} as Deductor);
                    const isChecked = activeIds.includes(r.id);

                    return (
                      <tr
                        key={r.id}
                        className={`transition cursor-pointer ${
                          isChecked ? 'hover:bg-amber-50/50' : 'opacity-40 bg-slate-50'
                        }`}
                        onClick={() => toggleRecord(r.id)}
                      >
                        <td className="py-2 px-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRecord(r.id)}
                            className="rounded text-[#0f2145] dark:text-[#f5d061] focus:ring-0 cursor-pointer w-3.5 h-3.5"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900">
                            {r.code} – {d.name || d.short || 'Unnamed'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">{d.tan || '—'}</div>
                        </td>
                        <td className="py-2 px-2.5 font-bold text-slate-800 whitespace-nowrap">
                          {r.form}
                        </td>
                        <td className="py-2 px-2.5 text-center font-bold text-slate-700">
                          {r.q}
                        </td>
                        <td className="py-2 px-2.5 text-center font-mono text-slate-600">
                          {fmtD(r.due)}
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${getStatusBadge(
                              r.status
                            )}`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${getStatusBadge(
                              targetStatus
                            )}`}
                          >
                            {targetStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. Action Bar */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-200">
            <div className="text-xs text-slate-500">
              {activeCount === 0 ? (
                <span className="text-rose-600 font-semibold">No records selected</span>
              ) : (
                <span>
                  Ready to update <strong>{activeCount}</strong> record(s) to{' '}
                  <strong className="text-[#0f2145] dark:text-[#f5d061]">{targetStatus}</strong>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={activeCount === 0}
                className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-md font-bold text-white transition shadow-sm cursor-pointer ${
                  activeCount === 0
                    ? 'bg-slate-400 cursor-not-allowed'
                    : 'bg-[#0f2145] hover:bg-[#162d59]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-[#d4af37]" />
                <span>Confirm &amp; Update {activeCount} Records</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
