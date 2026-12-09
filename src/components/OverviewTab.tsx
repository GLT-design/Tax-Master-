import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { AppState, FilingRecord, QuarterKey } from '../types';
import {
  FORMS,
  QK,
  qInfo,
  tdsDue,
  fmtD,
  ayOf,
  curQ,
  isOpen,
  isOverdue,
} from '../utils/tds';
import { buildQuarterlyDueDateAnalytics, QuarterDueAnalyticsPoint } from '../utils/tdsAnalytics';
import {
  BarChart3,
  Printer,
  PieChart as PieIcon,
  CircleDashed,
  CheckCircle2,
  ArrowRight,
  Users,
  CalendarClock,
  AlertTriangle,
} from 'lucide-react';
import { QuickActions } from './QuickActions';
import { ComplianceAnalyticsCard } from './ComplianceAnalyticsCard';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { getAuraCardProps } from '../utils/aura3d';

interface OverviewTabProps {
  state: AppState;
  onPrintTab: () => void;
  onNavigateToClientFilings?: (clientCode: string) => void;
  onAddFiling?: () => void;
  onAddDeductor?: () => void;
  onExportExcel?: () => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  state,
  onPrintTab,
  onNavigateToClientFilings,
  onAddFiling,
  onAddDeductor,
  onExportExcel,
}) => {
  const { deductors, records, ui } = state;
  const fy0 = parseInt(ui.fy, 10) || 2026;
  const currentCalendarQ = curQ();
  const [selectedChartQ, setSelectedChartQ] = useState<QuarterKey>(currentCalendarQ);
  const [hoveredAnalyticsQ, setHoveredAnalyticsQ] = useState<QuarterDueAnalyticsPoint | null>(null);
  const d3SvgRef = useRef<SVGSVGElement | null>(null);
  const [clientSort, setClientSort] = useState<'lowest' | 'highest' | 'code'>('lowest');
  const [clientStatusFilter, setClientStatusFilter] = useState<
    'all' | 'incomplete' | 'overdue' | 'complete'
  >('all');

  const dueDateAnalytics = useMemo(
    () =>
      buildQuarterlyDueDateAnalytics({
        records,
        fy: ui.fy,
        dueDateCalendar: state.dueDateCalendar,
        clientFilter: ui.client || undefined,
      }),
    [records, ui.fy, state.dueDateCalendar, ui.client]
  );

  useEffect(() => {
    const svgEl = d3SvgRef.current;
    if (!svgEl) return;

    const width = 680;
    const height = 270;
    const margin = { top: 34, right: 24, bottom: 48, left: 44 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3
      .scaleBand<string>()
      .domain(dueDateAnalytics.map((d) => d.quarter))
      .range([0, innerW])
      .padding(0.32);

    const maxTotal = Math.max(4, d3.max(dueDateAnalytics, (d) => d.total) || 4);
    const y = d3.scaleLinear().domain([0, maxTotal]).nice().range([innerH, 0]);

    // Horizontal gridlines
    g.append('g')
      .attr('class', 'd3-grid')
      .call(
        d3
          .axisLeft(y)
          .ticks(Math.min(6, maxTotal))
          .tickSize(-innerW)
          .tickFormat(() => '')
      )
      .call((grid) => grid.select('.domain').remove())
      .call((grid) =>
        grid
          .selectAll('line')
          .attr('stroke', '#e2e8f0')
          .attr('stroke-dasharray', '3 3')
      );

    // Approaching / Overdue Deadline backdrop highlight bands
    dueDateAnalytics.forEach((pt) => {
      if (pt.isApproaching || pt.isOverdueQuarter) {
        const bx = (x(pt.quarter) ?? 0) - 8;
        const bw = x.bandwidth() + 16;
        g.append('rect')
          .attr('x', bx)
          .attr('y', -18)
          .attr('width', bw)
          .attr('height', innerH + 22)
          .attr('rx', 8)
          .attr('fill', pt.isOverdueQuarter ? 'rgba(225, 29, 72, 0.07)' : 'rgba(217, 119, 6, 0.09)')
          .attr('stroke', pt.isOverdueQuarter ? '#f43f5e' : '#f59e0b')
          .attr('stroke-width', 1.25)
          .attr('stroke-dasharray', pt.isApproaching && !pt.isOverdueQuarter ? '4 2' : 'none');

        g.append('text')
          .attr('x', bx + bw / 2)
          .attr('y', -5)
          .attr('text-anchor', 'middle')
          .attr('font-size', '9.5px')
          .attr('font-weight', '700')
          .attr('fill', pt.isOverdueQuarter ? '#be123c' : '#b45309')
          .text(
            pt.isOverdueQuarter
              ? `${pt.overdueCount > 0 ? pt.overdueCount : 'Open'} Overdue`
              : pt.daysUntilDue === 0
              ? 'Due Today'
              : `Due in ${pt.daysUntilDue}d`
          );
      }
    });

    // Stacked distribution: Filed -> Prepared / In Prep -> Not Started
    const stackKeys = ['filed', 'preparedInPrep', 'notStarted'] as const;
    const colorMap: Record<(typeof stackKeys)[number], string> = {
      filed: '#15803d',
      preparedInPrep: '#d97706',
      notStarted: '#94a3b8',
    };

    const stackInput = dueDateAnalytics.map((d) => ({
      quarter: d.quarter,
      filed: d.filed,
      preparedInPrep: d.prepared + d.inPrep,
      notStarted: d.notStarted,
      meta: d,
    }));

    const series = d3
      .stack<(typeof stackInput)[number]>()
      .keys(stackKeys as unknown as string[])(stackInput);

    series.forEach((layer) => {
      const k = layer.key as (typeof stackKeys)[number];
      g.append('g')
        .attr('fill', colorMap[k])
        .selectAll('rect')
        .data(layer)
        .enter()
        .append('rect')
        .attr('x', (d) => x(d.data.quarter) ?? 0)
        .attr('y', (d) => y(d[1]))
        .attr('height', (d) => Math.max(0, y(d[0]) - y(d[1])))
        .attr('width', x.bandwidth())
        .attr('rx', 2)
        .style('cursor', 'pointer')
        .on('mouseenter', (_, d) => setHoveredAnalyticsQ(d.data.meta))
        .on('mouseleave', () => setHoveredAnalyticsQ(null))
        .on('click', (_, d) => setSelectedChartQ(d.data.quarter));
    });

    // Approaching / Overdue return markers above stacked bars
    dueDateAnalytics.forEach((pt) => {
      const cx = (x(pt.quarter) ?? 0) + x.bandwidth() / 2;
      const topY = y(pt.total) - 6;
      if (pt.total > 0) {
        g.append('text')
          .attr('x', cx)
          .attr('y', Math.max(8, topY))
          .attr('text-anchor', 'middle')
          .attr('font-size', '10px')
          .attr('font-weight', '700')
          .attr('fill', '#0f2145')
          .text(`${pt.total}`);
      }
    });

    // Axes
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(d3.axisBottom(x))
      .call((ax) => ax.select('.domain').attr('stroke', '#cbd5e1'))
      .call((ax) =>
        ax
          .selectAll('text')
          .attr('font-size', '11px')
          .attr('font-weight', '700')
          .attr('fill', '#0f172a')
      );

    // Due date sublabels beneath X axis ticks
    dueDateAnalytics.forEach((pt) => {
      const cx = (x(pt.quarter) ?? 0) + x.bandwidth() / 2;
      g.append('text')
        .attr('x', cx)
        .attr('y', innerH + 34)
        .attr('text-anchor', 'middle')
        .attr('font-size', '9.5px')
        .attr('font-family', 'ui-monospace, SFMono-Regular, monospace')
        .attr('fill', pt.isOverdueQuarter ? '#be123c' : pt.isApproaching ? '#b45309' : '#64748b')
        .text(`Due ${fmtD(pt.dueDate)}`);
    });

    g.append('g')
      .call(d3.axisLeft(y).ticks(Math.min(6, maxTotal)).tickFormat(d3.format('d')))
      .call((ax) => ax.select('.domain').attr('stroke', '#cbd5e1'))
      .call((ax) =>
        ax
          .selectAll('text')
          .attr('font-size', '10.5px')
          .attr('fill', '#475569')
      );
  }, [dueDateAnalytics]);

  // Filings for current FY and client filter
  const currentRecords = records.filter(
    (r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)
  );
  const currentClient = deductors.find((d) => d.code === ui.client);

  const filedCount = currentRecords.filter((r) => r.status === 'Filed').length;
  const pendingCount = currentRecords.filter(isOpen).length;
  const overdueCount = currentRecords.filter(isOverdue).length;

  const activeDeductors = deductors.filter(
    (d) => !ui.client || d.code === ui.client
  );

  // Chart data for selected quarter across ALL deductors
  const quarterRecords = records.filter(
    (r) => r.fy === ui.fy && r.q === selectedChartQ
  );

  const filedInQ = quarterRecords.filter((r) => r.status === 'Filed').length;
  const notStartedInQ = quarterRecords.filter((r) => r.status === 'Not Started').length;
  const inProgressInQ = quarterRecords.filter(
    (r) =>
      r.status === 'In Preparation' ||
      r.status === 'Prepared' ||
      r.status === 'Pending'
  ).length;
  const otherInQ = quarterRecords.filter(
    (r) => r.status === 'Rejected' || r.status === 'Not Applicable'
  ).length;

  const totalInQ = quarterRecords.length;
  const filedPercentage = totalInQ > 0 ? Math.round((filedInQ / totalInQ) * 100) : 0;
  const notStartedPercentage = totalInQ > 0 ? Math.round((notStartedInQ / totalInQ) * 100) : 0;

  // Donut chart status distribution data
  const statusDistributionData = [
    { name: 'Filed', value: filedInQ, color: '#15803d' }, // Darker Emerald for contrast
    { name: 'Not Started', value: notStartedInQ, color: '#94a3b8' }, // Slate
    { name: 'In Progress / Pending', value: inProgressInQ, color: '#b45309' }, // Darker Amber
  ].filter((item) => item.value > 0);

  // Form-wise breakdown for the selected quarter
  const formStatusData = FORMS.map((fm) => {
    const fRecords = quarterRecords.filter((r) => r.form === fm.f);
    const filed = fRecords.filter((r) => r.status === 'Filed').length;
    const notStarted = fRecords.filter((r) => r.status === 'Not Started').length;
    const inProgress = fRecords.filter(
      (r) =>
        r.status === 'In Preparation' ||
        r.status === 'Prepared' ||
        r.status === 'Pending'
    ).length;

    return {
      name: fm.f.split(' ')[0], // e.g. 138, 140, 144, 143
      fullName: fm.f,
      Filed: filed,
      'Not Started': notStarted,
      'In Progress': inProgress,
      Total: fRecords.length,
    };
  });

  // Per-client completion summary for the entire current Financial Year
  const fyAllRecords = records.filter((r) => r.fy === ui.fy);
  const clientCompletionStats = deductors.map((d) => {
    const clientRecs = fyAllRecords.filter((r) => r.code === d.code);
    const applicableRecs = clientRecs.filter((r) => r.status !== 'Not Applicable');
    const total = applicableRecs.length;
    const filed = applicableRecs.filter((r) => r.status === 'Filed').length;
    const overdue = applicableRecs.filter(isOverdue).length;
    const inProgress = applicableRecs.filter(
      (r) =>
        !isOverdue(r) &&
        (r.status === 'In Preparation' ||
          r.status === 'Prepared' ||
          r.status === 'Pending')
    ).length;
    const notStarted = Math.max(0, total - filed - overdue - inProgress);
    const completionPct = total > 0 ? Math.round((filed / total) * 100) : 0;

    let statusLabel = 'Not Scheduled';
    if (total > 0) {
      if (completionPct === 100) statusLabel = '100% Complete';
      else if (overdue > 0) statusLabel = `${overdue} Overdue`;
      else if (completionPct >= 50) statusLabel = 'On Track';
      else statusLabel = 'Needs Action';
    }

    return {
      code: d.code,
      name: d.name || d.short || d.code,
      tan: d.tan,
      total,
      filed,
      overdue,
      inProgress,
      notStarted,
      completionPct,
      statusLabel,
    };
  });

  const totalScheduledAllClients = clientCompletionStats.reduce((s, c) => s + c.total, 0);
  const totalFiledAllClients = clientCompletionStats.reduce((s, c) => s + c.filed, 0);
  const overallCompletionPct =
    totalScheduledAllClients > 0
      ? Math.round((totalFiledAllClients / totalScheduledAllClients) * 100)
      : 0;
  const fullCompleteClientCount = clientCompletionStats.filter(
    (c) => c.total > 0 && c.completionPct === 100
  ).length;
  const overdueClientCount = clientCompletionStats.filter((c) => c.overdue > 0).length;

  const visibleClientCompletion = clientCompletionStats
    .filter((c) => {
      if (ui.client && c.code !== ui.client) return false;
      if (clientStatusFilter === 'incomplete') return c.total === 0 || c.completionPct < 100;
      if (clientStatusFilter === 'overdue') return c.overdue > 0;
      if (clientStatusFilter === 'complete') return c.total > 0 && c.completionPct === 100;
      return true;
    })
    .sort((a, b) => {
      if (clientSort === 'lowest') {
        return a.completionPct - b.completionPct || b.overdue - a.overdue || a.code.localeCompare(b.code);
      }
      if (clientSort === 'highest') {
        return b.completionPct - a.completionPct || a.code.localeCompare(b.code);
      }
      return a.code.localeCompare(b.code);
    });

  const clientBarData = visibleClientCompletion.slice(0, 12).map((c) => ({
    name: c.code,
    fullName: c.name,
    Completion: c.completionPct,
    Filed: c.filed,
    Total: c.total,
    Overdue: c.overdue,
    fillColor:
      c.total === 0
        ? '#94a3b8'
        : c.completionPct === 100
        ? '#15803d'
        : c.overdue > 0 || c.completionPct < 50
        ? '#be123c'
        : '#d4af37',
  }));

  const renderCell = (rs: FilingRecord[]) => {
    if (rs.length === 0) {
      return (
        <td className="p-2.5 text-center text-slate-400 font-mono bg-slate-50 border border-slate-200">
          —
        </td>
      );
    }

    const filed = rs.filter((r) => r.status === 'Filed').length;
    const od = rs.filter(isOverdue).length;
    const isAllFiled = filed === rs.length;

    let cellColor = 'bg-amber-100/70 text-amber-900 border-amber-200';
    if (isAllFiled) {
      cellColor = 'bg-emerald-100/70 text-emerald-900 border-emerald-200';
    } else if (od > 0) {
      cellColor = 'bg-slate-100 dark:bg-slate-800 text-rose-900 border-slate-200 dark:border-slate-700';
    }

    return (
      <td
        className={`p-2.5 text-center font-bold text-xs border ${cellColor}`}
      >
        <div>
          {filed} / {rs.length}
        </div>
        {od > 0 && (
          <div className="text-[10px] text-rose-700 font-semibold mt-0.5">
            {od} overdue
          </div>
        )}
      </td>
    );
  };

  return (
    <div className="space-y-6 aura-stage">
      {/* Overview header — Deep Rose Burgundy (#963D59) TDS & TCS Suite Identity */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] dark:border-slate-800 border-l-4 border-l-[#963D59] p-4 shadow-xs flex flex-wrap items-center justify-between gap-4"
      >
        <div className="aura-card-content">
          <h2 className="text-base sm:text-lg font-black text-[#963D59] dark:text-[#D58A9E] m-0">
            TDS &amp; TCS Annual Compliance Overview · FY {ui.fy}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            AY {ayOf(ui.fy)} · Tax Year: <strong>{ui.ty}</strong> · Forms 138 (24Q), 140 (26Q), 144 (27Q), 143 (27EQ) · Target:{' '}
            <strong>
              {currentClient
                ? `${currentClient.code} - ${currentClient.name}`
                : 'All Deductors'}
            </strong>
          </p>
        </div>

        {/* Small KPI badges & Print button */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-[#F4F7FC] border border-[#DCE3EC] text-center">
            <span className="text-[10px] text-slate-500 block uppercase font-bold">Total</span>
            <span className="font-bold text-[#102B60] text-sm">{currentRecords.length}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-center">
            <span className="text-[10px] text-emerald-700 block uppercase font-bold">Filed</span>
            <span className="font-bold text-emerald-800 text-sm">{filedCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-center">
            <span className="text-[10px] text-amber-700 block uppercase font-bold">Pending</span>
            <span className="font-bold text-amber-800 text-sm">{pendingCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#FBF2F5] border border-[#D58A9E]/50 text-center">
            <span className="text-[10px] text-[#963D59] block uppercase font-bold">Overdue</span>
            <span className="font-bold text-[#963D59] text-sm">{overdueCount}</span>
          </div>

          <button
            onClick={onPrintTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#963D59] hover:bg-[#7B3048] text-white font-bold text-xs shadow-xs transition cursor-pointer ml-1"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Matrix</span>
          </button>
        </div>
      </div>

      {/* TDS / TCS Statutory Readiness Strip (Challan, Deductee PAN, FVU, TRACES & Notices) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-t-4 border-t-[#963D59]">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#963D59]">Challan &amp; FVU Batches</div>
          <div className="text-lg font-black font-mono text-[#18243A] mt-0.5">
            {(state.fvuRecords || []).filter((f) => (!ui.client || f.code === ui.client) && f.fy === ui.fy).length} FVU
          </div>
          <div className="text-[11px] text-slate-500">Challan reconciliation &amp; CSI/RPU check</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-t-4 border-t-[#D58A9E]">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#963D59]">Deductee PAN Check</div>
          <div className="text-lg font-black font-mono text-[#18243A] mt-0.5">
            {activeDeductors.filter((d) => (d.pan || '').length === 10).length} / {activeDeductors.length}
          </div>
          <div className="text-[11px] text-slate-500">Verified Deductor &amp; Deductee PANs</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-t-4 border-t-[#102B60]">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#102B60]">TRACES Certificates</div>
          <div className="text-lg font-black font-mono text-[#18243A] mt-0.5">
            {(state.tdsCertificates || []).filter((c) => (!ui.client || c.code === ui.client) && c.fy === ui.fy).length} Issued
          </div>
          <div className="text-[11px] text-slate-500">Form 16 / 16A / 27D / 27A status</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-t-4 border-t-[#963D59]">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#963D59]">Defaults &amp; Notices</div>
          <div className="text-lg font-black font-mono text-[#963D59] mt-0.5">
            {(state.notices || []).filter((n) => (!ui.client || n.code === ui.client) && n.status !== 'Resolved').length} Open
          </div>
          <div className="text-[11px] text-slate-500">200A / Late Fee 234E / Correction Watch</div>
        </div>
      </div>

      {/* Compliance Analytics: 4-Quarter Completion Rate Trend */}
      <ComplianceAnalyticsCard state={state} />

      {/* Due Date Analytics (D3 Quarterly Distribution & Approaching Deadlines) */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4"
      >
        <div className="aura-card-content flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <CalendarClock className="w-5 h-5 text-[#0f2145] dark:text-[#f5d061] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                Due Date Analytics · FY {ui.fy}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                D3 quarterly distribution of returns highlighting deadlines within 7 days and overdue statutory filings from Due Date Calendar.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#15803d]" /> Filed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#d97706]" /> Prepared / In Progress
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#94a3b8]" /> Not Started
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <span className="w-2.5 h-2.5 rounded-xs border border-amber-500 bg-amber-100" /> Approaching (&le;7d)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-8">
            <svg
              ref={d3SvgRef}
              role="img"
              aria-label="Due Date Analytics quarterly distribution chart"
              className="w-full h-auto max-h-[270px] bg-slate-50/50 dark:bg-slate-950/30 rounded-lg border border-slate-100 dark:border-slate-800"
            />
          </div>
          <div className="lg:col-span-4 space-y-2.5 text-xs">
            {hoveredAnalyticsQ ? (
              <div className="p-3.5 rounded-lg border border-[#0f2145]/30 bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
                <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                  {hoveredAnalyticsQ.quarter} · {hoveredAnalyticsQ.label}
                </div>
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  Due Date: <strong>{fmtD(hoveredAnalyticsQ.dueDate)}</strong> (
                  {hoveredAnalyticsQ.daysUntilDue < 0
                    ? `${Math.abs(hoveredAnalyticsQ.daysUntilDue)}d past`
                    : `${hoveredAnalyticsQ.daysUntilDue}d left`}
                  )
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums text-center">
                  <div className="p-1.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300">
                    <div className="text-[10px]">Filed</div>
                    <div className="font-bold">{hoveredAnalyticsQ.filed}</div>
                  </div>
                  <div className="p-1.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                    <div className="text-[10px]">Prep</div>
                    <div className="font-bold">{hoveredAnalyticsQ.prepared + hoveredAnalyticsQ.inPrep}</div>
                  </div>
                  <div className="p-1.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                    <div className="text-[10px]">Open</div>
                    <div className="font-bold">{hoveredAnalyticsQ.notStarted}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {dueDateAnalytics.map((pt) => {
                  const isAlert = pt.isApproaching || pt.isOverdueQuarter;
                  return (
                    <button
                      key={pt.quarter}
                      type="button"
                      onClick={() => setSelectedChartQ(pt.quarter)}
                      className={`w-full text-left p-2.5 rounded-lg border transition cursor-pointer flex items-center justify-between gap-2 ${
                        pt.isOverdueQuarter
                          ? 'border-rose-300 bg-rose-50/70 dark:bg-rose-950/20'
                          : pt.isApproaching
                          ? 'border-amber-300 bg-amber-50/70 dark:bg-amber-950/20'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <span>{pt.quarter}</span>
                          <span className="font-mono text-[10.5px] font-normal text-slate-500">
                            ({fmtD(pt.dueDate)})
                          </span>
                          {isAlert && (
                            <AlertTriangle
                              className={`w-3.5 h-3.5 ${
                                pt.isOverdueQuarter ? 'text-rose-600' : 'text-amber-600'
                              }`}
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {pt.filed}/{pt.total} Filed
                          {pt.dueSoonCount > 0 ? ` · ${pt.dueSoonCount} due within 7d` : ''}
                          {pt.overdueCount > 0 ? ` · ${pt.overdueCount} overdue` : ''}
                        </div>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          pt.isOverdueQuarter
                            ? 'text-rose-700 dark:text-rose-400'
                            : pt.isApproaching
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {pt.daysUntilDue < 0
                          ? `-${Math.abs(pt.daysUntilDue)}d`
                          : `${pt.daysUntilDue}d`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 0. HIGH-LEVEL VISUAL SUMMARY CARD: Completion Percentage per Client for Current FY */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-5"
      >
        <div className="aura-card-content flex flex-wrap items-start justify-between gap-4 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Users className="w-5 h-5 text-[#0f2145] dark:text-[#f5d061] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                Client-Wise Filing Completion Summary · FY {ui.fy}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Full-year completion percentage across all quarterly TDS/TCS returns (Q1–Q4) per client.
              </p>
            </div>
          </div>

          {/* Aggregate Rollup Metrics */}
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Overall FY Completion
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061]">
                {overallCompletionPct}%{' '}
                <span className="text-[11px] font-semibold text-slate-500">
                  ({totalFiledAllClients}/{totalScheduledAllClients})
                </span>
              </div>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block" />
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                100% Complete Clients
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-emerald-700">
                {fullCompleteClientCount}{' '}
                <span className="text-[11px] font-semibold text-slate-500">
                  of {deductors.length}
                </span>
              </div>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block" />
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                Clients w/ Overdue
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-rose-700">
                {overdueClientCount}
              </div>
            </div>
          </div>
        </div>

        {/* Filter & Sort Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Clients' },
                { id: 'incomplete', label: 'Incomplete (<100%)' },
                { id: 'overdue', label: 'With Overdue' },
                { id: 'complete', label: '100% Filed' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setClientStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  clientStatusFilter === f.id
                    ? 'bg-[#0f2145] text-white font-bold shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Sort by:</span>
            <select
              value={clientSort}
              onChange={(e) => setClientSort(e.target.value as any)}
              className="bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="lowest">Lowest Completion First</option>
              <option value="highest">Highest Completion First</option>
              <option value="code">Client Code (A–Z)</option>
            </select>
          </div>
        </div>

        {deductors.length === 0 ? (
          <div className="py-10 text-center text-slate-500 text-xs">
            No clients/deductors added yet. Add deductors to view per-client completion analytics.
          </div>
        ) : visibleClientCompletion.length === 0 ? (
          <div className="py-8 text-center text-slate-500 text-xs space-y-1.5">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <p className="font-semibold text-slate-700">
              No clients match the selected completion filter.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Visual Completion Bar Chart */}
            <div className="lg:col-span-5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                  Completion Rate by Client (%)
                </span>
                <span className="text-[11px] font-normal text-slate-500">
                  Showing {clientBarData.length} of {visibleClientCompletion.length}
                </span>
              </div>

              <div
                className="w-full"
                style={{ height: Math.max(220, clientBarData.length * 34 + 30) }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={clientBarData}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 5, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 11, fill: '#57534e' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={56}
                      tick={{ fontSize: 11, fontWeight: 700, fill: '#292524' }}
                    />
                    <Tooltip
                      formatter={(_val: any, _name: any, props: any) => {
                        const p = props?.payload;
                        if (!p) return ['0%', 'Completion'];
                        return [
                          `${p.Completion}% (${p.Filed}/${p.Total} Filed${
                            p.Overdue > 0 ? `, ${p.Overdue} Overdue` : ''
                          })`,
                          p.fullName,
                        ];
                      }}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e7e5e4',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Completion" radius={[0, 4, 4, 0]} barSize={18}>
                      {clientBarData.map((entry, idx) => (
                        <Cell key={`c-bar-${idx}`} fill={entry.fillColor} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Right: Detailed Per-Client Segmented Progress List */}
            <div className="lg:col-span-7 divide-y divide-slate-200 pr-1">
              {visibleClientCompletion.map((c) => {
                const filedW = c.total > 0 ? (c.filed / c.total) * 100 : 0;
                const progressW = c.total > 0 ? (c.inProgress / c.total) * 100 : 0;
                const overdueW = c.total > 0 ? (c.overdue / c.total) * 100 : 0;

                return (
                  <div
                    key={c.code}
                    className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-xs text-[#0f2145] dark:text-[#f5d061] mr-1.5">
                            {c.code}
                          </span>
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {c.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400 ml-2">
                            {c.tan || 'No TAN'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-bold ${
                              c.total === 0
                                ? 'text-slate-400'
                                : c.completionPct === 100
                                ? 'text-emerald-700'
                                : c.overdue > 0
                                ? 'text-rose-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {c.statusLabel}
                          </span>
                          <span className="font-mono tabular-nums font-black text-sm text-slate-900">
                            {c.completionPct}%
                          </span>
                        </div>
                      </div>

                      {/* Segmented FY Progress Track */}
                      <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden flex">
                        {filedW > 0 && (
                          <div
                            className="bg-emerald-700 h-full"
                            style={{ width: `${filedW}%` }}
                            title={`Filed: ${c.filed}`}
                          />
                        )}
                        {progressW > 0 && (
                          <div
                            className="bg-[#d4af37] h-full"
                            style={{ width: `${progressW}%` }}
                            title={`In Progress / Prepared: ${c.inProgress}`}
                          />
                        )}
                        {overdueW > 0 && (
                          <div
                            className="bg-rose-600 h-full"
                            style={{ width: `${overdueW}%` }}
                            title={`Overdue: ${c.overdue}`}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>
                          Filed: <strong className="text-emerald-800">{c.filed}</strong> / {c.total}
                          {c.inProgress > 0 && ` · In Progress: ${c.inProgress}`}
                          {c.overdue > 0 && ` · Overdue: ${c.overdue}`}
                          {c.notStarted > 0 && ` · Not Started: ${c.notStarted}`}
                        </span>

                        {onNavigateToClientFilings && (
                          <button
                            onClick={() => onNavigateToClientFilings(c.code)}
                            className="font-sans text-[#0f2145] hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>View Filings</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 1. VISUAL SUMMARY CHART: Status Distribution (Filed vs Not Started) */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <PieIcon className="w-5 h-5 text-[#0f2145] dark:text-[#f5d061]" />
            <div>
              <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                Status Distribution Chart · {selectedChartQ} Across All Deductors
              </h3>
              <p className="text-[11px] text-slate-500">
                Visualizing Filed vs Not Started and In Progress compliance status.
              </p>
            </div>
          </div>

          {/* Quarter Switcher for the Chart */}
          <div className="flex items-center gap-1.5 text-xs bg-slate-100 p-1 rounded-lg">
            <span className="text-[11px] font-semibold text-slate-500 pl-2">
              Quarter:
            </span>
            {QK.map((q) => (
              <button
                key={q}
                onClick={() => setSelectedChartQ(q)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                  selectedChartQ === q
                    ? 'bg-[#0f2145] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Chart Content Area */}
        {totalInQ > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Donut Chart */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center">
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDistributionData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={3}
                    >
                      {statusDistributionData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        `${val} Return(s) (${Math.round((Number(val) / totalInQ) * 100)}%)`,
                        name,
                      ]}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={36}
                      iconType="circle"
                      wrapperStyle={{ fontSize: '11px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Rate Badges */}
              <div className="grid grid-cols-2 gap-3 w-full max-w-xs mt-1 text-center">
                <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] text-emerald-700 font-bold uppercase">
                    Filed Rate
                  </div>
                  <div className="text-lg font-black text-emerald-800">
                    {filedPercentage}%
                  </div>
                  <div className="text-[10px] text-emerald-600 font-medium">
                    {filedInQ} of {totalInQ} Filed
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-slate-100 border border-slate-200">
                  <div className="text-[10px] text-slate-600 font-bold uppercase">
                    Not Started
                  </div>
                  <div className="text-lg font-black text-slate-700">
                    {notStartedPercentage}%
                  </div>
                  <div className="text-[10px] text-slate-500 font-medium">
                    {notStartedInQ} of {totalInQ} Pending
                  </div>
                </div>
              </div>
            </div>

            {/* Comparative Bar Chart: Filed vs Not Started by Form */}
            <div className="lg:col-span-7 space-y-2">
              <div className="text-xs font-bold text-slate-700 flex items-center justify-between pb-1">
                <span>Form-Wise Status Breakdown ({selectedChartQ})</span>
                <span className="text-[11px] text-slate-400 font-normal">
                  Total Returns in {selectedChartQ}: {totalInQ}
                </span>
              </div>

              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={formStatusData}
                    margin={{ top: 15, right: 15, left: -10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) => [`${val} returns`, name]}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="Filed" fill="#15803d" radius={[4, 4, 0, 0]} />
                    <Bar
                      dataKey="Not Started"
                      fill="#94a3b8"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="In Progress"
                      fill="#b45309"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="text-[11px] text-slate-500 italic pt-1">
                Bar height compares the number of returns Filed (green) versus Not Started (gray) for each TDS/TCS form in {selectedChartQ}.
              </div>
            </div>
          </div>
        ) : (
          <div className="py-12 text-center text-slate-400 text-xs space-y-2">
            <CircleDashed className="w-8 h-8 mx-auto text-slate-300 animate-spin" />
            <p className="font-medium text-slate-600">
              No filing records scheduled for {selectedChartQ} in FY {ui.fy}.
            </p>
            <p className="text-[11px] text-slate-400">
              Add returns in the "Filing Information" tab to view live status distribution charts.
            </p>
          </div>
        )}
      </div>

      {/* 2. Form-wise breakdown table */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3"
      >
        <h3 className="aura-card-content text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-2 border-b border-slate-200 dark:border-slate-800">
          Form-wise Quarterly Compliance
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse border border-slate-300 rounded-lg overflow-hidden">
            <thead className="bg-[#0f2145] text-white text-[11px] font-semibold">
              <tr>
                <th className="p-3 border border-rose-900/40">Form &amp; Category</th>
                {QK.map((q) => (
                  <th
                    key={q}
                    className="p-3 border border-rose-900/40 text-center min-w-[100px]"
                  >
                    <div>{qInfo(q, fy0).name}</div>
                    <div className="text-[10px] font-normal opacity-80 font-mono">
                      Due: {fmtD(tdsDue(q, fy0, '140 (26Q)'))}
                    </div>
                  </th>
                ))}
                <th className="p-3 border border-rose-900/40 text-center bg-[#6a0c20]">
                  Full FY Total
                </th>
              </tr>
            </thead>
            <tbody>
              {FORMS.map((fm) => {
                const formRecords = currentRecords.filter(
                  (r) => r.form === fm.f
                );

                return (
                  <tr key={fm.f} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="p-2.5 border border-slate-300">
                      <div className="font-bold text-slate-900">{fm.f}</div>
                      <div className="text-[11px] text-slate-500">{fm.d}</div>
                    </td>

                    {QK.map((q) => {
                      const qrs = formRecords.filter((r) => r.q === q);
                      return (
                        <React.Fragment key={q}>
                          {renderCell(qrs)}
                        </React.Fragment>
                      );
                    })}

                    {renderCell(formRecords)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Deductor-wise breakdown table */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3"
      >
        <h3 className="aura-card-content text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-2 border-b border-slate-200 dark:border-slate-800">
          Deductor-wise Quarterly Compliance
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse border border-slate-300 rounded-lg overflow-hidden">
            <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
              <tr>
                <th className="p-3 border border-rose-900/40 min-w-[200px]">
                  Deductor Entity
                </th>
                {QK.map((q) => (
                  <th
                    key={q}
                    className="p-3 border border-rose-900/40 text-center min-w-[100px]"
                  >
                    <div>{qInfo(q, fy0).name}</div>
                    <div className="text-[10px] font-normal opacity-80 font-mono">
                      Due: {fmtD(tdsDue(q, fy0, '140 (26Q)'))}
                    </div>
                  </th>
                ))}
                <th className="p-3 border border-rose-900/40 text-center bg-[#6a0c20]">
                  Full FY Total
                </th>
              </tr>
            </thead>
            <tbody>
              {activeDeductors.map((d) => {
                const dRecords = currentRecords.filter((r) => r.code === d.code);

                return (
                  <tr key={d.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="p-2.5 border border-slate-300">
                      <div className="font-bold text-slate-900">
                        {d.code} {d.short && `· ${d.short}`}
                      </div>
                      <div className="text-slate-700">{d.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {d.tan || '—'}
                      </div>
                    </td>

                    {QK.map((q) => {
                      const qrs = dRecords.filter((r) => r.q === q);
                      return (
                        <React.Fragment key={q}>
                          {renderCell(qrs)}
                        </React.Fragment>
                      );
                    })}

                    {renderCell(dRecords)}
                  </tr>
                );
              })}

              {activeDeductors.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    No deductors found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Quick Actions FAB */}
      {onAddFiling && onAddDeductor && onExportExcel && (
        <QuickActions
          onAddFiling={onAddFiling}
          onAddDeductor={onAddDeductor}
          onGenerateReport={onExportExcel}
        />
      )}
    </div>
  );
};
