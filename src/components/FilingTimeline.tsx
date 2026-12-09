import React, { useState, useMemo } from 'react';
import { Deductor, FilingRecord, QuarterKey } from '../types';
import {
  qInfo,
  tdsDue,
  fmtD,
  todayISO,
  diff,
  money,
  formOf,
  FORMS,
  STATUSES,
  calcLateFilingFee,
} from '../utils/tds';
import {
  Calendar,
  Clock,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Calculator,
  Search,
  Filter,
  ArrowRight,
  TrendingUp,
  ShieldAlert,
  Printer,
  PenTool,
  Info,
  Layers,
} from 'lucide-react';

interface FilingTimelineProps {
  records: FilingRecord[];
  deductors: Deductor[];
  selectedQuarter: QuarterKey;
  selectedFy: string;
  onEditFiling: (record: FilingRecord, initialTab?: 'details' | 'calculator' | 'notes') => void;
  onOpenManualWorkspace?: (clientCode: string, form: string) => void;
  onPrintTimeline?: () => void;
  selectedRecordIds?: string[];
  onToggleSelectRecord?: (id: string) => void;
}

export const FilingTimeline: React.FC<FilingTimelineProps> = ({
  records,
  deductors,
  selectedQuarter,
  selectedFy,
  onEditFiling,
  onOpenManualWorkspace,
  onPrintTimeline,
  selectedRecordIds = [],
  onToggleSelectRecord,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'late' | 'ontime' | 'overdue'>('all');
  const [formFilter, setFormFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const fy0 = parseInt(selectedFy, 10) || 2026;
  const currentQInfo = qInfo(selectedQuarter, fy0);
  const statutoryQuarterDue = tdsDue(selectedQuarter, fy0);
  const today = todayISO();

  // Records for this quarter & FY
  const quarterRecords = useMemo(() => {
    return records.filter((r) => r.fy === selectedFy && r.q === selectedQuarter);
  }, [records, selectedFy, selectedQuarter]);

  // Compute compliance metrics for every record
  const enrichedRecords = useMemo(() => {
    return quarterRecords.map((r) => {
      const deductor = deductors.find((d) => d.code === r.code) || ({} as Deductor);
      const effectiveDue = r.due || tdsDue(r.q, fy0, r.form);
      const isFiled = r.status === 'Filed' && !!r.filed;
      const isNotApplicable = r.status === 'Not Applicable';

      // Gap calculation
      // If filed: diff(r.filed, effectiveDue). If > 0, it was filed late!
      // If not filed: diff(today, effectiveDue). If > 0, it is currently overdue!
      let gapDays = 0;
      let complianceCategory: 'ontime' | 'late' | 'overdue' | 'pending' | 'na' = 'pending';

      if (isNotApplicable) {
        complianceCategory = 'na';
      } else if (isFiled && r.filed && effectiveDue) {
        gapDays = diff(r.filed, effectiveDue);
        complianceCategory = gapDays > 0 ? 'late' : 'ontime';
      } else if (effectiveDue) {
        const d = diff(today, effectiveDue);
        if (d > 0) {
          gapDays = d;
          complianceCategory = 'overdue';
        } else {
          gapDays = d; // negative = days remaining
          complianceCategory = 'pending';
        }
      }

      const parsedTax = Number(String(r.x?.amt || '0').replace(/,/g, '')) || 0;
      const feeInfo = calcLateFilingFee(effectiveDue, isFiled ? r.filed : today, parsedTax);

      return {
        record: r,
        deductor,
        effectiveDue,
        isFiled,
        gapDays,
        complianceCategory,
        feeInfo,
        taxAmount: parsedTax,
      };
    });
  }, [quarterRecords, deductors, fy0, today]);

  // Filtered records
  const filteredRecords = useMemo(() => {
    return enrichedRecords.filter((item) => {
      // Category filter
      if (filterType === 'late' && item.complianceCategory !== 'late') return false;
      if (filterType === 'ontime' && item.complianceCategory !== 'ontime') return false;
      if (filterType === 'overdue' && item.complianceCategory !== 'overdue') return false;

      // Form filter
      if (formFilter !== 'all' && item.record.form !== formFilter) return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = [
          item.record.code,
          item.deductor.name,
          item.deductor.tan,
          item.record.form,
          item.record.ack,
          item.record.remarks,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [enrichedRecords, filterType, formFilter, searchQuery]);

  // Summary statistics
  const lateCount = enrichedRecords.filter((r) => r.complianceCategory === 'late').length;
  const ontimeCount = enrichedRecords.filter((r) => r.complianceCategory === 'ontime').length;
  const overdueCount = enrichedRecords.filter((r) => r.complianceCategory === 'overdue').length;
  const pendingCount = enrichedRecords.filter((r) => r.complianceCategory === 'pending').length;

  const totalLateFee234E = enrichedRecords.reduce((sum, r) => {
    if (r.complianceCategory === 'late' || r.complianceCategory === 'overdue') {
      return sum + r.feeInfo.fee234e;
    }
    return sum;
  }, 0);

  return (
    <div className="space-y-4">
      {/* 1. Header Banner & High-Level Compliance Scoreboard */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0f2145]"></span>
              <h2 className="text-base sm:text-lg font-bold text-[#0f2145] dark:text-[#f5d061]">
                Statutory Filing Timeline &amp; Compliance Gap Tracker
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Visualizes the exact gap between statutory due dates and actual filing dates for {currentQInfo.name} · FY {selectedFy}. Late submissions and accrued Section 234E default fees are highlighted in red.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onPrintTimeline && (
              <button
                type="button"
                onClick={onPrintTimeline}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer border border-slate-300 shadow-2xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Timeline</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Scoreboard Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-[10px] text-slate-500 uppercase font-bold block">Total Returns</span>
            <span className="text-xl font-black text-slate-900 mt-0.5 block">{enrichedRecords.length}</span>
            <span className="text-[10px] text-slate-500">Scheduled for {selectedQuarter}</span>
          </div>

          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
            <span className="text-[10px] text-emerald-800 uppercase font-bold block flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              On-Time Filed
            </span>
            <span className="text-xl font-black text-emerald-800 mt-0.5 block">{ontimeCount}</span>
            <span className="text-[10px] text-emerald-700">Zero Late Fees</span>
          </div>

          <div className="p-3 rounded-lg bg-rose-50 border-2 border-rose-300">
            <span className="text-[10px] text-rose-900 uppercase font-bold block flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
              Late Submissions
            </span>
            <span className="text-xl font-black text-rose-700 mt-0.5 block">{lateCount}</span>
            <span className="text-[10px] text-rose-700 font-semibold">Filed past statutory due date</span>
          </div>

          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300">
            <span className="text-[10px] text-amber-900 uppercase font-bold block flex items-center gap-1">
              <Clock className="w-3 h-3 text-amber-600" />
              Overdue / Pending
            </span>
            <span className="text-xl font-black text-amber-800 mt-0.5 block">
              {overdueCount} <span className="text-xs font-normal text-slate-500">/ {pendingCount}</span>
            </span>
            <span className="text-[10px] text-amber-800 font-medium">{overdueCount} currently defaulting</span>
          </div>

          <div className="col-span-2 sm:col-span-1 p-3 rounded-lg bg-amber-50 text-slate-900 border border-[#d4af37]/70 shadow-xs">
            <span className="text-[10px] text-[#9a6b06] uppercase font-bold block flex items-center gap-1">
              <ShieldAlert className="w-3 h-3 text-[#c99a2e]" />
              Sec 234E Exposure
            </span>
            <span className="text-xl font-black text-[#1e3a8a] font-mono mt-0.5 block">
              {money(totalLateFee234E)}
            </span>
            <span className="text-[10px] text-slate-600">Total statutory default fees</span>
          </div>
        </div>
      </div>

      {/* 2. Timeline Filters & Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500 font-bold uppercase text-[10px] mr-1">Compliance Filter:</span>

          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3 py-1 rounded-full font-bold transition cursor-pointer ${
              filterType === 'all'
                ? 'bg-[#0f2145] text-white shadow-2xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            All Returns ({enrichedRecords.length})
          </button>

          <button
            type="button"
            onClick={() => setFilterType('late')}
            className={`px-3 py-1 rounded-full font-bold transition cursor-pointer flex items-center gap-1 ${
              filterType === 'late'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'bg-rose-50 hover:bg-slate-100 dark:hover:bg-slate-800 text-rose-800 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <AlertCircle className="w-3 h-3" />
            <span>Late Submissions ({lateCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('ontime')}
            className={`px-3 py-1 rounded-full font-bold transition cursor-pointer flex items-center gap-1 ${
              filterType === 'ontime'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>On-Time ({ontimeCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('overdue')}
            className={`px-3 py-1 rounded-full font-bold transition cursor-pointer flex items-center gap-1 ${
              filterType === 'overdue'
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>Overdue ({overdueCount})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Form Filter */}
          <select
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded px-2.5 py-1 text-slate-700 font-medium focus:ring-1 focus:ring-[#0f2145] focus:outline-none cursor-pointer"
          >
            <option value="all">All Forms</option>
            {FORMS.map((f) => (
              <option key={f.f} value={f.f}>
                Form {f.f}
              </option>
            ))}
          </select>

          {/* Search box */}
          <div className="relative inline-flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search deductor, TAN, form…"
              className="bg-slate-50 border border-slate-300 rounded pl-8 pr-2.5 py-1 text-xs text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none w-44 sm:w-52"
            />
          </div>
        </div>
      </div>

      {/* 3. Visual Timeline Track List */}
      <div className="space-y-3">
        {filteredRecords.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
            <Info className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-800">No filing records match the selected timeline filter.</p>
            <p className="text-xs text-slate-500 mt-1">Try switching the compliance filter or search keywords.</p>
          </div>
        ) : (
          filteredRecords.map((item) => {
            const { record: r, deductor: d, effectiveDue, isFiled, gapDays, complianceCategory, feeInfo, taxAmount } = item;
            const isLate = complianceCategory === 'late';
            const isOverdue = complianceCategory === 'overdue';
            const isOntime = complianceCategory === 'ontime';

            return (
              <div
                key={r.id}
                className={`rounded-xl border p-4 sm:p-5 transition shadow-xs ${
                  isLate
                    ? 'bg-slate-50 dark:bg-slate-900/60 border-rose-300 hover:border-rose-400 ring-1 ring-rose-200'
                    : isOverdue
                    ? 'bg-amber-50/70 border-amber-300 hover:border-amber-400'
                    : isOntime
                    ? 'bg-white border-emerald-200 hover:border-emerald-300'
                    : 'bg-white border-slate-200'
                }`}
              >
                {/* Top Row: Client Info, Form, Status, & Quick Actions */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3 mb-3 border-slate-200">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {onToggleSelectRecord && (
                        <input
                          type="checkbox"
                          checked={selectedRecordIds.includes(r.id)}
                          onChange={() => onToggleSelectRecord(r.id)}
                          className="rounded text-[#0f2145] dark:text-[#f5d061] focus:ring-0 cursor-pointer w-4 h-4 mr-0.5"
                          title="Select record for bulk status update"
                        />
                      )}
                      <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-300">
                        {r.code}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 m-0">
                        {d.name || 'Unnamed Deductor'}
                      </h3>
                      {d.short && (
                        <span className="text-xs text-slate-500 font-medium">({d.short})</span>
                      )}
                      <span className="text-xs font-mono text-slate-600 font-semibold bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">
                        TAN: {d.tan || '—'}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-600 pt-0.5">
                      <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">Form {r.form}</span>
                      <span>·</span>
                      <span>Quarter: <strong>{r.q}</strong></span>
                      <span>·</span>
                      <span>FY: <strong>{r.fy}</strong></span>
                      {taxAmount > 0 && (
                        <>
                          <span>·</span>
                          <span>Tax Amount: <strong className="font-mono text-slate-800">{money(taxAmount)}</strong></span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Status Badge */}
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                        isLate
                          ? 'bg-rose-600 text-white shadow-2xs'
                          : isOverdue
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : isOntime
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      {isLate ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 text-white" />
                          <span>Filed Late (+{gapDays} Days)</span>
                        </>
                      ) : isOverdue ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-slate-950" />
                          <span>Overdue (+{gapDays} Days)</span>
                        </>
                      ) : isOntime ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                          <span>On-Time ({Math.abs(gapDays)} Days Early)</span>
                        </>
                      ) : (
                        <span>{r.status}</span>
                      )}
                    </span>

                    {/* Button to open in dedicated 234E Calculator tab */}
                    <button
                      type="button"
                      onClick={() => onEditFiling(r, 'calculator')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white text-xs font-bold transition cursor-pointer shadow-xs"
                      title="Open dedicated Section 234E & Interest calculator tab"
                    >
                      <Calculator className="w-3.5 h-3.5 text-[#d4af37]" />
                      <span>Sec 234E Calculator</span>
                    </button>

                    {/* Button to open in manual workspace */}
                    {onOpenManualWorkspace && (
                      <button
                        type="button"
                        onClick={() => onOpenManualWorkspace(r.code, r.form)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-slate-800 text-xs font-semibold transition cursor-pointer"
                        title="Open return typing spaces"
                      >
                        <PenTool className="w-3 h-3 text-[#d4af37]" />
                        <span>Type</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* VISUAL TIMELINE COMPONENT: Due Date vs Filing Date with Gap Highlighting */}
                <div className="space-y-2 pt-1">
                  {/* Milestones Header */}
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <Calendar className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                      <span>Statutory Due Date:</span>
                      <strong className="font-mono text-[#0f2145] dark:text-[#f5d061] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                        {fmtD(effectiveDue)}
                      </strong>
                    </div>

                    <div className="flex items-center gap-1.5 text-slate-700">
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      <span>Actual Filing Date:</span>
                      <strong
                        className={`font-mono px-1.5 py-0.5 rounded border ${
                          isLate
                            ? 'bg-rose-600 text-white border-rose-700 font-bold'
                            : isOntime
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {isFiled ? fmtD(r.filed) : 'Not Yet Filed (Pending)'}
                      </strong>
                    </div>
                  </div>

                  {/* Horizontal Graphical Timeline Bar */}
                  <div className="relative pt-3 pb-2">
                    {/* Background Bar */}
                    <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden flex">
                      {isLate ? (
                        <>
                          {/* Compliant portion */}
                          <div className="w-1/2 h-full bg-slate-300"></div>
                          {/* LATE GAP PORTION HIGHLIGHTED IN BRIGHT RED */}
                          <div className="w-1/2 h-full bg-rose-600 animate-pulse"></div>
                        </>
                      ) : isOverdue ? (
                        <>
                          <div className="w-1/2 h-full bg-slate-300"></div>
                          {/* OVERDUE GAP HIGHLIGHTED IN BRIGHT RED */}
                          <div className="w-1/2 h-full bg-rose-500/90 animate-pulse"></div>
                        </>
                      ) : isOntime ? (
                        <>
                          {/* Filled on time */}
                          <div className="w-3/4 h-full bg-emerald-500"></div>
                          <div className="w-1/4 h-full bg-slate-200"></div>
                        </>
                      ) : (
                        <div className="w-1/3 h-full bg-amber-400"></div>
                      )}
                    </div>

                    {/* Timeline Pin Markers */}
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 mt-1 px-1">
                      <span>Period Start</span>
                      <span className="text-[#0f2145] dark:text-[#f5d061] font-bold">▲ Due: {fmtD(effectiveDue)}</span>
                      <span>
                        {isFiled ? (
                          <strong className={isLate ? 'text-rose-600' : 'text-emerald-700'}>
                            ▲ Filed: {fmtD(r.filed)}
                          </strong>
                        ) : (
                          '▲ Expected'
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Gap & Statutory Penalty Callout Banner */}
                  {isLate ? (
                    <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 border-2 border-rose-400 text-rose-950 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                        <div>
                          <span className="font-bold uppercase tracking-wider block text-rose-900">
                            Late Submission Gap: {gapDays} Days Delayed Beyond Statutory Due Date
                          </span>
                          <span className="text-[11px] text-rose-800">
                            Submitted on {fmtD(r.filed)}, deadline was {fmtD(effectiveDue)}. Default period attracts daily fee u/s 234E.
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-bold text-rose-800 block">
                            Late Fee u/s 234E
                          </span>
                          <span className="text-base font-black font-mono text-rose-900">
                            {money(feeInfo.fee234e)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditFiling(r, 'calculator')}
                          className="px-3 py-1.5 rounded-md bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1"
                        >
                          <span>Review &amp; Apply</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : isOverdue ? (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-300 text-rose-950 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <div>
                          <span className="font-bold uppercase tracking-wider block text-rose-900">
                            Statutory Due Date Passed: {gapDays} Days In Default
                          </span>
                          <span className="text-[11px] text-rose-800">
                            Return is not filed yet. Fee is accruing @ ₹200/day until statement upload on TRACES.
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-bold text-rose-800 block">
                            Accrued Fee u/s 234E
                          </span>
                          <span className="text-base font-black font-mono text-rose-900">
                            {money(feeInfo.fee234e)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditFiling(r, 'calculator')}
                          className="px-3 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer shadow-xs flex items-center gap-1"
                        >
                          <span>Calculate</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : isOntime ? (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          <strong>Compliant Timeline:</strong> Filed {Math.abs(gapDays)} day(s) ahead of statutory due date. Zero late filing fees under Section 234E.
                        </span>
                      </div>
                      <span className="font-bold text-emerald-800 text-[11px] bg-emerald-100 px-2 py-0.5 rounded">
                        ✓ ₹0 Fee
                      </span>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-between text-xs">
                      <span>
                        Filing pending. Statutory deadline is {fmtD(effectiveDue)} ({Math.abs(gapDays)} days remaining).
                      </span>
                      <span className="text-slate-500 font-medium">Standard Compliance</span>
                    </div>
                  )}

                  {/* Ack & Remarks summary if present */}
                  {(r.ack || r.remarks) && (
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pt-1">
                      {r.ack && (
                        <span>
                          Receipt / Ack: <strong className="font-mono text-slate-800">{r.ack}</strong>
                        </span>
                      )}
                      {r.remarks && (
                        <span className="truncate max-w-lg">
                          Remarks: <em>{r.remarks}</em>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
