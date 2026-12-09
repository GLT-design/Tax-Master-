import React, { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollEmployeeRecord,
  PayrollMonthlyRun,
} from '../types';
import {
  SUITE_MENU_BLUEPRINTS,
  SuiteMenuBlueprint,
  SuiteSubAction,
  SuiteSubMenuItem,
} from '../config/suiteMenus';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import {
  canUserAccessPayrollMenu,
  isUserPermissionExpired,
  normalizeRoleCategory,
} from '../utils/payrollEnterpriseEngine';
import { PayrollDashboardPanel } from './payroll/PayrollDashboardPanel';
import { getAuraCardProps } from '../utils/aura3d';
import { EmployeeAdminPanel, EmployeeAdminSubKey } from './payroll/EmployeeAdminPanel';
import { UserLoginAccessPanel, LoginAccessSubKey } from './payroll/UserLoginAccessPanel';
import { AttendanceManagementPanel, AttendanceSubKey } from './payroll/AttendanceManagementPanel';
import { LeaveManagementPanel, LeaveSubKey } from './payroll/LeaveManagementPanel';
import { SalaryPayrollPanel, SalaryPayrollSubKey } from './payroll/SalaryPayrollPanel';
import { PayrollStatutoryPanel, StatutorySubKey } from './payroll/PayrollStatutoryPanel';
import { TaskPerformancePanel, TaskPerfSubKey } from './payroll/TaskPerformancePanel';
import {
  PayrollReportsSelfServicePanel,
  ReportsSelfSubKey,
} from './payroll/PayrollReportsSelfServicePanel';
import {
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardCheck,
  FileSpreadsheet,
  LayoutDashboard,
  ListChecks,
  Lock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Scale,
  Search,
  ShieldCheck,
  UsersRound,
  X,
} from 'lucide-react';

interface PayrollSuiteWorkspaceProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onSaveEmployee: (emp: PayrollEmployeeRecord) => void;
  onDeleteEmployee: (id: string) => void;
  onLogPayrollRun: (runs: PayrollMonthlyRun[]) => void;
  onDeletePayrollRun: (id: string) => void;
  currentUser?: AppUser | null;
  subFocus?: { subItemId: string; subAction?: SuiteSubAction; seq: number } | null;
  onUpdateState?: (updater: (prev: AppState) => AppState) => void;
}

const VALID_PAYROLL_TABS = [
  'dashboard',
  'employees',
  'login_access',
  'attendance',
  'leave',
  'runs',
  'tds24q',
  'tasks_perf',
  'payroll_reports',
] as const;

type PayrollMenuId = (typeof VALID_PAYROLL_TABS)[number];

const MENU_ICON_MAP: Record<PayrollMenuId, React.ReactNode> = {
  dashboard: <LayoutDashboard className="w-4 h-4 shrink-0" />,
  employees: <UsersRound className="w-4 h-4 shrink-0" />,
  login_access: <ShieldCheck className="w-4 h-4 shrink-0" />,
  attendance: <CalendarClock className="w-4 h-4 shrink-0" />,
  leave: <ClipboardCheck className="w-4 h-4 shrink-0" />,
  runs: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
  tds24q: <Scale className="w-4 h-4 shrink-0" />,
  tasks_perf: <ListChecks className="w-4 h-4 shrink-0" />,
  payroll_reports: <Printer className="w-4 h-4 shrink-0" />,
};

export const PayrollSuiteWorkspace: React.FC<PayrollSuiteWorkspaceProps> = ({
  state,
  activeTab,
  onChangeTab,
  onSaveEmployee,
  onDeleteEmployee,
  onLogPayrollRun,
  onDeletePayrollRun,
  currentUser = null,
  subFocus = null,
  onUpdateState,
}) => {
  const { ui, clients = [], deductors = [] } = state;
  const activeClient = ui.client || clients[0]?.code || deductors[0]?.code || 'GENERAL';

  const yearMode = ui.yearMode || 'fy';
  const resolution = useMemo(
    () => determineGoverningTaxAct({ fy: ui.fy, yearMode, ty: ui.ty }),
    [ui.fy, yearMode, ui.ty]
  );

  // Inner module sub-tabs
  const [empSub, setEmpSub] = useState<EmployeeAdminSubKey>('emp_master');
  const [loginSub, setLoginSub] = useState<LoginAccessSubKey>('usr_admin');
  const [attSub, setAttSub] = useState<AttendanceSubKey>('att_daily');
  const [leaveSub, setLeaveSub] = useState<LeaveSubKey>('lv_apply');
  const [salarySub, setSalarySub] = useState<SalaryPayrollSubKey>('pay_processing');
  const [statSub, setStatSub] = useState<StatutorySubKey>('stat_form16');
  const [taskSub, setTaskSub] = useState<TaskPerfSubKey>('tsk_allocate');
  const [reportSub, setReportSub] = useState<ReportsSelfSubKey>('rep_suite');
  const [preselectedEmpForLogin, setPreselectedEmpForLogin] = useState<string | null>(null);

  // Organized A-H Sidebar controls
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    employees: true,
    login_access: false,
    attendance: false,
    leave: false,
    runs: false,
    tds24q: false,
    tasks_perf: false,
    payroll_reports: false,
  });

  const safeUpdateState = useMemo(
    () =>
      onUpdateState ||
      ((updater: (prev: AppState) => AppState) => {
        void updater;
      }),
    [onUpdateState]
  );

  const applySubKey = (subKey: string) => {
    if (subKey.startsWith('emp_')) setEmpSub(subKey as EmployeeAdminSubKey);
    else if (subKey.startsWith('usr_')) setLoginSub(subKey as LoginAccessSubKey);
    else if (subKey.startsWith('att_')) setAttSub(subKey as AttendanceSubKey);
    else if (subKey.startsWith('lv_')) setLeaveSub(subKey as LeaveSubKey);
    else if (subKey.startsWith('pay_') && subKey !== 'pay_backup')
      setSalarySub(subKey as SalaryPayrollSubKey);
    else if (subKey.startsWith('stat_')) setStatSub(subKey as StatutorySubKey);
    else if (subKey.startsWith('tsk_')) setTaskSub(subKey as TaskPerfSubKey);
    else if (subKey === 'rep_suite' || subKey === 'ess_portal' || subKey === 'pay_backup')
      setReportSub(subKey as ReportsSelfSubKey);
  };

  const navigateModule = (menuId: string, subKey?: string) => {
    if (!canUserAccessPayrollMenu(currentUser, menuId)) return;
    if (subKey) {
      applySubKey(subKey);
    }
    setExpandedGroups((prev) => ({ ...prev, [menuId]: true }));
    onChangeTab(menuId);
    setMobileNavOpen(false);
  };

  // Sync SuiteShell sidebar or external subFocus clicks into the exact submodule panel
  useEffect(() => {
    if (!subFocus || subFocus.subAction?.kind !== 'payroll_sub') return;
    applySubKey(subFocus.subAction.value);
  }, [subFocus]);

  const resolvedTab: PayrollMenuId = VALID_PAYROLL_TABS.includes(activeTab as PayrollMenuId)
    ? (activeTab as PayrollMenuId)
    : 'dashboard';

  // Auto-expand active A-H category when resolvedTab changes
  useEffect(() => {
    if (resolvedTab !== 'dashboard') {
      setExpandedGroups((prev) => (prev[resolvedTab] ? prev : { ...prev, [resolvedTab]: true }));
    }
  }, [resolvedTab]);

  // Organized A-H structure driven by SUITE_MENU_BLUEPRINTS.payroll + RBAC
  const blueprintSections = useMemo<SuiteMenuBlueprint[]>(() => {
    const raw = SUITE_MENU_BLUEPRINTS.payroll || [];
    return raw.filter((item) => canUserAccessPayrollMenu(currentUser, item.id));
  }, [currentUser]);

  const dashboardItem = useMemo(
    () => blueprintSections.find((s) => s.id === 'dashboard') || null,
    [blueprintSections]
  );

  const categoryGroups = useMemo(
    () => blueprintSections.filter((s) => s.id !== 'dashboard'),
    [blueprintSections]
  );

  const badgeCounts = useMemo<Record<string, number>>(() => {
    return {
      employees: (state.payrollEmployees || []).length,
      login_access: (state.appUsers || []).filter((u) => u.active).length,
      attendance: (state.payrollAttendanceRecords || []).length,
      leave: (state.payrollLeaveRequests || []).filter((l) => l.status === 'Pending').length,
      runs: (state.payrollRuns || []).length,
      tds24q: (state.payrollStatutoryChallans || []).length,
      tasks_perf: (state.payrollTasks || []).filter((t) => t.status !== 'Completed').length,
      payroll_reports: 12,
    };
  }, [
    state.payrollEmployees,
    state.appUsers,
    state.payrollAttendanceRecords,
    state.payrollLeaveRequests,
    state.payrollRuns,
    state.payrollStatutoryChallans,
    state.payrollTasks,
  ]);

  const activeSubKeyMap: Record<string, string> = {
    employees: empSub,
    login_access: loginSub,
    attendance: attSub,
    leave: leaveSub,
    runs: salarySub,
    tds24q: statSub,
    tasks_perf: taskSub,
    payroll_reports: reportSub,
  };

  const filteredCategoryGroups = useMemo<SuiteMenuBlueprint[]>(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return categoryGroups;
    const out: SuiteMenuBlueprint[] = [];
    for (const cat of categoryGroups) {
      const catMatches =
        cat.label.toLowerCase().includes(q) || cat.description.toLowerCase().includes(q);
      const matchingChildren = (cat.children || []).filter(
        (ch) =>
          ch.label.toLowerCase().includes(q) ||
          ch.description.toLowerCase().includes(q)
      );
      if (catMatches || matchingChildren.length > 0) {
        out.push({
          ...cat,
          children: catMatches ? cat.children || [] : matchingChildren,
        });
      }
    }
    return out;
  }, [categoryGroups, navSearch]);

  const activeSectionMeta = useMemo(
    () => blueprintSections.find((s) => s.id === resolvedTab) || null,
    [blueprintSections, resolvedTab]
  );

  const activeChildMeta = useMemo<SuiteSubMenuItem | null>(() => {
    if (!activeSectionMeta?.children?.length) return null;
    const activeVal = activeSubKeyMap[resolvedTab];
    return (
      activeSectionMeta.children.find((ch) => ch.subAction?.value === activeVal) || null
    );
  }, [activeSectionMeta, resolvedTab, empSub, loginSub, attSub, leaveSub, salarySub, statSub, taskSub, reportSub]);

  const allExpanded = useMemo(
    () => categoryGroups.length > 0 && categoryGroups.every((g) => Boolean(expandedGroups[g.id])),
    [categoryGroups, expandedGroups]
  );

  const toggleAllGroups = () => {
    const next = !allExpanded;
    const updated: Record<string, boolean> = {};
    categoryGroups.forEach((g) => {
      updated[g.id] = next;
    });
    setExpandedGroups(updated);
  };

  const isAuthorizedForResolvedTab = canUserAccessPayrollMenu(currentUser, resolvedTab);
  const roleLabel = currentUser
    ? `${currentUser.name} · ${normalizeRoleCategory(currentUser.roleCategory || currentUser.role)}`
    : 'Unauthenticated';

  if (
    !currentUser ||
    !currentUser.active ||
    currentUser.canLogin === false ||
    isUserPermissionExpired(currentUser)
  ) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
        <Lock className="w-9 h-9 text-[#881337] mx-auto" />
        <h3 className="text-base font-black text-slate-900 dark:text-slate-100">
          Payroll &amp; Employee Access Suspended or Expired
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Your operator login is currently disabled, inactive, or its temporary permission window has expired. Contact a Principal Partner / Admin to renew access.
        </p>
      </div>
    );
  }

  const renderSidebarContent = (compact: boolean) => (
    <div className="space-y-3">
      {/* Sidebar Header */}
      <div className="p-2.5 rounded-xl bg-[#0a1733]/90 border border-[#d4af37]/35 space-y-2">
        <div className="flex items-center justify-end gap-2">
          <div className="flex items-center gap-1 ml-auto shrink-0">
            {!compact && (
              <button
                type="button"
                onClick={toggleAllGroups}
                title={allExpanded ? 'Collapse all A–H categories' : 'Expand all A–H categories'}
                aria-label={allExpanded ? 'Collapse all A–H categories' : 'Expand all A–H categories'}
                className="p-1.5 rounded-lg bg-white/10 border border-white/20 text-blue-100 hover:text-[#f5d061] hover:bg-white/20 cursor-pointer"
              >
                {allExpanded ? (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarCompact((c) => !c)}
              title={compact ? 'Expand A–H Menu Sidebar' : 'Collapse to Compact Icon Rail'}
              aria-label={compact ? 'Expand A–H Menu Sidebar' : 'Collapse to Compact Icon Rail'}
              className="hidden lg:inline-flex p-1.5 rounded-lg bg-white/10 border border-white/20 text-[#f5d061] hover:bg-white/20 cursor-pointer"
            >
              {compact ? (
                <PanelLeftOpen className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {!compact && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-blue-200/75 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Filter A–H modules..."
              aria-label="Filter Payroll A–H modules"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-white/20 bg-[#142c5c] text-xs text-white placeholder:text-blue-200/65 focus:outline-none focus:border-[#f5d061]"
            />
          </div>
        )}
      </div>

      {/* Command Desk Entry */}
      {dashboardItem && (
        <div className="relative group/flyout">
          <button
            type="button"
            onClick={() => navigateModule('dashboard')}
            title={dashboardItem.description}
            aria-current={resolvedTab === 'dashboard' ? 'page' : undefined}
            className={`w-full min-h-[40px] flex items-center ${
              compact ? 'justify-center px-2' : 'justify-between px-3'
            } py-2 rounded-lg border text-xs transition cursor-pointer ${
              resolvedTab === 'dashboard'
                ? 'bg-gradient-to-r from-[#881337] to-[#9f1239] text-white border-[#f5d061]/60 font-bold shadow-xs'
                : 'bg-[#163063]/75 border-[#2c5094]/80 text-blue-50 font-semibold hover:bg-white/15 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {MENU_ICON_MAP.dashboard}
              {!compact && <span className="truncate">Command Desk</span>}
            </span>
          </button>
        </div>
      )}

      {/* Organized A–H Expandable / Collapsible Categories */}
      <nav aria-label="Payroll Organized A–H Categories" className="space-y-1.5">
        {filteredCategoryGroups.length === 0 ? (
          <div className="p-3 text-center text-[11px] text-blue-200/75">
            No matching modules for &ldquo;{navSearch}&rdquo;.
          </div>
        ) : (
          filteredCategoryGroups.map((cat) => {
            const isCatActive = resolvedTab === cat.id;
            const isExpanded = Boolean(navSearch.trim()) || Boolean(expandedGroups[cat.id]);
            const children = cat.children || [];
            const countBadge = badgeCounts[cat.id];
            const activeSubVal = activeSubKeyMap[cat.id];
            const icon = MENU_ICON_MAP[cat.id as PayrollMenuId] || (
              <LayoutDashboard className="w-4 h-4 shrink-0" />
            );

            if (compact) {
              return (
                <div key={cat.id} className="relative group/flyout">
                  <button
                    type="button"
                    onClick={() => navigateModule(cat.id)}
                    aria-current={isCatActive ? 'page' : undefined}
                    aria-label={cat.label}
                    title={`${cat.label} — ${cat.description}`}
                    className={`w-full min-h-[40px] flex items-center justify-center rounded-lg border transition cursor-pointer ${
                      isCatActive
                        ? 'bg-gradient-to-r from-[#881337] to-[#9f1239] text-white border-[#f5d061]/60 shadow-sm'
                        : 'border-transparent text-blue-100 hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    {icon}
                  </button>
                  {/* Hover Flyout Submodules */}
                  <div className="hidden group-hover/flyout:block group-focus-within/flyout:block absolute left-full top-0 ml-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-[#0f2145]/25 dark:border-slate-700 shadow-2xl p-2.5 z-50">
                    <button
                      type="button"
                      onClick={() => navigateModule(cat.id)}
                      className="w-full text-left font-bold text-xs text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      {cat.label}
                    </button>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 mb-2">
                      {cat.description}
                    </p>
                    <div className="space-y-0.5 border-t border-slate-200 dark:border-slate-800 pt-1.5">
                      {children.map((ch) => {
                        const chActive = isCatActive && ch.subAction?.value === activeSubVal;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => navigateModule(ch.targetMenuId, ch.subAction?.value)}
                            className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] cursor-pointer transition ${
                              chActive
                                ? 'bg-[#881337] text-white font-bold'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-[#fff1f2] hover:text-[#881337] dark:hover:bg-slate-800'
                            }`}
                          >
                            {ch.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={cat.id}
                className={`rounded-xl border transition-colors ${
                  isCatActive
                    ? 'border-[#f5d061]/55 bg-gradient-to-r from-[#881337]/85 to-[#19356b]/90 shadow-sm'
                    : 'border-[#274888]/75 bg-[#152e5f]/75'
                }`}
              >
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => navigateModule(cat.id)}
                    aria-current={isCatActive ? 'page' : undefined}
                    title={cat.description}
                    className={`flex-1 min-w-0 min-h-[40px] flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs rounded-l-xl cursor-pointer transition ${
                      isCatActive
                        ? 'text-white font-bold'
                        : 'text-blue-50 font-semibold hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={
                          isCatActive
                            ? 'text-[#f5d061]'
                            : 'text-blue-200'
                        }
                      >
                        {icon}
                      </span>
                      <span className="truncate">{cat.label}</span>
                    </span>
                    {countBadge !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                          isCatActive
                            ? 'bg-[#f5d061] text-[#0f2145]'
                            : 'bg-white/15 text-blue-100'
                        }`}
                      >
                        {countBadge}
                      </span>
                    )}
                  </button>
                  {children.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => ({ ...prev, [cat.id]: !isExpanded }))
                      }
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${cat.label}`}
                      className="px-2 flex items-center justify-center rounded-r-xl text-blue-200 hover:text-[#f5d061] cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {isExpanded && children.length > 0 && (
                  <div className="px-2 pb-2 pt-1 border-t border-white/15 space-y-0.5">
                    {children.map((sub) => {
                      const subVal = sub.subAction?.value;
                      const isSubActive = isCatActive && subVal === activeSubVal;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => navigateModule(sub.targetMenuId, subVal)}
                          title={sub.description}
                          className={`w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-[11.5px] transition cursor-pointer flex items-center justify-between gap-2 ${
                            isSubActive
                              ? 'bg-[#881337] text-white border border-[#f5d061]/55 font-bold shadow-2xs'
                              : 'text-blue-100 hover:bg-white/12 hover:text-white font-medium'
                          }`}
                        >
                          <span className="truncate">{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start">
      {/* Mobile / Tablet A-H Navigator Bar */}
      <div className="w-full lg:hidden bg-gradient-to-r from-[#0f2145] to-[#173369] text-white rounded-xl border border-[#1f3d75] p-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          aria-expanded={mobileNavOpen}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#881337] border border-[#f5d061]/50 text-white text-xs font-bold cursor-pointer"
        >
          {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span>Payroll A–H Menu</span>
        </button>
        <div className="text-right min-w-0">
          <div className="text-xs font-bold text-[#f5d061] truncate">
            {activeSectionMeta?.label || 'Command Desk'}
          </div>
          {activeChildMeta && (
            <div className="text-[11px] text-blue-100 truncate">
              {activeChildMeta.label}
            </div>
          )}
        </div>
      </div>

      {mobileNavOpen && (
        <div className="w-full lg:hidden bg-gradient-to-b from-[#0f2145] to-[#0b1b3a] text-white rounded-xl border border-[#1f3d75] p-3">
          {renderSidebarContent(false)}
        </div>
      )}

      {/* Desktop Organized A-H Expandable / Collapsible Sidebar — Mixed Blue, Burgundy & Gold */}
      <aside
        aria-label="Payroll & Employee Statutory Compliance A–H Sidebar"
        className={`no-print hidden lg:block shrink-0 bg-gradient-to-b from-[#0f2145] via-[#132b59] to-[#0b1b3a] text-white rounded-xl border border-[#1f3d75] p-2.5 shadow-sm transition-all duration-150 lg:sticky lg:top-4 ${
          sidebarCompact ? 'w-[72px]' : 'w-72'
        }`}
      >
        {renderSidebarContent(sidebarCompact)}
      </aside>

      {/* Main Payroll & Statutory Module Workspace */}
      <div className="flex-1 min-w-0 w-full space-y-4 aura-stage">
        {/* Active A-H Category & Governing Act Context Bar */}
        <div
          {...getAuraCardProps(1.8, -2, 1.002)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs"
        >
          <div className="aura-card-content flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="font-bold text-[#881337] dark:text-rose-300">
              {activeSectionMeta?.label || 'HR, Login & Payroll Command Desk'}
            </span>
            {activeChildMeta && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-semibold text-[#0f2145] dark:text-[#f5d061]">
                  {activeChildMeta.label}
                </span>
              </>
            )}
          </div>
          <div className="aura-card-content flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300">
            <span>
              Entity: <strong className="text-slate-900 dark:text-slate-100">{activeClient}</strong>
            </span>
            <span>·</span>
            <span>
              Statute:{' '}
              <strong className="text-[#0f2145] dark:text-[#f5d061]">
                {resolution.governingAct === 'ACT_2025' ? 'IT Act 2025 (Cl. 392)' : 'IT Act 1961 (Sec. 192)'}
              </strong>
            </span>
          </div>
        </div>

        {!isAuthorizedForResolvedTab ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
            <Lock className="w-8 h-8 text-[#881337] mx-auto" />
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Module Access Restricted (Default-Deny RBAC)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
              Your assigned role ({normalizeRoleCategory(currentUser.roleCategory || currentUser.role)}) does not have permission to open this module. Request explicit authorization under User Login &amp; Access Control.
            </p>
            <button
              type="button"
              onClick={() => onChangeTab('dashboard')}
              className="px-4 py-2 rounded-lg bg-[#881337] text-white text-xs font-bold hover:bg-[#6d0f2c] cursor-pointer"
            >
              Return to Command Desk
            </button>
          </div>
        ) : resolvedTab === 'dashboard' ? (
          <PayrollDashboardPanel
            state={state}
            currentUser={currentUser}
            onNavigateModule={navigateModule}
            onUpdateState={safeUpdateState}
          />
        ) : resolvedTab === 'employees' ? (
          <EmployeeAdminPanel
            state={state}
            currentUser={currentUser}
            activeSub={empSub}
            onChangeSub={setEmpSub}
            activeClient={activeClient}
            onSaveEmployee={onSaveEmployee}
            onDeleteEmployee={onDeleteEmployee}
            onUpdateState={safeUpdateState}
            onCreateLoginForEmployee={(emp) => {
              setPreselectedEmpForLogin(emp.id);
              setLoginSub('usr_create');
              onChangeTab('login_access');
            }}
          />
        ) : resolvedTab === 'login_access' ? (
          <UserLoginAccessPanel
            state={state}
            currentUser={currentUser}
            activeSub={loginSub}
            onChangeSub={setLoginSub}
            preselectedEmployeeId={preselectedEmpForLogin}
            onUpdateState={safeUpdateState}
          />
        ) : resolvedTab === 'attendance' ? (
          <AttendanceManagementPanel
            state={state}
            currentUser={currentUser}
            activeSub={attSub}
            onChangeSub={setAttSub}
            onUpdateState={safeUpdateState}
          />
        ) : resolvedTab === 'leave' ? (
          <LeaveManagementPanel
            state={state}
            currentUser={currentUser}
            activeSub={leaveSub}
            onChangeSub={setLeaveSub}
            onUpdateState={safeUpdateState}
          />
        ) : resolvedTab === 'runs' ? (
          <SalaryPayrollPanel
            state={state}
            currentUser={currentUser}
            activeSub={salarySub}
            onChangeSub={setSalarySub}
            governingAct={resolution.governingAct}
            onLogPayrollRun={onLogPayrollRun}
            onDeletePayrollRun={onDeletePayrollRun}
            onUpdateState={safeUpdateState}
          />
        ) : resolvedTab === 'tds24q' ? (
          <PayrollStatutoryPanel
            state={state}
            currentUser={currentUser}
            activeSub={statSub}
            onChangeSub={setStatSub}
            governingAct={resolution.governingAct}
            onUpdateState={safeUpdateState}
          />
        ) : resolvedTab === 'tasks_perf' ? (
          <TaskPerformancePanel
            state={state}
            currentUser={currentUser}
            activeSub={taskSub}
            onChangeSub={setTaskSub}
            onUpdateState={safeUpdateState}
          />
        ) : (
          <PayrollReportsSelfServicePanel
            state={state}
            currentUser={currentUser}
            activeSub={reportSub}
            onChangeSub={setReportSub}
            onUpdateState={safeUpdateState}
            onNavigateModule={navigateModule}
          />
        )}
      </div>
    </div>
  );
};
