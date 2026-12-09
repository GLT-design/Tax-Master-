import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollAnnouncement,
} from '../../types';
import {
  normalizeRoleCategory,
  hasUserPermission,
} from '../../utils/payrollEnterpriseEngine';
import { computePayrollDashboardMetrics } from '../../utils/payrollCloudHelpers';
import {
  aiAskPayrollCopilot,
  PayrollCopilotApiResponse,
} from '../../utils/sync';
import { money, uid } from '../../utils/tds';
import { usePayrollCloudSync } from '../../hooks/usePayrollCloudSync';
import { CloudSyncErrorBoundary } from './CloudSyncErrorBoundary';
import { SuiteKpiCard, SuiteSectionCard } from '../ExecutiveDashboardKit';
import { getAuraCardProps } from '../../utils/aura3d';
import { useUiFeedback } from '../UiFeedback';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  AlertTriangle,
  Bell,
  BookmarkCheck,
  Cake,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';

interface PayrollDashboardPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  onNavigateModule: (menuId: string, subKey?: string) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

export const PayrollDashboardPanel: React.FC<PayrollDashboardPanelProps> = ({
  state,
  currentUser,
  onNavigateModule,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const roleCat = normalizeRoleCategory(currentUser?.roleCategory || currentUser?.role);
  const canSalary = hasUserPermission(currentUser, 'salaryAccess');
  const canStatutory = hasUserPermission(currentUser, 'statutoryAccess');
  const canPostAnnouncement = roleCat === 'Admin' || roleCat === 'Manager';

  const today = new Date().toISOString().slice(0, 10);
  const activeClient = state.ui?.client || state.clients?.[0]?.code || 'GENERAL';

  const employees = state.payrollEmployees || [];
  const users = state.appUsers || [];
  const docs = state.payrollEmployeeDocs || [];
  const tasks = state.payrollTasks || [];
  const sessions = state.activeAuthSessions || [];
  const announcements = state.payrollAnnouncements || [];

  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annAudience, setAnnAudience] = useState<PayrollAnnouncement['audience']>('All Employees');
  const [annPriority, setAnnPriority] = useState<PayrollAnnouncement['priority']>('Normal');

  // Cloud Sync (Firebase Auth + Firestore Real-Time Sync)
  const {
    firebaseUser,
    isConnected: isCloudConnected,
    cloudWorkspace,
    cloudEmployees,
    cloudVaultDocs,
    cloudBriefs,
    connecting: cloudConnecting,
    syncing: cloudSyncing,
    cloudError,
    clearError: clearCloudError,
    connectGoogle,
    disconnectGoogle,
    syncWorkspaceNow,
    saveBrief,
  } = usePayrollCloudSync(state, activeClient);

  // Server-Side Gemini AI Copilot State
  const [copilotPrompt, setCopilotPrompt] = useState(
    'Audit pending leave & attendance approvals, statutory compliance due dates, and payroll readiness.'
  );
  const [copilotFocus, setCopilotFocus] = useState('Executive Command Overview');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [copilotResult, setCopilotResult] = useState<PayrollCopilotApiResponse | null>(null);
  const [savingBrief, setSavingBrief] = useState(false);

  const metrics = useMemo(() => computePayrollDashboardMetrics(state, today), [state, today]);

  const kpis = useMemo(() => {
    const activeUsers = users.filter((u) => u.active && u.canLogin !== false);
    const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
    const taskPerfPct = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 100;
    const verifiedDocs = docs.filter((d) => d.verified).length;
    const withPhoto = employees.filter((e) => Boolean(e.photoDataUrl)).length;

    return {
      ...metrics,
      activeUsers: activeUsers.length,
      loggedInNow: sessions.length || 1,
      taskPerfPct,
      completedTasks,
      totalTasks: tasks.length,
      verifiedDocs,
      totalDocs: docs.length,
      withPhoto,
    };
  }, [metrics, users, tasks, sessions, docs, employees]);

  const deptPayrollChart = useMemo(() => {
    const map = new Map<string, { dept: string; headcount: number; payroll: number }>();
    employees.forEach((e) => {
      const dept = e.department || 'General';
      const cur = map.get(dept) || { dept, headcount: 0, payroll: 0 };
      cur.headcount += 1;
      cur.payroll += (e.monthlyBasic || 0) + (e.monthlyHra || 0) + (e.monthlyAllowances || 0);
      map.set(dept, cur);
    });
    return Array.from(map.values()).slice(0, 7);
  }, [employees]);

  const roleDistChart = useMemo(() => {
    const counts: Record<string, number> = { Admin: 0, Manager: 0, 'Team Leader': 0, Articles: 0 };
    users.forEach((u) => {
      const cat = normalizeRoleCategory(u.roleCategory || u.role);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return [
      { name: 'Admin', value: counts.Admin, color: '#268078' },
      { name: 'Manager', value: counts.Manager, color: '#102B60' },
      { name: 'Team Leader', value: counts['Team Leader'], color: '#D6B56D' },
      { name: 'Articles', value: counts.Articles, color: '#8AC8B6' },
    ].filter((d) => d.value > 0);
  }, [users]);

  const celebrations = useMemo(() => {
    const mmdd = today.slice(5, 10);
    const upcoming: Array<{ id: string; name: string; type: 'Birthday' | 'Work Anniversary'; date: string }> = [];
    employees.forEach((e) => {
      if (e.dob && e.dob.slice(5, 10) >= mmdd) {
        upcoming.push({ id: `${e.id}-dob`, name: e.fullName, type: 'Birthday', date: e.dob.slice(5, 10) });
      }
      const anniv = e.anniversaryDate || e.doj;
      if (anniv && anniv.slice(5, 10) >= mmdd) {
        upcoming.push({ id: `${e.id}-ann`, name: e.fullName, type: 'Work Anniversary', date: anniv.slice(5, 10) });
      }
    });
    return upcoming.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  }, [employees, today]);

  const myEmployee = useMemo(
    () => employees.find((e) => e.id === currentUser?.employeeId || e.empCode === currentUser?.empCode),
    [employees, currentUser]
  );

  const handleAddAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    const item: PayrollAnnouncement = {
      id: uid(),
      title: annTitle.trim(),
      message: annMessage.trim(),
      audience: annAudience,
      priority: annPriority,
      postedBy: currentUser?.name || 'Administrator',
      postedByRole: roleCat,
      postedAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      payrollAnnouncements: [item, ...(prev.payrollAnnouncements || [])],
    }));
    setAnnTitle('');
    setAnnMessage('');
    notify('Internal announcement published to staff workspace.', 'success');
  };

  const handleConnectAndSync = async () => {
    try {
      await connectGoogle();
      notify('Google Cloud Sync authenticated. Syncing Payroll & Employee Master...', 'info');
      const res = await syncWorkspaceNow();
      notify(
        `Cloud Sync complete (Rev ${res.syncRevision}): ${res.syncedEmployees} staff & ${res.syncedVaultDocs} vault docs synced.`,
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Cloud Sync connection cancelled or failed.', 'warning');
    }
  };

  const handleSyncNow = async () => {
    try {
      const res = await syncWorkspaceNow();
      notify(
        `Synced Rev #${res.syncRevision} (${res.syncedEmployees} employees, ${res.syncedVaultDocs} docs) to Firestore.`,
        'success'
      );
    } catch (err: any) {
      notify(err?.message || 'Cloud Sync push failed.', 'error');
    }
  };

  const handleRunCopilot = async (overridePrompt?: string, overrideFocus?: string) => {
    const promptToSend = (overridePrompt || copilotPrompt).trim();
    const focusToSend = overrideFocus || copilotFocus;
    if (!promptToSend) return;
    setCopilotLoading(true);
    setCopilotError(null);
    if (overridePrompt) setCopilotPrompt(overridePrompt);
    if (overrideFocus) setCopilotFocus(overrideFocus);

    const sanitizedSnapshot = {
      firmName: state.firm?.name || 'Practice Firm',
      clientCode: activeClient,
      fy: state.ui?.fy || '2026-27',
      today,
      employees: {
        totalMaster: kpis.totalEmployees,
        activeOnRolls: kpis.activeEmployees,
        photosUploaded: kpis.withPhoto,
        vaultDocsTotal: kpis.totalDocs,
        vaultDocsVerified: kpis.verifiedDocs,
        activeLogins: kpis.activeUsers,
      },
      attendanceAndLeaveToday: {
        presentToday: kpis.presentToday,
        absentToday: kpis.absentToday,
        lateToday: kpis.lateToday,
        onLeaveToday: kpis.onLeaveToday,
        attendanceRatePct: kpis.attendanceRatePct,
        pendingAttendanceApprovals: kpis.pendingAttApprovals,
        pendingLeaveApprovals: kpis.pendingLeaveApps,
      },
      payrollProcessing: {
        latestMonth: kpis.latestMonth,
        monthlyPayrollGross: canSalary ? kpis.monthlyPayrollGross : 'Masked',
        monthlyPayrollNet: canSalary ? kpis.monthlyPayrollNet : 'Masked',
        pendingPayrollApprovals: kpis.pendingPayrollApprovals,
        statusBreakdown: kpis.statusBreakdown,
      },
      statutoryComplianceSchedule: kpis.statutorySchedule.map((s) => ({
        statute: s.statute,
        dueDate: s.dueDate,
        daysRemaining: s.daysRemaining,
        status: s.status,
        payableAmount: canStatutory ? s.payableAmount : 'Masked',
        isOverdue: s.isOverdue,
        isApproaching: s.isApproaching,
      })),
    };

    const res = await aiAskPayrollCopilot({
      prompt: promptToSend,
      focusArea: focusToSend,
      fy: state.ui?.fy || '2026-27',
      payrollSnapshotJson: JSON.stringify(sanitizedSnapshot),
    });

    setCopilotLoading(false);
    if (!res.success) {
      setCopilotError(res.error || 'Payroll AI Copilot request failed.');
      return;
    }
    setCopilotResult(res);
  };

  const handleSaveBriefToCloud = async () => {
    if (!copilotResult?.summary) return;
    setSavingBrief(true);
    try {
      const responseText = [
        `[${copilotResult.riskLevel || 'Low'} Risk] ${copilotResult.summary}`,
        copilotResult.statutoryAlerts?.length
          ? `Statutory Alerts:\n- ${copilotResult.statutoryAlerts.join('\n- ')}`
          : '',
        copilotResult.actionItems?.length
          ? `Action Plan:\n${copilotResult.actionItems
              .map((a) => `- (${a.priority}) ${a.title} [${a.ownerRole}]: ${a.rationale}`)
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      await saveBrief({
        topic: copilotFocus,
        promptSummary: copilotPrompt,
        responseText,
        modelName: copilotResult.modelName || 'gemini-4-hydrogen',
      });
      notify('AI Copilot advisory brief saved to Firestore Cloud Sync.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Failed to save Copilot brief.', 'error');
    } finally {
      setSavingBrief(false);
    }
  };

  return (
    <div className="space-y-4 aura-stage">
      {/* Role-Specific Masthead Banner — Pine Teal (#268078) & Mint Sage (#8AC8B6) */}
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] dark:border-slate-800 border-l-4 border-l-[#268078] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs"
      >
        <div className="aura-card-content">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#268078] dark:text-[#8AC8B6]">
            Role-Scoped Command View · {roleCat} Workspace
          </div>
          <h3 className="text-base font-black text-[#18243A] dark:text-slate-100 mt-0.5">
            {currentUser?.name || 'Practice Operator'} —{' '}
            {roleCat === 'Admin'
              ? 'Full HR, Login Security, Attendance, Payroll & Statutory Control'
              : roleCat === 'Manager'
              ? 'Department Team, Approvals, Payroll Review & Statutory Oversight'
              : roleCat === 'Team Leader'
              ? 'Team Work Allocation, Daily Attendance Verification & Task Tracking'
              : 'My Attendance, Leave Requests, Daily Work & Self-Service Payslips'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Central Employee ID Master synchronized with Logins, Attendance, Leaves, Payroll Runs, Statutory Challans &amp; Firestore Cloud Sync.
          </p>
        </div>

        <div className="aura-card-content flex flex-wrap gap-2">
          {roleCat === 'Admin' && (
            <button
              type="button"
              onClick={() => onNavigateModule('login_access', 'usr_roles')}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#268078] hover:bg-[#1E6A63] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              RBAC &amp; Login Control
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateModule('employees', 'emp_master')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-[#EDF7F5] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#268078]" />
            Employee Master
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('attendance', 'att_daily')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-[#EDF7F5] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CalendarCheck className="w-3.5 h-3.5 text-[#268078]" />
            Daily Attendance
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule('payroll_reports', 'ess_portal')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-[#EDF7F5] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#102B60] dark:text-amber-300" />
            Self-Service Desk
          </button>
        </div>
      </div>

      {/* Real-Time Workforce & Approval KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7 gap-2.5">
        <SuiteKpiCard
          label="Total Employees"
          value={String(kpis.activeEmployees)}
          sublabel={`${kpis.totalEmployees} Total · ${kpis.withPhoto} Photos`}
          accentColor="#268078"
          icon={<Users className="w-4 h-4" />}
          onClick={() => onNavigateModule('employees', 'emp_master')}
        />
        <SuiteKpiCard
          label="Active Logins"
          value={String(kpis.activeUsers)}
          sublabel="Authorized Operators"
          icon={<ShieldCheck className="w-4 h-4" />}
          accentColor="#102B60"
          onClick={() => onNavigateModule('login_access', 'usr_active_sessions')}
        />
        <SuiteKpiCard
          label="Logged-In Now"
          value={String(kpis.loggedInNow)}
          sublabel="Active Server Sessions"
          icon={<UserCheck className="w-4 h-4" />}
          accentColor="#8AC8B6"
          onClick={() => onNavigateModule('login_access', 'usr_active_sessions')}
        />
        <SuiteKpiCard
          label="Present / Absent Today"
          value={`${kpis.presentToday} / ${kpis.absentToday}`}
          sublabel={`${kpis.attendanceRatePct}% Rate · ${kpis.lateToday} Late`}
          icon={<CalendarCheck className="w-4 h-4" />}
          accentColor="#16835B"
          onClick={() => onNavigateModule('attendance', 'att_daily')}
        />
        <SuiteKpiCard
          label="Pending Leave Approvals"
          value={String(kpis.pendingLeaveApps)}
          sublabel={`${kpis.onLeaveToday} On Approved Leave Today`}
          icon={<Clock className="w-4 h-4" />}
          accentColor={kpis.pendingLeaveApps > 0 ? '#B17A27' : '#268078'}
          onClick={() => onNavigateModule('leave', 'lv_approve')}
        />
        <SuiteKpiCard
          label="Att. Pending Gate"
          value={String(kpis.pendingAttApprovals)}
          sublabel="Awaiting Verification"
          icon={<AlertTriangle className="w-4 h-4" />}
          accentColor={kpis.pendingAttApprovals > 0 ? '#963D59' : '#268078'}
          onClick={() => onNavigateModule('attendance', 'att_approval')}
        />
        <SuiteKpiCard
          label="Task Completion"
          value={`${kpis.taskPerfPct}%`}
          sublabel={`${kpis.completedTasks}/${kpis.totalTasks} Deliverables`}
          accentColor="#268078"
          icon={<ClipboardList className="w-4 h-4" />}
          onClick={() => onNavigateModule('tasks_perf', 'tsk_allocate')}
        />
      </div>

      {/* Financial & Statutory Summary KPIs (Masked if user lacks salaryAccess / statutoryAccess) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <SuiteKpiCard
          label={`Monthly Payroll (${kpis.latestMonth})`}
          value={canSalary ? money(kpis.monthlyPayrollNet) : 'Restricted'}
          sublabel={canSalary ? `Gross: ${money(kpis.monthlyPayrollGross)}` : 'Enable Salary Access to view'}
          icon={canSalary ? <Wallet className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          accentColor="#268078"
          onClick={() => onNavigateModule('runs', 'pay_processing')}
        />
        <SuiteKpiCard
          label="Pending Payroll Approvals"
          value={String(kpis.pendingPayrollApprovals)}
          sublabel="Draft / Verified Runs"
          icon={<CheckCircle2 className="w-4 h-4" />}
          accentColor={kpis.pendingPayrollApprovals > 0 ? '#B17A27' : '#16835B'}
          onClick={() => onNavigateModule('runs', 'pay_approve')}
        />
        <SuiteKpiCard
          label="Next Statutory Due"
          value={kpis.nextStatDueLabel}
          sublabel="TDS 24Q (7th) · EPF & ESI (15th)"
          icon={<Bell className="w-4 h-4" />}
          accentColor="#963D59"
          onClick={() => onNavigateModule('tds24q', 'stat_due_dates')}
        />
        <SuiteKpiCard
          label="Pending Statutory Liability"
          value={canStatutory ? money(kpis.pendingStatAmt) : 'Restricted'}
          sublabel={canStatutory ? `${kpis.pendingStatCount} Challan(s) Pending` : 'Statutory Access Locked'}
          icon={canStatutory ? <Wallet className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          accentColor="#268078"
          onClick={() => onNavigateModule('tds24q', 'stat_challans')}
        />
      </div>

      {/* Payroll Processing Status Pipeline + Statutory Due Date Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6">
          <SuiteSectionCard
            title={`Payroll Processing Status (${kpis.latestMonth})`}
            subtitle="Live stage breakdown from Draft & Verification through Approval & Bank Disbursement"
            accentColor="#268078"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigateModule('runs', 'pay_processing')}
                className="px-2.5 py-1 rounded-lg bg-[#268078] hover:bg-[#1E6A63] text-white text-xs font-bold cursor-pointer"
              >
                Open Payroll Engine
              </button>
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => onNavigateModule('runs', 'pay_processing')}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left hover:border-[#881337] cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">Draft Runs</div>
                <div className="text-xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                  {kpis.statusBreakdown.draft}
                </div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">Pending Check</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('runs', 'pay_verify')}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left hover:border-[#881337] cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">Verified</div>
                <div className="text-xl font-black font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061] mt-1">
                  {kpis.statusBreakdown.verified}
                </div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">Awaiting Sign-Off</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('runs', 'pay_approve')}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left hover:border-[#881337] cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">Approved</div>
                <div className="text-xl font-black font-mono tabular-nums text-[#881337] dark:text-rose-300 mt-1">
                  {kpis.statusBreakdown.approved}
                </div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">Ready for NEFT</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('runs', 'pay_bank_advice')}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left hover:border-[#881337] cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-500">Paid / Locked</div>
                <div className="text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                  {kpis.statusBreakdown.paidOrLocked}
                </div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">Closed Cycle</div>
              </button>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                Pending Approvals Gate: <strong>{kpis.pendingAttApprovals}</strong> Attendance ·{' '}
                <strong>{kpis.pendingLeaveApps}</strong> Leaves ·{' '}
                <strong>{kpis.pendingPayrollApprovals}</strong> Salary Runs
              </span>
              <button
                type="button"
                onClick={() => onNavigateModule('runs', 'pay_register')}
                className="font-bold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
              >
                View Salary Register →
              </button>
            </div>
          </SuiteSectionCard>
        </div>

        <div className="lg:col-span-6">
          <SuiteSectionCard
            title="Statutory Compliance Due Dates Tracker"
            subtitle="Income-tax TDS (7th), EPF & ESIC (15th), PT & LWF remittance windows"
            rightSlot={
              <button
                type="button"
                onClick={() => onNavigateModule('tds24q', 'stat_due_dates')}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-[#fff1f2] cursor-pointer"
              >
                Full Due Calendar
              </button>
            }
          >
            <div className="space-y-2 text-xs">
              {kpis.statutorySchedule.map((row) => (
                <div
                  key={row.statute}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                      {row.statute}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Rule: {row.dueDayLabel} · Due <span className="font-mono font-semibold">{row.dueDate}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-bold text-[11px] ${
                        row.isOverdue
                          ? 'text-rose-700 dark:text-rose-400'
                          : row.isApproaching
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {row.status}
                      {row.isOverdue
                        ? ` (${Math.abs(row.daysRemaining)}d overdue)`
                        : row.isApproaching
                        ? ` (${row.daysRemaining}d left)`
                        : ''}
                    </div>
                    <div className="font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {canStatutory ? money(row.payableAmount) : 'Restricted'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </SuiteSectionCard>
        </div>
      </div>

      {/* Advanced Technology AI Copilot & Firebase Cloud Sync Command Panel */}
      <CloudSyncErrorBoundary>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Firebase Real-Time Cloud Sync Card */}
          <div className="lg:col-span-5">
            <SuiteSectionCard
              title="Cloud Sync & Multi-Device State"
              subtitle="Firebase Authentication & Cloud Firestore real-time synchronization"
              rightSlot={
                isCloudConnected ? (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                    <Cloud className="w-3.5 h-3.5" />
                    Connected
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1">
                    <CloudOff className="w-3.5 h-3.5" />
                    Local Mode
                  </span>
                )
              }
            >
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                        {isCloudConnected
                          ? firebaseUser?.email || 'Authenticated Operator'
                          : 'Google Cloud Sync Not Connected'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isCloudConnected
                          ? `Workspace Rev #${cloudWorkspace?.syncRevision ?? 0} · ${cloudWorkspace?.updatedAtIso ? `Last synced ${new Date(cloudWorkspace.updatedAtIso).toLocaleTimeString()}` : 'Ready for first push'}`
                          : 'Sign in with Google to synchronize Payroll KPIs, Employee Master, Document Vault & Copilot Briefs.'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {!isCloudConnected ? (
                      <button
                        type="button"
                        disabled={cloudConnecting}
                        onClick={handleConnectAndSync}
                        className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {cloudConnecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <LogIn className="w-3.5 h-3.5" />
                        )}
                        Connect Google &amp; Sync
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={cloudSyncing}
                          onClick={handleSyncNow}
                          className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#1a3366] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {cloudSyncing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          Sync Now to Cloud
                        </button>
                        <button
                          type="button"
                          onClick={disconnectGoogle}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Disconnect
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {cloudError && (
                  <div className="p-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-[11px] space-y-1">
                    <div className="flex items-center justify-between font-bold">
                      <span>Cloud Sync Diagnostic</span>
                      <button type="button" onClick={clearCloudError} className="underline cursor-pointer">
                        Dismiss
                      </button>
                    </div>
                    <div className="font-mono break-all">{cloudError}</div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-[10.5px] text-slate-500 font-semibold">Cloud Staff</div>
                    <div className="text-base font-black font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061]">
                      {cloudEmployees.length}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-[10.5px] text-slate-500 font-semibold">Cloud Vault</div>
                    <div className="text-base font-black font-mono tabular-nums text-[#881337] dark:text-rose-300">
                      {cloudVaultDocs.length}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-[10.5px] text-slate-500 font-semibold">Saved Briefs</div>
                    <div className="text-base font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {cloudBriefs.length}
                    </div>
                  </div>
                </div>

                {cloudBriefs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Recent Cloud-Synced Copilot Briefs
                    </div>
                    <div className="space-y-1.5">
                      {cloudBriefs.slice(0, 4).map((b) => (
                        <div
                          key={b.briefId}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-bold text-[#881337] dark:text-rose-300">
                            <span className="truncate">{b.topic}</span>
                            <span className="text-[10px] font-mono text-slate-400">{b.modelName}</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                            {b.responseText}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </SuiteSectionCard>
          </div>

          {/* Server-Side Gemini AI Payroll & Compliance Copilot */}
          <div className="lg:col-span-7">
            <SuiteSectionCard
              title="Payroll & Statutory AI Copilot"
              subtitle="Server-side Gemini intelligence analyzing live approvals, statutory challans, TDS 24Q & Employee Master KYC readiness"
              rightSlot={
                <span className="text-[11px] font-mono font-bold text-[#0f2145] dark:text-[#f5d061] inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#881337]" />
                  gemini-4-hydrogen
                </span>
              }
            >
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={copilotLoading}
                    onClick={() =>
                      handleRunCopilot(
                        'Audit all pending leave, attendance, and payroll approvals and highlight immediate bottlenecks.',
                        'Approvals & Payroll Gate Audit'
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-[#fff1f2] hover:text-[#881337] font-semibold cursor-pointer"
                  >
                    Audit Approvals &amp; Payroll Gate
                  </button>
                  <button
                    type="button"
                    disabled={copilotLoading}
                    onClick={() =>
                      handleRunCopilot(
                        'Review TDS Sec. 192 / Cl. 392, EPF 15th, ESIC 15th, and PT/LWF due dates and compute immediate filing priorities.',
                        'Statutory Challan & 24Q Due Dates'
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-[#fff1f2] hover:text-[#881337] font-semibold cursor-pointer"
                  >
                    Statutory Challans &amp; Due Dates
                  </button>
                  <button
                    type="button"
                    disabled={copilotLoading}
                    onClick={() =>
                      handleRunCopilot(
                        'Evaluate Employee Master photo coverage, verified Document Vault completion, and onboarding control risks.',
                        'Employee Master & Vault Readiness'
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-[#fff1f2] hover:text-[#881337] font-semibold cursor-pointer"
                  >
                    Employee Master &amp; Vault Check
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRunCopilot();
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder="Ask Payroll AI Copilot about attendance, leave approvals, TDS 24Q, EPF/ESI deadlines..."
                    className="flex-1 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={copilotLoading}
                    className="min-h-[38px] px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {copilotLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Analyze with Copilot
                  </button>
                </form>

                {copilotError && (
                  <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs">
                    <strong>Copilot Notice:</strong> {copilotError}
                  </div>
                )}

                {copilotResult && (
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                            copilotResult.riskLevel === 'High'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                              : copilotResult.riskLevel === 'Moderate'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                          }`}
                        >
                          Risk Level: {copilotResult.riskLevel}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          Focus: {copilotFocus}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={!isCloudConnected || savingBrief}
                        onClick={handleSaveBriefToCloud}
                        title={
                          isCloudConnected
                            ? 'Save this Copilot brief to Firestore Cloud Sync'
                            : 'Connect Google Cloud Sync first to save briefs'
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#0f2145] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {savingBrief ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <BookmarkCheck className="w-3 h-3" />
                        )}
                        Save Brief to Cloud
                      </button>
                    </div>

                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                      {copilotResult.summary}
                    </p>

                    {copilotResult.statutoryAlerts && copilotResult.statutoryAlerts.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#881337] dark:text-rose-300">
                          Statutory Alerts
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                          {copilotResult.statutoryAlerts.map((al, i) => (
                            <li key={i}>{al}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {copilotResult.actionItems && copilotResult.actionItems.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                          Recommended Actions
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {copilotResult.actionItems.map((item, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {item.title}
                                </span>
                                <span className="text-[10px] font-mono font-bold text-[#881337]">
                                  {item.priority}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-slate-500 mt-0.5">
                                Owner: {item.ownerRole}
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                                {item.rationale}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </SuiteSectionCard>
          </div>
        </div>
      </CloudSyncErrorBoundary>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8">
          <SuiteSectionCard
            title="Department Headcount & Monthly CTC Benchmark"
            subtitle={canSalary ? 'Live Employee Master aggregation across practice departments' : 'Department headcount distribution'}
          >
            {deptPayrollChart.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-slate-400">
                Add employees in A. Employee Master to populate department analytics.
              </div>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={deptPayrollChart} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="dept" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) =>
                        name === 'payroll' && canSalary ? money(Number(val)) : String(val ?? '')
                      }
                    />
                    <Bar dataKey={canSalary ? 'payroll' : 'headcount'} fill="#268078" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </SuiteSectionCard>
        </div>

        <div className="lg:col-span-4">
          <SuiteSectionCard
            title="User Login Category Mix"
            subtitle="Admin · Manager · Team Leader · Articles"
          >
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={roleDistChart} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={36} outerRadius={64} paddingAngle={2}>
                    {roleDistChart.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1">
              {roleDistChart.map((d) => (
                <div key={d.name} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 dark:bg-slate-800">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </span>
                  <span className="font-mono font-bold">{d.value}</span>
                </div>
              ))}
            </div>
          </SuiteSectionCard>
        </div>
      </div>

      {/* Internal Announcements + Birthdays/Anniversaries + Employee Self Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <SuiteSectionCard
            title="Internal Firm Announcements"
            subtitle="Broadcast policy updates, statutory deadlines & team circulars (Admin & Manager)"
          >
            {canPostAnnouncement && (
              <form onSubmit={handleAddAnnouncement} className="mb-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title..."
                    className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900"
                  />
                  <select
                    value={annAudience}
                    onChange={(e) => setAnnAudience(e.target.value as any)}
                    className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    <option value="All Employees">All Employees</option>
                    <option value="Managers & Team Leaders">Managers &amp; Team Leaders</option>
                    <option value="Articles">Articles</option>
                    <option value="Department">Department Specific</option>
                  </select>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    placeholder="Message details (e.g. Monthly attendance cut-off is 28th at 6 PM)..."
                    className="flex-1 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900"
                  />
                  <select
                    value={annPriority}
                    onChange={(e) => setAnnPriority(e.target.value as any)}
                    className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Important">Important</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Post
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2">
              {announcements.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No active firm announcements posted yet.
                </div>
              ) : (
                announcements.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Megaphone className="w-3.5 h-3.5 text-[#881337]" />
                        <span className="font-bold text-slate-900 dark:text-slate-100">{a.title}</span>
                        <span className="text-[10px] font-bold uppercase text-slate-500">· {a.audience}</span>
                        {a.priority !== 'Normal' && (
                          <span className="text-[10px] font-bold text-rose-700 dark:text-rose-400">[{a.priority}]</span>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{a.message}</p>
                      <div className="text-[10px] text-slate-400">
                        By {a.postedBy} ({a.postedByRole}) · {new Date(a.postedAt).toLocaleString()}
                      </div>
                    </div>
                    {roleCat === 'Admin' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateState((prev) => ({
                            ...prev,
                            payrollAnnouncements: (prev.payrollAnnouncements || []).filter((x) => x.id !== a.id),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete announcement"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </SuiteSectionCard>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <SuiteSectionCard
            title="Birthday & Work Anniversary Alerts"
            subtitle="Upcoming team milestones from centralized Employee Master"
          >
            {celebrations.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                Add Date of Birth &amp; Joining Date in Employee Master to enable milestone alerts.
              </div>
            ) : (
              <div className="space-y-2">
                {celebrations.map((c) => (
                  <div key={c.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
                    <div className="flex items-center gap-2">
                      <Cake className="w-4 h-4 text-[#881337]" />
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">{c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.type}</div>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#0f2145] dark:text-amber-300">{c.date}</span>
                  </div>
                ))}
              </div>
            )}
          </SuiteSectionCard>

          {myEmployee && (
            <SuiteSectionCard
              title="Linked Employee Profile Snapshot"
              subtitle={`${myEmployee.empCode} · ${myEmployee.designation}`}
            >
              <div className="flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">{myEmployee.fullName}</div>
                  <div className="text-slate-500">{myEmployee.department} · Joined {myEmployee.doj}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateModule('employees', 'emp_id_card')}
                  className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  View My ID Card
                </button>
              </div>
            </SuiteSectionCard>
          )}
        </div>
      </div>
    </div>
  );
};
