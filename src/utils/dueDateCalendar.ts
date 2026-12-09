/**
 * Statutory Compliance Due Date Calendar Engine
 * Covers GST Portal (gst.gov.in), Income Tax Portal (incometax.gov.in / incometaxindia.gov.in),
 * TDS/TCS Rules 31A/31AA & Tax Audit Deadlines with Non-Destructive Extension Audit Trail.
 */

import { DueDateCalendarItem, DueDateExtensionLog, FilingStatus, QuarterKey } from '../types';
import { diff, fmtD, formOf, tdsDue, todayISO, tyOf, uid } from './tds';

export const PORTAL_URLS = {
  GST: 'https://www.gst.gov.in/',
  INCOME_TAX: 'https://www.incometax.gov.in/',
  IT_INDIA_LAWS: 'https://www.incometaxindia.gov.in/',
  TRACES: 'https://www.tdscpc.gov.in/',
} as const;

export function buildDefaultDueDateCalendar(fy: string): DueDateCalendarItem[] {
  const y0 = parseInt(fy, 10) || 2026;
  const y1 = y0 + 1;
  const ay = `${y1}-${String(y1 + 1).slice(-2)}`;
  const ty = tyOf(fy);

  return [
    // GST Returns (gst.gov.in)
    {
      id: `gst-gstr1-m-${fy}`,
      suite: 'GST',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Monthly',
      returnType: 'GSTR-1',
      clientApplicability: 'Regular Monthly Taxpayers',
      statutoryDueDate: `${y0}-05-11`,
      extendedDueDate: '',
      notificationRef: 'CGST Rule 59(1) · 11th of succeeding month',
      sourceUrl: PORTAL_URLS.GST,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `gst-gstr3b-m-${fy}`,
      suite: 'GST',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Monthly',
      returnType: 'GSTR-3B',
      clientApplicability: 'Regular Monthly Taxpayers',
      statutoryDueDate: `${y0}-05-20`,
      extendedDueDate: '',
      notificationRef: 'CGST Rule 61(5) · 20th of succeeding month',
      sourceUrl: PORTAL_URLS.GST,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `gst-cmp08-q1-${fy}`,
      suite: 'GST',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Q1 (Apr-Jun)',
      returnType: 'CMP-08',
      clientApplicability: 'Composition Scheme Dealers (Sec 10)',
      statutoryDueDate: `${y0}-07-18`,
      extendedDueDate: '',
      notificationRef: 'CGST Rule 62(1) · 18th following quarter',
      sourceUrl: PORTAL_URLS.GST,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `gst-gstr9-${fy}`,
      suite: 'GST',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Annual',
      returnType: 'GSTR-9 / GSTR-9C',
      clientApplicability: 'Annual Return (> Rs. 2 Cr / Recon > Rs. 5 Cr)',
      statutoryDueDate: `${y1}-12-31`,
      extendedDueDate: '',
      notificationRef: 'Sec 44 CGST Act · 31st Dec of subsequent FY',
      sourceUrl: PORTAL_URLS.GST,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    // TDS / TCS (incometax.gov.in)
    {
      id: `tds-q1-${fy}`,
      suite: 'TDS/TCS',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Q1 (Apr-Jun)',
      returnType: 'Forms 24Q / 26Q / 27Q',
      clientApplicability: 'All TDS Deductors',
      statutoryDueDate: `${y0}-07-31`,
      extendedDueDate: '',
      notificationRef: 'Rule 31A(2) · 31st July',
      sourceUrl: PORTAL_URLS.INCOME_TAX,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `tcs-q1-${fy}`,
      suite: 'TDS/TCS',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Q1 (Apr-Jun)',
      returnType: 'Form 27EQ (TCS)',
      clientApplicability: 'All TCS Collectors',
      statutoryDueDate: `${y0}-07-15`,
      extendedDueDate: '',
      notificationRef: 'Rule 31AA(2) · 15th July',
      sourceUrl: PORTAL_URLS.INCOME_TAX,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `tds-q2-${fy}`,
      suite: 'TDS/TCS',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Q2 (Jul-Sep)',
      returnType: 'Forms 24Q / 26Q / 27Q',
      clientApplicability: 'All TDS Deductors',
      statutoryDueDate: `${y0}-10-31`,
      extendedDueDate: '',
      notificationRef: 'Rule 31A(2) · 31st October',
      sourceUrl: PORTAL_URLS.INCOME_TAX,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `tds-q3-${fy}`,
      suite: 'TDS/TCS',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Q3 (Oct-Dec)',
      returnType: 'Forms 24Q / 26Q / 27Q',
      clientApplicability: 'All TDS Deductors',
      statutoryDueDate: `${y1}-01-31`,
      extendedDueDate: '',
      notificationRef: 'Rule 31A(2) · 31st January',
      sourceUrl: PORTAL_URLS.INCOME_TAX,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `tds-q4-${fy}`,
      suite: 'TDS/TCS',
      fy,
      ay,
      ty,
      quarterOrPeriod: 'Q4 (Jan-Mar)',
      returnType: 'Forms 24Q / 26Q / 27Q',
      clientApplicability: 'All TDS Deductors',
      statutoryDueDate: `${y1}-05-31`,
      extendedDueDate: '',
      notificationRef: 'Rule 31A(2) · 31st May',
      sourceUrl: PORTAL_URLS.INCOME_TAX,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    // Income Tax & Audit (incometax.gov.in / incometaxindia.gov.in)
    {
      id: `it-nonaudit-${fy}`,
      suite: 'Income Tax',
      fy,
      ay,
      ty,
      quarterOrPeriod: `AY ${ay}`,
      returnType: 'ITR-1 / ITR-2 / ITR-3 / ITR-4 (Non-Audit)',
      clientApplicability: 'Individuals / HUF / Firms not subject to Audit',
      statutoryDueDate: `${y1}-07-31`,
      extendedDueDate: '',
      notificationRef: y0 >= 2026 ? 'IT Act 2025 Original Return Due Date' : 'Sec 139(1) IT Act 1961',
      sourceUrl: PORTAL_URLS.IT_INDIA_LAWS,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `it-audit-3cd-${fy}`,
      suite: 'Tax Audit',
      fy,
      ay,
      ty,
      quarterOrPeriod: `AY ${ay}`,
      returnType: 'Form 3CA/3CB-3CD (Tax Audit Report)',
      clientApplicability: 'Assessees liable to Tax Audit u/s 44AB',
      statutoryDueDate: `${y1}-09-30`,
      extendedDueDate: '',
      notificationRef: 'Sec 44AB / Explanation (ii) · 30th Sep',
      sourceUrl: PORTAL_URLS.IT_INDIA_LAWS,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `it-audit-itr-${fy}`,
      suite: 'Income Tax',
      fy,
      ay,
      ty,
      quarterOrPeriod: `AY ${ay}`,
      returnType: 'ITR-3 / ITR-5 / ITR-6 (Audit Cases)',
      clientApplicability: 'Companies & Tax Audit Assessees',
      statutoryDueDate: `${y1}-10-31`,
      extendedDueDate: '',
      notificationRef: 'Sec 139(1) Explanation 2(a) · 31st Oct',
      sourceUrl: PORTAL_URLS.IT_INDIA_LAWS,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
    {
      id: `it-advtax-q4-${fy}`,
      suite: 'Income Tax',
      fy,
      ay,
      ty,
      quarterOrPeriod: '4th Instalment (100%)',
      returnType: 'Advance Tax Final Instalment',
      clientApplicability: 'All Assessees with Tax Liability >= Rs. 10,000',
      statutoryDueDate: `${y1}-03-15`,
      extendedDueDate: '',
      notificationRef: 'Sec 211 · 15th March',
      sourceUrl: PORTAL_URLS.INCOME_TAX,
      effectiveDate: `${y0}-04-01`,
      extensionHistory: [],
    },
  ];
}

/**
 * Updates extendedDueDate WITHOUT overwriting statutoryDueDate, logging full audit trail.
 */
export function applyDueDateExtension(
  item: DueDateCalendarItem,
  params: {
    newExtendedDate: string;
    notificationRef: string;
    sourceUrl?: string;
    remarks?: string;
  }
): DueDateCalendarItem {
  const prevEffective = item.extendedDueDate || item.statutoryDueDate;
  const log: DueDateExtensionLog = {
    id: uid(),
    changedAt: new Date().toISOString(),
    previousDate: prevEffective,
    newExtendedDate: params.newExtendedDate,
    notificationRef: params.notificationRef.trim() || 'CBDT / CBIC Notification',
    sourceUrl: params.sourceUrl || item.sourceUrl,
    remarks: params.remarks || '',
  };
  return {
    ...item,
    extendedDueDate: params.newExtendedDate,
    notificationRef: params.notificationRef.trim() || item.notificationRef,
    sourceUrl: params.sourceUrl || item.sourceUrl,
    extensionHistory: [log, ...(item.extensionHistory || [])],
  };
}

export function getEffectiveCalendarDate(item: DueDateCalendarItem): string {
  return item.extendedDueDate || item.statutoryDueDate;
}

export function findMatchingTdsCalendarItem(
  dueDateCalendar: DueDateCalendarItem[] | undefined,
  opts: { fy: string; quarter: QuarterKey; form?: string }
): DueDateCalendarItem | null {
  const items = (dueDateCalendar || []).filter((item) => {
    const normalizedSuite = String(item.suite || '').replace(/\s+/g, '').toUpperCase();
    const matchesSuite = normalizedSuite.includes('TDS');
    const matchesFy = item.fy === opts.fy;
    const matchesQ = String(item.quarterOrPeriod || '')
      .trim()
      .toUpperCase()
      .startsWith(opts.quarter.toUpperCase());
    return matchesSuite && matchesFy && matchesQ;
  });

  if (items.length === 0) return null;

  const isTcs = Boolean(opts.form && (formOf(opts.form).tcs || /27EQ|TCS/i.test(opts.form)));
  if (isTcs) {
    return (
      items.find(
        (item) =>
          item.id.toLowerCase().startsWith('tcs-') ||
          /27EQ|TCS/i.test(item.returnType || '')
      ) || null
    );
  }

  const shortForm = opts.form ? formOf(opts.form).f.toUpperCase() : '';
  const tdsOnly = items.filter(
    (item) =>
      !item.id.toLowerCase().startsWith('tcs-') &&
      !/27EQ|TCS/i.test(item.returnType || '')
  );
  if (tdsOnly.length === 0) return null;

  if (shortForm) {
    const exactForm = tdsOnly.find((item) =>
      String(item.returnType || '').toUpperCase().includes(shortForm)
    );
    if (exactForm) return exactForm;
  }

  return tdsOnly[0] || null;
}

export type FilingDueWarningLevel = 'none' | 'due_soon' | 'due_today' | 'overdue';

export interface FilingDueDateWarning {
  level: FilingDueWarningLevel;
  effectiveDueDate: string;
  statutoryDueDate: string;
  extendedDueDate: string;
  isExtended: boolean;
  isCustomDue: boolean;
  daysUntilDue: number;
  calendarItem: DueDateCalendarItem | null;
  notificationRef: string;
  sourceUrl: string;
  title: string;
  message: string;
}

/**
 * Evaluates whether a TDS/TCS filing's due date (sourced from dueDateCalendar state
 * with fallback to Rule 31A/31AA statutory calculation) has passed or falls within
 * the next 7 days (configurable).
 */
export function evaluateFilingDueDateWarning(opts: {
  dueDateCalendar?: DueDateCalendarItem[];
  fy: string;
  quarter: QuarterKey;
  form?: string;
  recordDue?: string;
  dueCustom?: boolean;
  status?: FilingStatus | string;
  today?: string;
  warningWindowDays?: number;
}): FilingDueDateWarning {
  const referenceToday = opts.today || todayISO();
  const windowDays = typeof opts.warningWindowDays === 'number' ? opts.warningWindowDays : 7;
  const fy0 = parseInt(opts.fy, 10) || 2026;

  const calendarItem = findMatchingTdsCalendarItem(opts.dueDateCalendar, {
    fy: opts.fy,
    quarter: opts.quarter,
    form: opts.form,
  });

  const calendarEffectiveDate = calendarItem ? getEffectiveCalendarDate(calendarItem) : '';
  const statutoryFallback = calendarItem?.statutoryDueDate || tdsDue(opts.quarter, fy0, opts.form);
  const isCustomDue = Boolean(opts.dueCustom && opts.recordDue);
  const effectiveDueDate = isCustomDue
    ? opts.recordDue || ''
    : calendarEffectiveDate || opts.recordDue || statutoryFallback;

  const extendedDueDate = calendarItem?.extendedDueDate || '';
  const isExtended = Boolean(
    extendedDueDate &&
      calendarItem?.statutoryDueDate &&
      extendedDueDate !== calendarItem.statutoryDueDate
  );

  const notificationRef =
    calendarItem?.notificationRef ||
    (opts.form && formOf(opts.form).tcs ? 'Rule 31AA (TCS)' : 'Rule 31A (TDS)');
  const sourceUrl = calendarItem?.sourceUrl || PORTAL_URLS.INCOME_TAX;

  const isClosed = opts.status === 'Filed' || opts.status === 'Not Applicable';
  if (!effectiveDueDate || isClosed) {
    return {
      level: 'none',
      effectiveDueDate,
      statutoryDueDate: statutoryFallback,
      extendedDueDate,
      isExtended,
      isCustomDue,
      daysUntilDue: effectiveDueDate ? diff(effectiveDueDate, referenceToday) : 0,
      calendarItem,
      notificationRef,
      sourceUrl,
      title: '',
      message: '',
    };
  }

  const daysUntilDue = diff(effectiveDueDate, referenceToday);
  const sourceLabel = isCustomDue
    ? 'Custom filing due date'
    : calendarItem
    ? isExtended
      ? `Extended Due Date Calendar deadline (${notificationRef})`
      : `Due Date Calendar (${notificationRef})`
    : `Statutory deadline (${notificationRef})`;

  if (daysUntilDue < 0) {
    const overdueDays = Math.abs(daysUntilDue);
    return {
      level: 'overdue',
      effectiveDueDate,
      statutoryDueDate: statutoryFallback,
      extendedDueDate,
      isExtended,
      isCustomDue,
      daysUntilDue,
      calendarItem,
      notificationRef,
      sourceUrl,
      title: `Due Date Passed (${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} overdue)`,
      message: `${sourceLabel} expired on ${fmtD(effectiveDueDate)}. Late filing attracts mandatory fee u/s 234E (₹200/day) and potential penalty risk until submitted.`,
    };
  }

  if (daysUntilDue === 0) {
    return {
      level: 'due_today',
      effectiveDueDate,
      statutoryDueDate: statutoryFallback,
      extendedDueDate,
      isExtended,
      isCustomDue,
      daysUntilDue: 0,
      calendarItem,
      notificationRef,
      sourceUrl,
      title: 'Due Today — Final Day for Filing',
      message: `${sourceLabel} falls due today (${fmtD(effectiveDueDate)}). Complete FVU validation and portal submission today to avoid Sec 234E late fees.`,
    };
  }

  if (daysUntilDue <= windowDays) {
    return {
      level: 'due_soon',
      effectiveDueDate,
      statutoryDueDate: statutoryFallback,
      extendedDueDate,
      isExtended,
      isCustomDue,
      daysUntilDue,
      calendarItem,
      notificationRef,
      sourceUrl,
      title: `Due Within Next ${windowDays} Days (${daysUntilDue} ${daysUntilDue === 1 ? 'day' : 'days'} remaining)`,
      message: `${sourceLabel} is due on ${fmtD(effectiveDueDate)}. Prioritize challan verification and return preparation before the deadline.`,
    };
  }

  return {
    level: 'none',
    effectiveDueDate,
    statutoryDueDate: statutoryFallback,
    extendedDueDate,
    isExtended,
    isCustomDue,
    daysUntilDue,
    calendarItem,
    notificationRef,
    sourceUrl,
    title: '',
    message: '',
  };
}

