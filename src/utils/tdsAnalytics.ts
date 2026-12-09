/**
 * Pure analytics aggregation utilities for TDS Overview Due Date Analytics (D3)
 * and Deductor Interactive Quarterly Filing Timeline.
 */

import { Deductor, DueDateCalendarItem, FilingRecord, QuarterKey } from '../types';
import { QK, diff, qInfo, tdsDue, todayISO } from './tds';
import { evaluateFilingDueDateWarning, findMatchingTdsCalendarItem, getEffectiveCalendarDate } from './dueDateCalendar';

export interface QuarterDueAnalyticsPoint {
  quarter: QuarterKey;
  label: string;
  dueDate: string;
  daysUntilDue: number;
  isApproaching: boolean; // Due today or within next 7 days with open returns (or upcoming quarter deadline)
  isOverdueQuarter: boolean;
  hasApproachingOpenFilings: boolean;
  filed: number;
  prepared: number;
  inPrep: number;
  notStarted: number;
  overdueCount: number;
  dueSoonCount: number;
  total: number;
}

export function buildQuarterlyDueDateAnalytics(params: {
  records: FilingRecord[];
  fy: string;
  dueDateCalendar?: DueDateCalendarItem[];
  clientFilter?: string;
  today?: string;
}): QuarterDueAnalyticsPoint[] {
  const today = params.today || todayISO();
  const fy0 = parseInt(params.fy, 10) || 2026;
  const scoped = (params.records || []).filter(
    (r) =>
      r.fy === params.fy &&
      r.status !== 'Not Applicable' &&
      (!params.clientFilter || r.code === params.clientFilter)
  );

  return QK.map((q) => {
    const qRecs = scoped.filter((r) => r.q === q);
    const calItem = findMatchingTdsCalendarItem(params.dueDateCalendar, {
      fy: params.fy,
      quarter: q,
      form: '140 (26Q)',
    });
    const dueDate = calItem ? getEffectiveCalendarDate(calItem) : tdsDue(q, fy0, '140 (26Q)');
    const daysUntilDue = diff(dueDate, today);

    let filed = 0;
    let prepared = 0;
    let inPrep = 0;
    let notStarted = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;

    qRecs.forEach((r) => {
      if (r.status === 'Filed') {
        filed++;
      } else {
        if (r.status === 'Prepared') prepared++;
        else if (r.status === 'Not Started') notStarted++;
        else inPrep++;

        const warning = evaluateFilingDueDateWarning({
          dueDateCalendar: params.dueDateCalendar,
          fy: params.fy,
          quarter: q,
          form: r.form,
          recordDue: r.due,
          dueCustom: r.dueCustom,
          status: r.status,
          today,
        });
        if (warning.level === 'overdue') overdueCount++;
        else if (warning.level === 'due_today' || warning.level === 'due_soon') dueSoonCount++;
      }
    });

    const isQuarterDueSoon = daysUntilDue >= 0 && daysUntilDue <= 7;
    const hasApproachingOpenFilings = dueSoonCount > 0 || (isQuarterDueSoon && qRecs.length - filed > 0);
    const isApproaching = isQuarterDueSoon || dueSoonCount > 0;
    const isOverdueQuarter = overdueCount > 0 || (daysUntilDue < 0 && qRecs.length - filed > 0);

    return {
      quarter: q,
      label: qInfo(q, fy0).name,
      dueDate,
      daysUntilDue,
      isApproaching,
      isOverdueQuarter,
      hasApproachingOpenFilings,
      filed,
      prepared,
      inPrep,
      notStarted,
      overdueCount,
      dueSoonCount,
      total: qRecs.length,
    };
  });
}

export type DeductorQuarterTimelineStatus =
  | 'Filed'
  | 'Prepared'
  | 'In Preparation'
  | 'Not Started'
  | 'Overdue'
  | 'No Filings';

export interface DeductorQuarterTimelineCell {
  quarter: QuarterKey;
  status: DeductorQuarterTimelineStatus;
  dueDate: string;
  daysUntilDue: number;
  isDueSoon: boolean;
  filedCount: number;
  preparedCount: number;
  notStartedCount: number;
  totalCount: number;
  records: FilingRecord[];
}

export interface DeductorTimelineRow {
  deductor: Deductor;
  quarters: DeductorQuarterTimelineCell[];
  filedTotal: number;
  scheduledTotal: number;
  completionPct: number;
}

export function buildDeductorQuarterlyTimeline(params: {
  deductors: Deductor[];
  records: FilingRecord[];
  fy: string;
  dueDateCalendar?: DueDateCalendarItem[];
  today?: string;
}): DeductorTimelineRow[] {
  const today = params.today || todayISO();
  const fy0 = parseInt(params.fy, 10) || 2026;
  const fyRecords = (params.records || []).filter(
    (r) => r.fy === params.fy && r.status !== 'Not Applicable'
  );

  return (params.deductors || []).map((deductor) => {
    const dRecs = fyRecords.filter((r) => r.code === deductor.code);
    let filedTotal = 0;
    let scheduledTotal = 0;

    const quarters: DeductorQuarterTimelineCell[] = QK.map((q) => {
      const qRecs = dRecs.filter((r) => r.q === q);
      const calItem = findMatchingTdsCalendarItem(params.dueDateCalendar, {
        fy: params.fy,
        quarter: q,
        form: '140 (26Q)',
      });
      const dueDate = calItem ? getEffectiveCalendarDate(calItem) : tdsDue(q, fy0, '140 (26Q)');
      const daysUntilDue = diff(dueDate, today);

      const filedCount = qRecs.filter((r) => r.status === 'Filed').length;
      const preparedCount = qRecs.filter((r) => r.status === 'Prepared').length;
      const notStartedCount = qRecs.filter((r) => r.status === 'Not Started').length;
      const totalCount = qRecs.length;

      filedTotal += filedCount;
      scheduledTotal += totalCount;

      let overdueAny = false;
      let dueSoonAny = false;
      qRecs.forEach((r) => {
        if (r.status !== 'Filed') {
          const w = evaluateFilingDueDateWarning({
            dueDateCalendar: params.dueDateCalendar,
            fy: params.fy,
            quarter: q,
            form: r.form,
            recordDue: r.due,
            dueCustom: r.dueCustom,
            status: r.status,
            today,
          });
          if (w.level === 'overdue') overdueAny = true;
          else if (w.level === 'due_today' || w.level === 'due_soon') dueSoonAny = true;
        }
      });

      let status: DeductorQuarterTimelineStatus = 'No Filings';
      if (totalCount > 0) {
        if (filedCount === totalCount) {
          status = 'Filed';
        } else if (overdueAny) {
          status = 'Overdue';
        } else if (preparedCount > 0 && notStartedCount === 0) {
          status = 'Prepared';
        } else if (notStartedCount === totalCount) {
          status = 'Not Started';
        } else if (preparedCount > 0) {
          status = 'Prepared';
        } else {
          status = 'In Preparation';
        }
      }

      return {
        quarter: q,
        status,
        dueDate,
        daysUntilDue,
        isDueSoon: dueSoonAny || (daysUntilDue >= 0 && daysUntilDue <= 7 && totalCount > filedCount),
        filedCount,
        preparedCount,
        notStartedCount,
        totalCount,
        records: qRecs,
      };
    });

    const completionPct = scheduledTotal > 0 ? Math.round((filedTotal / scheduledTotal) * 100) : 0;
    return {
      deductor,
      quarters,
      filedTotal,
      scheduledTotal,
      completionPct,
    };
  });
}
