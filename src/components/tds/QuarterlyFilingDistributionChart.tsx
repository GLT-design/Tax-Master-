import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { BarChart3, CheckCircle2, Clock } from 'lucide-react';
import { FilingRecord, QuarterKey } from '../../types';
import { QK, fmtD, isOpen, isOverdue, tdsDue } from '../../utils/tds';

interface QuarterlyFilingDistributionChartProps {
  records: FilingRecord[];
  fy: string;
  activeQuarter: QuarterKey;
  clientCode?: string;
  clientName?: string;
  onSelectQuarter?: (q: QuarterKey) => void;
}

interface QuarterBarDatum {
  quarter: QuarterKey;
  label: string;
  dueDate: string;
  Filed: number;
  Pending: number;
  Overdue: number;
  InProgress: number;
  Total: number;
  completionPct: number;
}

export const QuarterlyFilingDistributionChart: React.FC<QuarterlyFilingDistributionChartProps> = ({
  records,
  fy,
  activeQuarter,
  clientCode,
  clientName,
  onSelectQuarter,
}) => {
  const [breakdownMode, setBreakdownMode] = useState<'binary' | 'detailed'>('binary');

  const fy0 = parseInt(fy, 10) || 2026;

  const { quarterData, totalFiled, totalPending, totalOverdue, totalActive } = useMemo(() => {
    const scoped = records.filter(
      (r) =>
        r.fy === fy &&
        r.status !== 'Not Applicable' &&
        (!clientCode || r.code === clientCode)
    );

    const data: QuarterBarDatum[] = QK.map((q) => {
      const qRecs = scoped.filter((r) => r.q === q);
      const filed = qRecs.filter((r) => r.status === 'Filed').length;
      const pending = qRecs.filter(isOpen).length;
      const overdue = qRecs.filter(isOverdue).length;
      const inProgress = Math.max(0, pending - overdue);
      const total = qRecs.length;
      return {
        quarter: q,
        label: `${q} (${['Apr–Jun', 'Jul–Sep', 'Oct–Dec', 'Jan–Mar'][QK.indexOf(q)]})`,
        dueDate: tdsDue(q, fy0),
        Filed: filed,
        Pending: pending,
        Overdue: overdue,
        InProgress: inProgress,
        Total: total,
        completionPct: total > 0 ? Math.round((filed / total) * 100) : 0,
      };
    });

    return {
      quarterData: data,
      totalFiled: data.reduce((s, d) => s + d.Filed, 0),
      totalPending: data.reduce((s, d) => s + d.Pending, 0),
      totalOverdue: data.reduce((s, d) => s + d.Overdue, 0),
      totalActive: data.reduce((s, d) => s + d.Total, 0),
    };
  }, [records, fy, fy0, clientCode]);

  const overallPct = totalActive > 0 ? Math.round((totalFiled / totalActive) * 100) : 0;

  return (
    <section className="no-print bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#881337] dark:text-rose-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Quarterly Filing Distribution — Filed vs Pending (FY {fy})
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {clientCode
              ? `Client: ${clientName || clientCode} (${clientCode})`
              : 'All Active Deductors'}
            {' · '}
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
              {totalFiled} Filed
            </span>
            {' · '}
            <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
              {totalPending} Pending
            </span>
            {totalOverdue > 0 && (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400 font-semibold">
                  {totalOverdue} Overdue
                </span>
              </>
            )}
            {' · '}
            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
              {overallPct}% Complete
            </span>
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setBreakdownMode('binary')}
            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition whitespace-nowrap ${
              breakdownMode === 'binary'
                ? 'bg-[#0f2145] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Filed vs Pending
          </button>
          <button
            type="button"
            onClick={() => setBreakdownMode('detailed')}
            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition whitespace-nowrap ${
              breakdownMode === 'detailed'
                ? 'bg-[#0f2145] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Split Overdue
          </button>
        </div>
      </div>

      {totalActive === 0 ? (
        <div className="h-52 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col items-center justify-center text-center px-4 text-xs text-slate-500 dark:text-slate-400">
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            No TDS/TCS filing records found for FY {fy}{clientCode ? ` (${clientCode})` : ''}.
          </p>
          <p className="mt-1">
            Use &ldquo;Add Filing&rdquo; or &ldquo;Bulk Duplicate / Recurring&rdquo; inside the Filing Modal to schedule Q1–Q4 returns.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
          <div className="xl:col-span-7 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={quarterData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                onClick={(chartState: any) => {
                  const label = chartState?.activeLabel as QuarterKey | undefined;
                  if (label && QK.includes(label) && onSelectQuarter) {
                    onSelectQuarter(label);
                  }
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="quarter"
                  tick={{ fontSize: 12, fontWeight: 700, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 33, 69, 0.04)' }}
                  contentStyle={{
                    borderRadius: '0.625rem',
                    borderColor: '#cbd5e1',
                    fontSize: '12px',
                    boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.12)',
                  }}
                  formatter={(value: any, name: any) => [`${value} return(s)`, name]}
                  labelFormatter={(label: any) => {
                    const row = quarterData.find((d) => d.quarter === label);
                    return row
                      ? `${row.label} · Due ${fmtD(row.dueDate)} · ${row.completionPct}% Filed`
                      : String(label);
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                <Bar
                  dataKey="Filed"
                  name="Filed"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                  barSize={26}
                  className="cursor-pointer"
                />
                {breakdownMode === 'binary' ? (
                  <Bar
                    dataKey="Pending"
                    name="Pending"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                    barSize={26}
                    className="cursor-pointer"
                  />
                ) : (
                  <>
                    <Bar
                      dataKey="InProgress"
                      name="Pending (On Time)"
                      stackId="pending"
                      fill="#d97706"
                      barSize={26}
                      className="cursor-pointer"
                    />
                    <Bar
                      dataKey="Overdue"
                      name="Overdue"
                      stackId="pending"
                      fill="#e11d48"
                      radius={[4, 4, 0, 0]}
                      barSize={26}
                      className="cursor-pointer"
                    />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 4-Quarter Interactive Breakdown Grid */}
          <div className="xl:col-span-5 grid grid-cols-2 gap-2.5">
            {quarterData.map((d) => {
              const isSelected = d.quarter === activeQuarter;
              return (
                <button
                  key={d.quarter}
                  type="button"
                  onClick={() => onSelectQuarter && onSelectQuarter(d.quarter)}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                    isSelected
                      ? 'border-[#881337] bg-[#fff1f2]/50 dark:bg-rose-950/30 dark:border-rose-500'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {d.quarter}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      {d.completionPct}%
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                    Due {fmtD(d.dueDate)}
                  </div>

                  {/* Thin Progress Bar */}
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-2">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${d.completionPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mt-2">
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> {d.Filed}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        d.Overdue > 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      <Clock className="w-3 h-3" /> {d.Pending}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
