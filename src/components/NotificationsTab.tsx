import React, { useState, useEffect, useMemo } from 'react';
import {
  AppState,
  AppUser,
  FilingRecord,
  Deductor,
  QuarterKey,
  NavTab,
  PracticeCommunicationEntry,
} from '../types';
import {
  fmtD,
  todayISO,
  diff,
  isOpen,
  formOf,
  dLabel,
} from '../utils/tds';
import { isAdminUser } from '../utils/accessGovernanceEngine';
import {
  Bell,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Printer,
  ArrowRight,
  ExternalLink,
  CalendarClock,
  Mail,
  Copy,
  Check,
  X,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Send,
} from 'lucide-react';

interface NotificationsTabProps {
  state: AppState;
  currentUser?: AppUser | null;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  onEditFiling: (record: FilingRecord) => void;
  onQuickMarkStatus: (recordId: string, status: 'Prepared' | 'Filed') => void;
  onNavigateToFiling: (
    q: QuarterKey,
    clientId?: string,
    form?: string,
    recordId?: string
  ) => void;
  onNavigateTab?: (tab: NavTab) => void;
  onPrintTab: () => void;
}

type AlertWindowDays = 7 | 15 | 30;
type SeverityFilter = 'all' | 'overdue' | 'urgent' | 'approaching';

export const NotificationsTab: React.FC<NotificationsTabProps> = ({
  state,
  currentUser,
  onMutateState,
  onEditFiling,
  onQuickMarkStatus,
  onNavigateToFiling,
  onNavigateTab,
  onPrintTab,
}) => {
  const { deductors, records, ui } = state;
  const isAdmin = isAdminUser(currentUser);
  const today = todayISO();

  const [alertWindow, setAlertWindow] = useState<AlertWindowDays>(
    state.appSettings?.dueDateAlertThresholdDays || 15
  );
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
  const [formFilter, setFormFilter] = useState<string>('all');
  const [deductorFilter, setDeductorFilter] = useState<string>(ui.client || '');
  const [remindRecord, setRemindRecord] = useState<FilingRecord | null>(null);
  const [remindBanner, setRemindBanner] = useState<string>('');
  const [copiedMail, setCopiedMail] = useState(false);

  // Keep deductorFilter aligned when global ContextBar client changes
  useEffect(() => {
    setDeductorFilter(ui.client || '');
  }, [ui.client]);

  // All open TDS/TCS filings for active FY with a statutory due date
  const openRecords = useMemo(
    () => records.filter((r) => r.fy === ui.fy && isOpen(r) && !!r.due),
    [records, ui.fy]
  );

  // Overdue filings (due < today)
  const overdueRecords = useMemo(
    () =>
      openRecords
        .filter((r) => r.due < today)
        .sort((a, b) => a.due.localeCompare(b.due)),
    [openRecords, today]
  );

  // Filings approaching their due date within the active alert window
  const approachingRecords = useMemo(
    () =>
      openRecords
        .filter((r) => r.due >= today && diff(r.due, today) <= alertWindow)
        .sort((a, b) => a.due.localeCompare(b.due)),
    [openRecords, today, alertWindow]
  );

  const urgentRecords = useMemo(
    () => approachingRecords.filter((r) => diff(r.due, today) <= 3),
    [approachingRecords, today]
  );

  const dueTodayCount = useMemo(
    () => approachingRecords.filter((r) => diff(r.due, today) === 0).length,
    [approachingRecords, today]
  );

  const dueWithin7Count = useMemo(
    () => approachingRecords.filter((r) => diff(r.due, today) <= 7).length,
    [approachingRecords, today]
  );

  // Secondary proactive due-date alerts from GST / ITR / ROC suites
  const suiteAlerts = useMemo(() => {
    const items: {
      id: string;
      suite: 'GST' | 'Income Tax' | 'ROC';
      tab: NavTab;
      code: string;
      title: string;
      dueDate: string;
      daysLeft: number;
      status: string;
    }[] = [];

    (state.gstReturns || []).forEach((g) => {
      if (
        g.fy === ui.fy &&
        g.dueDate &&
        g.status !== 'Filed' &&
        g.status !== 'Nil Filed'
      ) {
        const dLeft = diff(g.dueDate, today);
        if (dLeft <= alertWindow) {
          items.push({
            id: g.id,
            suite: 'GST',
            tab: 'gst',
            code: g.code,
            title: `${g.returnType} (${g.period})`,
            dueDate: g.dueDate,
            daysLeft: dLeft,
            status: g.status,
          });
        }
      }
    });

    (state.itrFilings || []).forEach((i) => {
      if (
        i.fy === ui.fy &&
        i.dueDate &&
        i.status !== 'e-Verified' &&
        i.status !== 'Processed u/s 143(1)' &&
        i.status !== 'Filed (Pending e-Verify)'
      ) {
        const dLeft = diff(i.dueDate, today);
        if (dLeft <= alertWindow) {
          items.push({
            id: i.id,
            suite: 'Income Tax',
            tab: 'incometax',
            code: i.code,
            title: `${i.itrForm} (${i.regime})`,
            dueDate: i.dueDate,
            daysLeft: dLeft,
            status: i.status,
          });
        }
      }
    });

    (state.rocFilings || []).forEach((r) => {
      if (
        r.fy === ui.fy &&
        r.dueDate &&
        r.status !== 'Filed' &&
        r.status !== 'Approved'
      ) {
        const dLeft = diff(r.dueDate, today);
        if (dLeft <= alertWindow) {
          items.push({
            id: r.id,
            suite: 'ROC',
            tab: 'practice',
            code: r.code,
            title: `Form ${r.form}`,
            dueDate: r.dueDate,
            daysLeft: dLeft,
            status: r.status,
          });
        }
      }
    });

    return items
      .filter((item) => !deductorFilter || item.code === deductorFilter)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [state.gstReturns, state.itrFilings, state.rocFilings, ui.fy, today, alertWindow, deductorFilter]);

  const applyFilters = (list: FilingRecord[]) => {
    return list.filter((r) => {
      if (formFilter !== 'all' && r.form !== formFilter) return false;
      if (deductorFilter && r.code !== deductorFilter) return false;
      return true;
    });
  };

  const filteredUpcoming = useMemo(() => {
    if (severityFilter === 'overdue') return [];
    const base = applyFilters(approachingRecords);
    if (severityFilter === 'urgent') {
      return base.filter((r) => diff(r.due, today) <= 3);
    }
    if (severityFilter === 'approaching') {
      return base.filter((r) => diff(r.due, today) > 3);
    }
    return base;
  }, [approachingRecords, formFilter, deductorFilter, severityFilter, today]);

  const filteredOverdue = useMemo(() => {
    if (severityFilter === 'urgent' || severityFilter === 'approaching') return [];
    return applyFilters(overdueRecords);
  }, [overdueRecords, formFilter, deductorFilter, severityFilter]);

  const mostUrgentRecord = filteredOverdue[0] || filteredUpcoming[0] || null;

  const getSeverityMeta = (days: number) => {
    if (days < 0) {
      return {
        label: `OVERDUE · ${Math.abs(days)} DAY${Math.abs(days) === 1 ? '' : 'S'} LATE`,
        badgeClass: 'bg-rose-700 text-white border border-rose-800',
        barClass: 'bg-rose-600',
        proximityPct: 100,
        cardAccent: 'border-rose-300 bg-slate-50 dark:bg-slate-900/60',
      };
    }
    if (days === 0) {
      return {
        label: 'CRITICAL · DUE TODAY',
        badgeClass: 'bg-rose-600 text-white border border-rose-700',
        barClass: 'bg-rose-600',
        proximityPct: 100,
        cardAccent: 'border-rose-300 bg-rose-50/25',
      };
    }
    if (days <= 3) {
      return {
        label: days === 1 ? 'URGENT · DUE TOMORROW' : `URGENT · ${days} DAYS LEFT`,
        badgeClass: 'bg-amber-500 text-slate-950 border border-amber-600',
        barClass: 'bg-amber-500',
        proximityPct: Math.max(78, 100 - days * 7),
        cardAccent: 'border-amber-300 bg-amber-50/25',
      };
    }
    const pct = Math.max(18, Math.round(((alertWindow - days) / alertWindow) * 100));
    return {
      label: `APPROACHING · ${days} DAYS LEFT`,
      badgeClass: 'bg-amber-100 text-amber-950 border border-amber-300',
      barClass: 'bg-[#d4af37]',
      proximityPct: pct,
      cardAccent: 'border-slate-200 hover:border-[#0f2145]',
    };
  };

  const dscAlerts = useMemo(() => {
    return (state.dscTokens || [])
      .filter((t) => !!t.expiryDate)
      .map((t) => ({ ...t, daysLeft: diff(t.expiryDate, today) }))
      .filter((t) => t.daysLeft <= 30)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [state.dscTokens, today]);

  const systemErrorAlerts = useMemo(() => {
    const portalErrs = (state.portalLogs || []).filter((p) => p.status === 'Error' || p.status === 'Popup Blocked').slice(0, 3);
    const importErrs = (state.errorLogs || []).filter((e) => !e.resolved).slice(0, 3);
    return { portalErrs, importErrs };
  }, [state.portalLogs, state.errorLogs]);

  const practiceNotifications = useMemo(() => {
    return (state.practiceNotifications || []).filter(
      (n) => !deductorFilter || !n.clientCode || n.clientCode === deductorFilter
    );
  }, [state.practiceNotifications, deductorFilter]);

  const unreadPracticeCount = useMemo(
    () => practiceNotifications.filter((n) => !n.read).length,
    [practiceNotifications]
  );

  const practiceComms = useMemo(() => {
    return (state.practiceCommunicationLog || []).filter(
      (c) => !deductorFilter || !c.clientCode || c.clientCode === deductorFilter
    );
  }, [state.practiceCommunicationLog, deductorFilter]);

  const handleMarkNotificationRead = (notifId: string) => {
    if (!onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      practiceNotifications: (prev.practiceNotifications || []).map((n) =>
        n.id === notifId ? { ...n, read: true } : n
      ),
    }));
  };

  const handleMarkAllPracticeRead = () => {
    if (!onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      practiceNotifications: (prev.practiceNotifications || []).map((n) => ({ ...n, read: true })),
    }));
  };

  const handleCommApprovalAction = (
    comm: PracticeCommunicationEntry,
    nextStatus: 'Approved & Sent' | 'Rejected'
  ) => {
    if (!onMutateState || !isAdmin) return;
    const nowIso = new Date().toISOString();
    onMutateState((prev) => ({
      ...prev,
      practiceCommunicationLog: (prev.practiceCommunicationLog || []).map((c) =>
        c.id === comm.id
          ? {
              ...c,
              approvalStatus: nextStatus,
              approvedBy: currentUser?.name || 'Admin',
              sentAt: nextStatus === 'Approved & Sent' ? nowIso : undefined,
            }
          : c
      ),
    }));
  };

  const buildRemindEmailContent = (r: FilingRecord) => {
    const d = deductors.find((x) => x.code === r.code) || ({} as Deductor);
    const to = d.email || d.rpEmail || '';
    const days = diff(r.due, today);
    const statusLine = days < 0 ? `OVERDUE by ${Math.abs(days)} day(s)` : days === 0 ? 'DUE TODAY' : `Due in ${days} day(s)`;
    const subject = `Compliance Reminder: ${r.form} (${r.q} · FY ${r.fy}) – ${d.name || r.code} [${statusLine}]`;
    const body = `Dear ${d.rpName || d.accName || d.name || 'Sir/Madam'},

This is a proactive compliance reminder regarding your pending TDS/TCS return:

• Client / Entity : ${d.name || r.code} (${r.code})
• TAN             : ${d.tan || '—'}
• Return Form     : ${r.form}
• Period          : ${r.q} · Financial Year ${r.fy}
• Statutory Due   : ${fmtD(r.due)} (${statusLine})
• Current Status  : ${r.status}

Kindly share the pending challan details / deductee data or approve submission at the earliest to avoid late filing fees u/s 234E (Rs. 200/day) and interest u/s 201(1A).

${state.appSettings?.emailReminderSignature || `Regards,\n${state.firm.name || 'Tax Compliance Team'}`}`;
    const mailtoHref = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return { to, subject, body, mailtoHref };
  };

  const handleTriggerRemind = (r: FilingRecord) => {
    const d = deductors.find((x) => x.code === r.code);
    const msg = `Reminder prepared for ${d?.name || r.code} · ${r.form} (${r.q} FY ${r.fy}, Due ${fmtD(r.due)}). Review draft below to open in your email client.`;
    setRemindBanner(msg);
    setRemindRecord(r);
    if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
      try {
        new window.Notification('Tax Compliance Due Reminder', { body: `${r.code} ${r.form} (${r.q}) due ${fmtD(r.due)}` });
      } catch {
        // Ignore blocked browser Notification constructor
      }
    }
  };

  const renderFilingCard = (r: FilingRecord) => {
    const d = deductors.find((x) => x.code === r.code) || ({} as Deductor);
    const fm = formOf(r.form);
    const days = diff(r.due, today);
    const meta = getSeverityMeta(days);

    return (
      <div
        key={r.id}
        className={`bg-white rounded-xl border p-4 sm:p-5 shadow-xs transition ${meta.cardAccent}`}
      >
        {/* Top Row: Severity, Period, Status & Statutory Deadline */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200/80">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide flex items-center gap-1.5 ${meta.badgeClass}`}
            >
              {days < 0 || days === 0 ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{meta.label}</span>
            </span>

            <span className="text-xs font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              {r.q} · FY {r.fy}
            </span>

            <span className="text-xs font-semibold text-slate-700">
              Status: <strong className="text-slate-900">{r.status}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-24 hidden sm:block" title="Due date proximity">
              <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${meta.barClass}`}
                  style={{ width: `${meta.proximityPct}%` }}
                />
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums font-bold text-slate-800">
              Due Date: <span className="text-[#0f2145] dark:text-[#f5d061]">{fmtD(r.due)}</span>
            </div>
          </div>
        </div>

        {/* Content Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3.5">
          {/* Deductor details */}
          <div className="space-y-1">
            <div className="text-[11px] uppercase tracking-wider font-bold text-slate-400">
              Client / Deductor
            </div>
            <div className="font-bold text-sm text-slate-900">
              {d.name || 'Unnamed Client'}
            </div>
            <div className="text-xs text-slate-600 font-mono tabular-nums">
              Code: <span className="font-bold text-slate-900">{r.code}</span> · TAN:{' '}
              <span className="font-bold text-slate-800">{d.tan || '—'}</span>
            </div>
          </div>

          {/* Return & Remarks */}
          <div className="space-y-1">
            <div className="text-[11px] uppercase tracking-wider font-bold text-slate-400">
              Statutory Return
            </div>
            <div className="font-bold text-xs text-slate-900">
              {r.form} — <span className="font-normal text-slate-600">{fm.d}</span>
            </div>
            {r.notes && (
              <div className="text-[11px] bg-amber-50 p-1.5 rounded border border-amber-200/80 text-amber-950 mt-1">
                <strong>Note:</strong> {r.notes}
              </div>
            )}
            {r.remarks && !r.notes && (
              <div className="text-[11px] text-slate-500 mt-1">
                Remark: {r.remarks}
              </div>
            )}
          </div>

          {/* Direct Links & Quick Actions */}
          <div className="flex flex-col justify-between space-y-2.5">
            <div className="text-xs text-slate-600 space-y-0.5">
              {d.rpName && (
                <div>
                  <span className="text-slate-400">Signatory:</span> {d.rpName}
                  {d.rpPhone ? ` (${d.rpPhone})` : ''}
                </div>
              )}
              {d.accName && (
                <div>
                  <span className="text-slate-400">Accountant:</span> {d.accName}
                  {d.accPhone ? ` (${d.accPhone})` : ''}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                onClick={() => onNavigateToFiling(r.q, r.code, r.form, r.id)}
                className="px-2.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs transition cursor-pointer whitespace-nowrap"
                title="Jump directly to this filing record in Filing Information"
              >
                <span>Open Filing Record</span>
                <ArrowRight className="w-3 h-3 text-[#d4af37]" />
              </button>

              <button
                onClick={() => onEditFiling(r)}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 hover:border-[#0f2145] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                title="Open Filing Modal directly for this record"
              >
                <Edit2 className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" />
                <span>Edit</span>
              </button>

              {r.status !== 'Prepared' && (
                <button
                  onClick={() => onQuickMarkStatus(r.id, 'Prepared')}
                  className="px-2 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold border border-slate-300 transition cursor-pointer whitespace-nowrap"
                  title="Mark return as Prepared"
                >
                  Mark Prepared
                </button>
              )}

              <button
                onClick={() => onQuickMarkStatus(r.id, 'Filed')}
                className="px-2 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold border border-emerald-200 transition cursor-pointer whitespace-nowrap"
                title="Mark return as Filed today"
              >
                Mark Filed
              </button>

              <button
                onClick={() => handleTriggerRemind(r)}
                className="px-2.5 py-1.5 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-bold border border-amber-300 inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                title="Trigger due date alert and prepare copyable mailto email draft"
              >
                <Mail className="w-3 h-3" />
                <span>Remind</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#0f2145] dark:text-[#f5d061] m-0 flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#d4af37]" />
            Proactive Due Date Alert Center · FY {ui.fy}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Automatically surfaces filings approaching statutory due dates or overdue, with direct 1-click links to each filing record.
          </p>
        </div>

        <button
          onClick={onPrintTab}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs transition cursor-pointer whitespace-nowrap"
        >
          <Printer className="w-4 h-4" />
          <span>Print Priority List</span>
        </button>
      </div>

      {/* Proactive Escalation Callout Bar */}
      {(overdueRecords.length > 0 || approachingRecords.length > 0) && mostUrgentRecord && (
        <div
          className={`rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs ${
            overdueRecords.length > 0 || dueTodayCount > 0
              ? 'bg-slate-50 dark:bg-slate-900/60 border-rose-300 text-rose-950'
              : 'bg-amber-50/80 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                overdueRecords.length > 0 || dueTodayCount > 0
                  ? 'bg-rose-600 text-white'
                  : 'bg-[#d4af37] text-slate-950'
              }`}
            >
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold uppercase tracking-wide">
                {overdueRecords.length > 0
                  ? `Action Required: ${overdueRecords.length} Overdue & ${approachingRecords.length} Approaching Due Date (Next ${alertWindow} Days)`
                  : `Due Date Alert: ${approachingRecords.length} Filing(s) Approaching Due Date Within ${alertWindow} Days`}
              </div>
              <div className="text-xs opacity-90">
                Most urgent record:{' '}
                <strong className="font-mono">{mostUrgentRecord.code}</strong> ·{' '}
                <strong>{mostUrgentRecord.form}</strong> ({mostUrgentRecord.q}) — Due{' '}
                <strong className="font-mono">{fmtD(mostUrgentRecord.due)}</strong>
              </div>
            </div>
          </div>

          <button
            onClick={() =>
              onNavigateToFiling(
                mostUrgentRecord.q,
                mostUrgentRecord.code,
                mostUrgentRecord.form,
                mostUrgentRecord.id
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs shadow-xs transition cursor-pointer whitespace-nowrap self-start md:self-auto"
          >
            <span>Jump to Urgent Filing Record</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#d4af37]" />
          </button>
        </div>
      )}

      {/* Metrics Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#0f2145] shadow-xs">
          <span className="text-[10.5px] uppercase font-bold text-slate-500 block">
            Approaching ({alertWindow} Days)
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061]">
            {approachingRecords.length}
          </span>
          <span className="block text-[11px] text-slate-500 mt-0.5">
            {dueWithin7Count} due within 7 days
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#d4af37] shadow-xs">
          <span className="text-[10.5px] uppercase font-bold text-amber-800 block">
            Urgent (≤ 3 Days)
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-amber-700">
            {urgentRecords.length}
          </span>
          <span className="block text-[11px] text-slate-500 mt-0.5">
            {dueTodayCount} due today
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-rose-600 shadow-xs">
          <span className="text-[10.5px] uppercase font-bold text-rose-700 block">
            Already Overdue
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-rose-700">
            {overdueRecords.length}
          </span>
          <span className="block text-[11px] text-slate-500 mt-0.5">
            Sec 234E risk active
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 shadow-xs">
          <span className="text-[10.5px] uppercase font-bold text-emerald-700 block">
            Other Suites Due ({alertWindow}d)
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-800">
            {suiteAlerts.length}
          </span>
          <span className="block text-[11px] text-slate-500 mt-0.5">
            GST, ITR &amp; ROC alerts
          </span>
        </div>
      </div>

      {/* Alert Window & Filters Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Alert Horizon Switcher */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <span className="text-[11px] font-semibold text-slate-600 px-2">
              Alert Window:
            </span>
            {([7, 15, 30] as AlertWindowDays[]).map((days) => (
              <button
                key={days}
                onClick={() => setAlertWindow(days)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  alertWindow === days
                    ? 'bg-[#0f2145] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                {days} Days
              </button>
            ))}
          </div>

          {/* Severity Filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Alerts' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'urgent', label: 'Urgent (≤3d)' },
                { id: 'approaching', label: 'Approaching' },
              ] as { id: SeverityFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setSeverityFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  severityFilter === opt.id
                    ? 'bg-white text-[#0f2145] font-bold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none cursor-pointer"
          >
            <option value="all">All Forms</option>
            <option value="138 (24Q)">Form 138 (24Q Salary)</option>
            <option value="140 (26Q)">Form 140 (26Q Non-salary)</option>
            <option value="144 (27Q)">Form 144 (27Q Non-resident)</option>
            <option value="143 (27EQ)">Form 143 (27EQ TCS)</option>
          </select>

          <select
            value={deductorFilter}
            onChange={(e) => setDeductorFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none max-w-[220px] truncate cursor-pointer"
          >
            <option value="">All Deductors</option>
            {deductors.map((d) => (
              <option key={d.code} value={d.code}>
                {dLabel(d)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 1. APPROACHING DUE DATES SECTION */}
      {severityFilter !== 'overdue' && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-800">
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#d4af37]" />
              Approaching Statutory Due Dates (Next {alertWindow} Days)
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {filteredUpcoming.length} Filing{filteredUpcoming.length === 1 ? '' : 's'}
            </span>
          </h3>

          {filteredUpcoming.length > 0 ? (
            <div className="space-y-3">
              {filteredUpcoming.map((r) => renderFilingCard(r))}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2 shadow-xs">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h4 className="text-sm font-bold text-slate-900">
                No Filings Approaching Due Date in the Next {alertWindow} Days
              </h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Switch the alert window to 30 Days or adjust the Form/Deductor filter above to preview upcoming compliance obligations.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 2. OVERDUE FILINGS SECTION */}
      {filteredOverdue.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-bold text-rose-700 uppercase tracking-wider flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-700">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Critical Attention: Overdue Statutory Filings
            </span>
            <span className="text-[11px] font-mono text-rose-700 font-bold">
              {filteredOverdue.length} Overdue
            </span>
          </h3>

          <div className="space-y-3">
            {filteredOverdue.map((r) => renderFilingCard(r))}
          </div>
        </div>
      )}

      {/* 3. OTHER PRACTICE SUITES APPROACHING DUE DATES */}
      {suiteAlerts.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
              Other Practice Suite Due Date Alerts (GST, ITR &amp; ROC · Within {alertWindow} Days)
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {suiteAlerts.length} Alert(s)
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {suiteAlerts.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${
                      item.daysLeft < 0
                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                        : item.daysLeft <= 3
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {item.daysLeft < 0
                      ? `Overdue ${Math.abs(item.daysLeft)}d`
                      : item.daysLeft === 0
                      ? 'Due Today'
                      : `Due in ${item.daysLeft}d`}
                  </span>
                  <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">{item.suite}</span>
                  <span className="font-mono font-bold text-slate-800">{item.code}</span>
                  <span className="font-medium text-slate-900">{item.title}</span>
                  <span className="text-slate-500">· Status: {item.status}</span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-slate-700">
                    Due: <strong>{fmtD(item.dueDate)}</strong>
                  </span>
                  {onNavigateTab && (
                    <button
                      onClick={() => onNavigateTab(item.tab)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-[#0f2145] dark:text-[#f5d061] font-bold text-[11px] border border-slate-300 hover:border-[#0f2145] transition cursor-pointer"
                    >
                      <span>Open {item.suite}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. DSC EXPIRY ALERTS (30, 15, 7, 3 DAYS) & IMPORT / PORTAL DIAGNOSTIC ALERTS */}
      {(dscAlerts.length > 0 || systemErrorAlerts.portalErrs.length > 0 || systemErrorAlerts.importErrs.length > 0) && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
            <KeyRound className="w-4 h-4 text-[#d4af37]" />
            <span>DSC Expiry (30/15/7/3d), Portal &amp; Import Alerts</span>
          </h3>

          <div className="space-y-2 text-xs">
            {dscAlerts.map((dsc) => (
              <div key={dsc.id} className="p-2.5 rounded-lg border border-amber-300 bg-amber-50/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>DSC {dsc.daysLeft < 0 ? 'EXPIRED' : dsc.daysLeft <= 3 ? 'CRITICAL (<=3d)' : dsc.daysLeft <= 7 ? 'URGENT (<=7d)' : dsc.daysLeft <= 15 ? 'SOON (<=15d)' : 'UPCOMING (<=30d)'}:</strong>{' '}
                    {dsc.holderName} ({dsc.pan}) · Client {dsc.code}
                  </span>
                </div>
                <span className="font-mono font-bold text-rose-800">
                  {dsc.daysLeft < 0 ? `Expired ${Math.abs(dsc.daysLeft)}d ago` : `${dsc.daysLeft}d left`} · Expiry: {fmtD(dsc.expiryDate)}
                </span>
              </div>
            ))}

            {systemErrorAlerts.portalErrs.map((pe) => (
              <div key={pe.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
                <span>
                  <strong>Portal Alert ({pe.portal}):</strong> {pe.message}
                </span>
                <span className="font-mono text-[11px] text-rose-700">{pe.status}</span>
              </div>
            ))}

            {systemErrorAlerts.importErrs.map((ie) => (
              <div key={ie.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
                <span>
                  <strong>Import / Sync Alert ({ie.source}):</strong> {ie.message}
                </span>
                <span className="font-mono text-[11px] text-rose-700">{ie.severity}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. CENTRAL PRACTICE MANAGER NOTIFICATIONS FEED (L1-L4 ESCALATIONS) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-[#881337]" />
            <span>Central AI Practice Manager Feed ({practiceNotifications.length})</span>
            {unreadPracticeCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-rose-100 text-[#881337] font-mono text-[10px] font-bold">
                {unreadPracticeCount} Unread
              </span>
            )}
          </h3>
          {unreadPracticeCount > 0 && onMutateState && (
            <button
              type="button"
              onClick={handleMarkAllPracticeRead}
              className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0f2145] cursor-pointer"
            >
              Mark All Read
            </button>
          )}
        </div>

        {practiceNotifications.length === 0 ? (
          <div className="text-xs text-slate-500 py-3">
            No Central AI Practice Manager events or escalation alerts logged yet. Run Practice Manager SLA evaluation or autonomous prep to populate live alerts.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
            {practiceNotifications.slice(0, 40).map((note) => (
              <div
                key={note.id}
                className={`py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  note.read ? 'opacity-70' : 'bg-rose-50/20 px-2 rounded'
                }`}
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        note.severity === 'critical'
                          ? 'bg-rose-700 text-white'
                          : note.severity === 'warning'
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : note.severity === 'success'
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : 'bg-sky-100 text-sky-900 border border-sky-300'
                      }`}
                    >
                      {note.eventType}
                    </span>
                    {Boolean(note.escalationLevel && note.escalationLevel > 0) && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0f2145] text-[#f5d061] font-mono text-[10px] font-bold">
                        L{note.escalationLevel} SLA
                      </span>
                    )}
                    {note.clientCode && (
                      <span className="font-mono font-bold text-slate-700">{note.clientCode}</span>
                    )}
                    {note.suite && (
                      <span className="text-[11px] text-slate-500">· {note.suite}</span>
                    )}
                  </div>
                  <div className="font-semibold text-slate-900">{note.title}</div>
                  <div className="text-[11px] text-slate-600">{note.message}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[10.5px] text-slate-500">
                    {note.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                  {!note.read && onMutateState && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotificationRead(note.id)}
                      className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-[#0f2145] cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. APPROVAL-GATED CLIENT COMMUNICATION LOG */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>Approval-Gated Client Communication Log ({practiceComms.length})</span>
          </h3>
          <span className="text-[11px] text-slate-500">
            Zero auto-send: All AI-drafted reminders require explicit Partner / Admin approval
          </span>
        </div>

        {practiceComms.length === 0 ? (
          <div className="text-xs text-slate-500 py-3">
            No AI-drafted client communications queued yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {practiceComms.map((comm) => (
              <div key={comm.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                        comm.approvalStatus === 'Approved & Sent'
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : comm.approvalStatus === 'Rejected'
                          ? 'bg-rose-100 text-rose-900 border border-rose-300'
                          : 'bg-amber-100 text-amber-900 border border-amber-300'
                      }`}
                    >
                      {comm.approvalStatus}
                    </span>
                    <span className="font-mono font-bold text-[#0f2145]">{comm.clientCode}</span>
                    <span className="font-semibold text-slate-800">{comm.clientName}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      To: {comm.recipientEmail || 'No email on master'}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900">{comm.subject}</div>
                  <div className="text-[11px] text-slate-600 whitespace-pre-line">{comm.bodyPreview}</div>
                  {comm.approvedBy && (
                    <div className="text-[10.5px] font-mono text-slate-500">
                      Actioned by {comm.approvedBy} {comm.sentAt ? `· ${comm.sentAt.slice(0, 16).replace('T', ' ')}` : ''}
                    </div>
                  )}
                </div>

                {comm.approvalStatus === 'Awaiting Approval' || comm.approvalStatus === 'Draft' ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isAdmin && onMutateState ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCommApprovalAction(comm, 'Approved & Sent')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Approve &amp; Mark Sent</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCommApprovalAction(comm, 'Rejected')}
                          className="px-2.5 py-1.5 rounded border border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      <span className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                        Admin Approval Required
                      </span>
                    )}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* REMINDER PREVIEW BANNER + MODAL */}
      {remindBanner && !remindRecord && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs flex items-center justify-between">
          <span>{remindBanner}</span>
          <button onClick={() => setRemindBanner('')} className="font-bold cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {remindRecord && (() => {
        const draft = buildRemindEmailContent(remindRecord);
        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-xl w-full border-t-4 border-t-[#0f2145] shadow-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div>
                  <h4 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                    <Mail className="w-4 h-4 text-[#d4af37]" />
                    <span>Review Filing Reminder Draft (mailto:)</span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {state.appSettings?.smtpConfigured
                      ? 'SMTP Gateway active.'
                      : 'No direct SMTP server is configured; review message and open in your mail client or copy text.'}
                  </p>
                </div>
                <button onClick={() => setRemindRecord(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10.5px] font-bold text-slate-500 uppercase block">Recipient Email</span>
                    <span className="font-mono text-slate-900">{draft.to || 'No email saved on client master'}</span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-bold text-slate-500 uppercase block">Filing Reference</span>
                    <span className="font-bold text-slate-900">{remindRecord.code} · {remindRecord.form} ({remindRecord.q})</span>
                  </div>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-slate-500 uppercase block mb-1">Subject</span>
                  <div className="p-2 rounded bg-slate-50 border border-slate-200 font-semibold text-slate-900">{draft.subject}</div>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-slate-500 uppercase block mb-1">Message Body</span>
                  <pre className="p-3 rounded bg-slate-50 border border-slate-200 whitespace-pre-wrap font-sans text-xs text-slate-800 max-h-72 overflow-auto">{draft.body}</pre>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`Subject: ${draft.subject}\n\n${draft.body}`);
                      setCopiedMail(true);
                      setTimeout(() => setCopiedMail(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold cursor-pointer"
                  >
                    {copiedMail ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedMail ? 'Copied Draft' : 'Copy Message'}</span>
                  </button>
                  <a
                    href={draft.mailtoHref}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold shadow-xs"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Open Mail Client (mailto:)</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
