import React, { useMemo } from 'react';
import { AppState, QuarterKey } from '../types';
import { QK, curFY, curQ, isOpen, isOverdue, pad } from '../utils/tds';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { ArrowDownRight, ArrowRight, ArrowUpRight, TrendingUp } from 'lucide-react';
import { getAuraCardProps } from '../utils/aura3d';

interface ComplianceAnalyticsCardProps {
  state: AppState;
  onOpenOverview?: () => void;
}

interface QuarterTrendPoint {
  key: string;
  label: string;
  fullLabel: string;
  fy: string;
  q: QuarterKey;
  completionRate: number;
  filed: number;
  pending: number;
  overdue: number;
  total: number;
}

function stepQuarterBack(fyStart: number, qIdx: number, stepsBack: number): { fy: string; q: QuarterKey } {
  let y = fyStart;
  let qi = qIdx - stepsBack;
  while (qi < 0) {
    qi += 4;
    y -= 1;
  }
  const fy = `${y}-${pad((y + 1) % 100)}`;
  return { fy, q: QK[qi] };
}

export const ComplianceAnalyticsCard: React.FC<ComplianceAnalyticsCardProps> = ({
  state,
  onOpenOverview,
}) => {
  const { records, deductors, ui } = state;
  const currentClient = deductors.find((d) => d.code === ui.client);

  const trendData: QuarterTrendPoint[] = useMemo(() => {
    const activeFyStart = parseInt(ui.fy, 10) || parseInt(curFY(), 10) || 2026;
    const isActiveCalendarFy = ui.fy === curFY();
    const anchorQIdx = isActiveCalendarFy ? Math.max(0, QK.indexOf(curQ())) : 3;

    const points: QuarterTrendPoint[] = [];
    for (let offset = 3; offset >= 0; offset--) {
      const { fy, q } = stepQuarterBack(activeFyStart, anchorQIdx, offset);
      const matching = (records || []).filter(
        (r) =>
          r.fy === fy &&
          r.q === q &&
          (!ui.client || r.code === ui.client) &&
          r.status !== 'Not Applicable'
      );
      const total = matching.length;
      const filed = matching.filter((r) => r.status === 'Filed').length;
      const overdue = matching.filter(isOverdue).length;
      const pending = matching.filter(isOpen).length;
      const completionRate = total > 0 ? Math.round((filed / total) * 100) : 0;

      points.push({
        key: `${fy}-${q}`,
        label: `${q} ${fy.slice(2)}`,
        fullLabel: `${q} · FY ${fy}`,
        fy,
        q,
        completionRate,
        filed,
        pending,
        overdue,
        total,
      });
    }
    return points;
  }, [records, ui.fy, ui.client]);

  const latestPoint = trendData[trendData.length - 1];
  const prevPoint = trendData[trendData.length - 2];
  const qoqDelta = latestPoint && prevPoint ? latestPoint.completionRate - prevPoint.completionRate : 0;
  const activePoints = trendData.filter((p) => p.total > 0);
  const fourQuarterAvg =
    activePoints.length > 0
      ? Math.round(
          activePoints.reduce((sum, p) => sum + p.completionRate, 0) / activePoints.length
        )
      : 0;
  const totalScheduled4Q = trendData.reduce((sum, p) => sum + p.total, 0);
  const totalFiled4Q = trendData.reduce((sum, p) => sum + p.filed, 0);

  return (
    <div
      {...getAuraCardProps(2, -2, 1.003)}
      className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4"
    >
      <div className="aura-card-content flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-slate-200 dark:border-slate-700 dark:border-rose-900/60 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
              Compliance Analytics
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Filing completion rate trend over the last four quarters ({trendData[0]?.label} –{' '}
              {latestPoint?.label}) ·{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {currentClient ? `${currentClient.code} (${currentClient.name})` : 'All Deductors'}
              </span>
            </p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 dark:bg-rose-950/40 border border-slate-200 dark:border-slate-700 dark:border-rose-900/50 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Latest ({latestPoint?.label})
            </div>
            <div className="text-base font-black font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061]">
              {latestPoint?.completionRate ?? 0}%
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              4-Qtr Average
            </div>
            <div className="text-base font-black font-mono tabular-nums text-slate-800 dark:text-slate-100">
              {fourQuarterAvg}%
            </div>
          </div>

          <div
            className={`px-3 py-1.5 rounded-lg border text-right ${
              qoqDelta > 0
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : qoqDelta < 0
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
              QoQ Trend
            </div>
            <div className="text-base font-black font-mono tabular-nums inline-flex items-center gap-0.5">
              {qoqDelta > 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : qoqDelta < 0 ? (
                <ArrowDownRight className="w-3.5 h-3.5" />
              ) : null}
              <span>
                {qoqDelta > 0 ? `+${qoqDelta}%` : `${qoqDelta}%`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Recharts Trend Line */}
      <div className="w-full h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trendData} margin={{ top: 12, right: 20, left: -8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fontWeight: 700, fill: '#44403c' }}
              axisLine={{ stroke: '#d6d3d1' }}
            />
            <YAxis
              domain={[0, 100]}
              unit="%"
              tick={{ fontSize: 11, fill: '#57534e' }}
              axisLine={{ stroke: '#d6d3d1' }}
            />
            <ReferenceLine
              y={100}
              stroke="#15803d"
              strokeDasharray="4 4"
              label={{
                value: '100% Target',
                position: 'insideTopRight',
                fill: '#15803d',
                fontSize: 10,
                fontWeight: 700,
              }}
            />
            <Tooltip
              formatter={(value: any, _name: any, item: any) => {
                const p = item?.payload as QuarterTrendPoint | undefined;
                if (!p) return [`${value}%`, 'Completion Rate'];
                return [
                  `${p.completionRate}% (${p.filed}/${p.total} Filed${
                    p.overdue > 0 ? `, ${p.overdue} Overdue` : ''
                  })`,
                  p.fullLabel,
                ];
              }}
              contentStyle={{
                backgroundColor: '#ffffff',
                borderColor: '#e7e5e4',
                borderRadius: '0.5rem',
                fontSize: '12px',
                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.08)',
              }}
            />
            <Line
              type="monotone"
              dataKey="completionRate"
              name="Completion Rate"
              stroke="#0f2145"
              strokeWidth={3}
              dot={{ r: 5, fill: '#d4af37', stroke: '#0f2145', strokeWidth: 2 }}
              activeDot={{ r: 7, fill: '#0f2145', stroke: '#d4af37', strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Quarterly Breakdown Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {trendData.map((pt) => (
          <div
            key={pt.key}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0">
              <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{pt.fullLabel}</div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {pt.total > 0 ? `${pt.filed}/${pt.total} filed` : 'No returns'}
              </div>
            </div>
            <span
              className={`font-mono font-black text-sm tabular-nums ${
                pt.total === 0
                  ? 'text-slate-400 dark:text-slate-500'
                  : pt.completionRate === 100
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : pt.overdue > 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-[#0f2145] dark:text-[#f5d061]'
              }`}
            >
              {pt.completionRate}%
            </span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
        <span>
          4-Quarter Rollup: <strong className="text-slate-800 dark:text-slate-100">{totalFiled4Q}</strong> filed out of{' '}
          <strong className="text-slate-800 dark:text-slate-100">{totalScheduled4Q}</strong> scheduled returns.
          {totalScheduled4Q === 0 && ' Add quarterly filings to populate live completion history.'}
        </span>
        {onOpenOverview && (
          <button
            onClick={onOpenOverview}
            className="inline-flex items-center gap-1 font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
          >
            <span>Open Executive Overview</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
};
