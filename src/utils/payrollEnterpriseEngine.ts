import {
  AppUser,
  AppUserRole,
  PayrollAttendanceRecord,
  PayrollAttendanceSummary,
  PayrollDepartment,
  PayrollDesignation,
  PayrollEmployeeRecord,
  PayrollHolidayRecord,
  PayrollLeaveRequest,
  PayrollLeaveType,
  PayrollMonthlyRun,
  PayrollPolicyConfig,
  PayrollRoleCategory,
  PayrollStatutoryChallan,
  SuiteId,
  UserActionPermissions,
} from '../types';
import { computeOldVsNewTax } from './practiceSuites';

const uid = (): string =>
  'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);

/* ============================================================================
 * 1. ROLE NORMALIZATION & DEFAULT-DENY RBAC ENGINE
 * ==========================================================================*/

export function isSuperAdminRole(role?: AppUserRole | string): boolean {
  return String(role || '').trim() === 'Super Admin';
}

export function isAdminRole(role?: AppUserRole | string): boolean {
  const r = String(role || '').trim();
  return r === 'Super Admin' || r === 'Admin';
}

export function getSecurityClearanceLevel(role?: AppUserRole | string): number {
  const r = String(role || '').trim();
  if (r === 'Super Admin') return 4;
  if (r === 'Admin') return 3;
  if (r === 'Manager' || r === 'Reviewer') return 2;
  return 1;
}

export function normalizeRoleCategory(role?: AppUserRole | string): PayrollRoleCategory {
  if (role === 'Super Admin' || role === 'Admin') return 'Admin';
  if (role === 'Manager' || role === 'Reviewer') return 'Manager';
  if (role === 'Team Leader') return 'Team Leader';
  return 'Articles';
}

export function getDefaultActionPermissions(role?: AppUserRole | string): UserActionPermissions {
  const cat = normalizeRoleCategory(role);
  if (cat === 'Super Admin' || cat === 'Admin') {
    return {
      view: true,
      add: true,
      edit: true,
      delete: true,
      approve: true,
      print: true,
      download: true,
      salaryAccess: true,
      statutoryAccess: true,
    };
  }
  if (cat === 'Manager') {
    return {
      view: true,
      add: true,
      edit: true,
      delete: false,
      approve: true,
      print: true,
      download: true,
      salaryAccess: true,
      statutoryAccess: true,
    };
  }
  if (cat === 'Team Leader') {
    return {
      view: true,
      add: true,
      edit: true,
      delete: false,
      approve: false,
      print: true,
      download: false,
      salaryAccess: false,
      statutoryAccess: false,
    };
  }
  // Default-deny baseline for Articles / Staff: self-service + basic view/apply only
  return {
    view: true,
    add: false,
    edit: false,
    delete: false,
    approve: false,
    print: true,
    download: false,
    salaryAccess: false,
    statutoryAccess: false,
  };
}

export function isUserPermissionExpired(user?: Partial<AppUser> | null): boolean {
  if (!user) return true;
  if (user.permissionDuration !== 'Temporary' || !user.permissionExpiresAt) return false;
  const expiryMs = new Date(user.permissionExpiresAt).getTime();
  if (Number.isNaN(expiryMs)) return false;
  // Treat date-only strings as end of that day
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(user.permissionExpiresAt);
  const adjustedExpiry = isDateOnly ? expiryMs + 24 * 60 * 60 * 1000 - 1 : expiryMs;
  return Date.now() > adjustedExpiry;
}

export function getEffectiveActionPermissions(
  user?: Partial<AppUser> | null
): UserActionPermissions {
  if (!user || !user.active || user.canLogin === false || isUserPermissionExpired(user)) {
    return {
      view: false,
      add: false,
      edit: false,
      delete: false,
      approve: false,
      print: false,
      download: false,
      salaryAccess: false,
      statutoryAccess: false,
    };
  }
  const cat = normalizeRoleCategory(user.roleCategory || user.role);
  if (cat === 'Super Admin' || cat === 'Admin') {
    return getDefaultActionPermissions('Admin');
  }
  const defaults = getDefaultActionPermissions(cat);
  const custom = user.actionPermissions;
  if (!custom) return defaults;
  return {
    view: Boolean(custom.view),
    add: Boolean(custom.add),
    edit: Boolean(custom.edit),
    delete: Boolean(custom.delete),
    approve: Boolean(custom.approve),
    print: Boolean(custom.print),
    download: Boolean(custom.download),
    salaryAccess: Boolean(custom.salaryAccess),
    statutoryAccess: Boolean(custom.statutoryAccess),
  };
}

export function hasUserPermission(
  user: Partial<AppUser> | null | undefined,
  action: keyof UserActionPermissions
): boolean {
  return Boolean(getEffectiveActionPermissions(user)[action]);
}

export function getDefaultPayrollAllowedMenus(role?: AppUserRole | string): string[] {
  const cat = normalizeRoleCategory(role);
  if (cat === 'Super Admin' || cat === 'Admin') {
    return [
      'dashboard',
      'employees',
      'login_access',
      'attendance',
      'leave',
      'runs',
      'tds24q',
      'tasks_perf',
      'payroll_reports',
    ];
  }
  if (cat === 'Manager') {
    return [
      'dashboard',
      'employees',
      'attendance',
      'leave',
      'runs',
      'tds24q',
      'tasks_perf',
      'payroll_reports',
    ];
  }
  if (cat === 'Team Leader') {
    return ['dashboard', 'attendance', 'leave', 'tasks_perf', 'payroll_reports'];
  }
  // Articles: default-deny restricted to Dashboard, Attendance (apply/regularise), Leave (apply), Tasks (daily work), Reports/Self-Service
  return ['dashboard', 'attendance', 'leave', 'tasks_perf', 'payroll_reports'];
}

export function canUserAccessPayrollMenu(
  user: Partial<AppUser> | null | undefined,
  menuId: string
): boolean {
  if (!user || !user.active || user.canLogin === false || isUserPermissionExpired(user)) {
    return false;
  }
  const cat = normalizeRoleCategory(user.roleCategory || user.role);
  if (cat === 'Super Admin' || cat === 'Admin') return true;
  if (menuId === 'login_access') {
    // Only explicit Admin or explicit allowedMenus grant can open login/RBAC control
    const explicit = user.allowedMenus?.payroll;
    return Array.isArray(explicit) ? explicit.includes('login_access') : false;
  }
  const explicitList = user.allowedMenus?.payroll;
  if (Array.isArray(explicitList) && explicitList.length > 0) {
    return explicitList.includes(menuId);
  }
  return getDefaultPayrollAllowedMenus(cat).includes(menuId);
}

export function validateAdminPermissionMutation(
  actor: Partial<AppUser> | null | undefined
): { allowed: boolean; reason?: string } {
  if (!actor || !actor.active || actor.canLogin === false || isUserPermissionExpired(actor)) {
    return { allowed: false, reason: 'Active authenticated administrator session is required.' };
  }
  const cat = normalizeRoleCategory(actor.roleCategory || actor.role);
  if (cat !== 'Super Admin' && cat !== 'Admin') {
    return {
      allowed: false,
      reason: 'Security Policy: Only Administrators can modify roles, logins, or access permissions.',
    };
  }
  return { allowed: true };
}

/* ============================================================================
 * 2. DEFAULT MASTER DATA & POLICY CONFIG BUILDERS
 * ==========================================================================*/

export function defaultPayrollPolicyConfig(): PayrollPolicyConfig {
  return {
    shiftStartTime: '09:30',
    shiftEndTime: '18:30',
    graceMinutes: 15,
    halfDayThresholdHours: 4.5,
    fullDayHours: 8,
    weeklyOffDays: [0], // Sunday off by default (customizable to include Saturday [0, 6])
    overtimeMultiplier: 1.5,
    latePenaltyEveryN: 3,
    defaultPtState: 'Maharashtra',
    salaryCalcBasis: 'Calendar Days',
    autoMarkAttendanceOnLogin: true,
  };
}

export function defaultPayrollDepartments(): PayrollDepartment[] {
  return [
    { id: 'dept-tax', code: 'GENERAL', deptCode: 'TAX', name: 'Direct & International Tax', costCentre: 'CC-TAX', active: true },
    { id: 'dept-gst', code: 'GENERAL', deptCode: 'GST', name: 'GST & Indirect Tax', costCentre: 'CC-GST', active: true },
    { id: 'dept-tds', code: 'GENERAL', deptCode: 'TDS', name: 'TDS / TCS Compliance', costCentre: 'CC-TDS', active: true },
    { id: 'dept-audit', code: 'GENERAL', deptCode: 'AUD', name: 'Statutory & Tax Audit', costCentre: 'CC-AUD', active: true },
    { id: 'dept-acct', code: 'GENERAL', deptCode: 'ACC', name: 'Accounting & Payroll Advisory', costCentre: 'CC-ACC', active: true },
    { id: 'dept-admin', code: 'GENERAL', deptCode: 'ADM', name: 'Practice Administration & HR', costCentre: 'CC-ADM', active: true },
  ];
}

export function defaultPayrollDesignations(): PayrollDesignation[] {
  return [
    { id: 'des-partner', code: 'GENERAL', title: 'Principal Partner', grade: 'L1', roleCategory: 'Admin', defaultBasePay: 120000, active: true },
    { id: 'des-mgr', code: 'GENERAL', title: 'Audit & Tax Manager', grade: 'L2', roleCategory: 'Manager', defaultBasePay: 65000, active: true },
    { id: 'des-tl', code: 'GENERAL', title: 'Team Leader / Senior Executive', grade: 'L3', roleCategory: 'Team Leader', defaultBasePay: 42000, active: true },
    { id: 'des-exec', code: 'GENERAL', title: 'Accounts & Compliance Executive', grade: 'L4', roleCategory: 'Team Leader', defaultBasePay: 28000, active: true },
    { id: 'des-art', code: 'GENERAL', title: 'CA Article Assistant', grade: 'A1', roleCategory: 'Articles', defaultBasePay: 12000, active: true },
  ];
}

export function defaultPayrollLeaveTypes(): PayrollLeaveType[] {
  return [
    { id: 'lv-cl', code: 'GENERAL', name: 'Casual Leave', shortCode: 'CL', annualQuota: 12, paid: true, carryForward: false, encashable: false, active: true },
    { id: 'lv-sl', code: 'GENERAL', name: 'Sick Leave', shortCode: 'SL', annualQuota: 8, paid: true, carryForward: false, encashable: false, active: true },
    { id: 'lv-el', code: 'GENERAL', name: 'Earned / Privilege Leave', shortCode: 'EL', annualQuota: 15, paid: true, carryForward: true, encashable: true, active: true },
    { id: 'lv-co', code: 'GENERAL', name: 'Compensatory Off', shortCode: 'CO', annualQuota: 12, paid: true, carryForward: false, encashable: false, active: true },
    { id: 'lv-lwp', code: 'GENERAL', name: 'Leave Without Pay', shortCode: 'LWP', annualQuota: 365, paid: false, carryForward: false, encashable: false, active: true },
  ];
}

export function defaultPayrollHolidays(fy: string): PayrollHolidayRecord[] {
  const yr = parseInt((fy || '2026').slice(0, 4), 10) || 2026;
  return [
    { id: `hol-${yr}-1`, date: `${yr}-05-01`, name: 'Maharashtra / Labour Day', holidayType: 'State / Festival', optional: false },
    { id: `hol-${yr}-2`, date: `${yr}-08-15`, name: 'Independence Day', holidayType: 'National', optional: false },
    { id: `hol-${yr}-3`, date: `${yr}-10-02`, name: 'Gandhi Jayanti', holidayType: 'National', optional: false },
    { id: `hol-${yr + 1}-4`, date: `${yr + 1}-01-26`, name: 'Republic Day', holidayType: 'National', optional: false },
  ];
}

/* ============================================================================
 * 3. ATTENDANCE EVALUATION & MONTHLY VERIFICATION GATE
 * ==========================================================================*/

export function parseTimeToMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm.trim())) return null;
  const [hStr, mStr] = hhmm.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function evaluateAttendanceEntry(params: {
  date: string;
  inTime: string;
  outTime?: string;
  policy: PayrollPolicyConfig;
  holidays?: PayrollHolidayRecord[];
  isWfh?: boolean;
}): {
  workedHours: number;
  overtimeHours: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  status: PayrollAttendanceRecord['status'];
} {
  const { date, inTime, outTime, policy, holidays = [], isWfh } = params;
  const isHoliday = holidays.some((h) => h.date === date);
  const dayOfWeek = new Date(`${date}T00:00:00`).getDay();
  const isWeeklyOff = (policy.weeklyOffDays || [0]).includes(dayOfWeek);

  const shiftStartMins = parseTimeToMinutes(policy.shiftStartTime) ?? 9 * 60 + 30;
  const shiftEndMins = parseTimeToMinutes(policy.shiftEndTime) ?? 18 * 60 + 30;
  const inMins = parseTimeToMinutes(inTime);
  const outMins = parseTimeToMinutes(outTime);

  if (inMins === null) {
    return {
      workedHours: 0,
      overtimeHours: 0,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      status: isHoliday ? 'Holiday' : isWeeklyOff ? 'Weekly Off' : 'Absent',
    };
  }

  const lateMinutes = Math.max(0, inMins - (shiftStartMins + (policy.graceMinutes || 0)));
  const effectiveOut = outMins !== null && outMins >= inMins ? outMins : shiftEndMins;
  const workedMins = Math.max(0, effectiveOut - inMins);
  const workedHours = Number((workedMins / 60).toFixed(2));
  const earlyLeaveMinutes = outMins !== null ? Math.max(0, shiftEndMins - outMins) : 0;

  const shiftDurationHours = Math.max(1, (shiftEndMins - shiftStartMins) / 60);
  const overtimeHours =
    workedHours > shiftDurationHours
      ? Number((workedHours - shiftDurationHours).toFixed(2))
      : 0;

  let status: PayrollAttendanceRecord['status'] = 'Present';
  if (isWfh) {
    status = 'WFH';
  } else if (workedHours < (policy.halfDayThresholdHours || 4.5)) {
    status = 'Half-Day';
  } else if (lateMinutes > 0) {
    status = 'Late';
  } else if (isHoliday) {
    status = 'Holiday';
  } else if (isWeeklyOff) {
    status = 'Weekly Off';
  }

  return {
    workedHours,
    overtimeHours,
    lateMinutes,
    earlyLeaveMinutes,
    status,
  };
}

export function getDaysInMonth(monthYear: string): number {
  const [yStr, mStr] = (monthYear || '2026-04').split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 4;
  return new Date(y, m, 0).getDate();
}

export function summarizeMonthlyAttendance(params: {
  employee: PayrollEmployeeRecord;
  monthYear: string;
  attendanceRecords: PayrollAttendanceRecord[];
  leaveRequests: PayrollLeaveRequest[];
  policy: PayrollPolicyConfig;
  holidays?: PayrollHolidayRecord[];
}): PayrollAttendanceSummary {
  const { employee, monthYear, attendanceRecords, leaveRequests, policy, holidays = [] } = params;
  const calDays = getDaysInMonth(monthYear);
  const workingDays =
    policy.salaryCalcBasis === '26 Days'
      ? 26
      : policy.salaryCalcBasis === '30 Days'
      ? 30
      : calDays;

  const empMonthAtt = attendanceRecords.filter(
    (a) => a.employeeId === employee.id && a.monthYear === monthYear
  );

  // Paid & LWP leaves overlapping this month
  const approvedLeaves = leaveRequests.filter(
    (l) =>
      l.employeeId === employee.id &&
      l.status === 'Approved' &&
      (l.fromDate.startsWith(monthYear) || l.toDate.startsWith(monthYear))
  );

  const paidLeaveDays = approvedLeaves
    .filter((l) => l.paid)
    .reduce((acc, l) => acc + (Number(l.days) || 0), 0);
  const explicitLwp = approvedLeaves
    .filter((l) => !l.paid)
    .reduce((acc, l) => acc + (Number(l.days) || 0), 0);

  if (empMonthAtt.length === 0) {
    // No punch logs recorded yet -> default calendar working assumption unless explicit LWP
    const holidayCount = holidays.filter((h) => h.date.startsWith(monthYear)).length;
    const basePresent = Math.max(0, workingDays - explicitLwp - paidLeaveDays);
    return {
      workingDays,
      presentDays: basePresent,
      paidLeaveDays,
      lwpDays: explicitLwp,
      halfDays: 0,
      lateCount: 0,
      overtimeHours: 0,
      verifiedDays: basePresent + holidayCount,
      pendingVerificationDays: 0,
      allVerified: true,
    };
  }

  let presentDays = 0;
  let halfDays = 0;
  let absentDays = 0;
  let lateCount = 0;
  let overtimeHours = 0;
  let verifiedDays = 0;
  let pendingVerificationDays = 0;

  empMonthAtt.forEach((rec) => {
    if (rec.approvalStatus === 'Approved') verifiedDays += 1;
    else if (rec.approvalStatus === 'Pending') pendingVerificationDays += 1;

    if (rec.status === 'Present' || rec.status === 'WFH' || rec.status === 'Holiday' || rec.status === 'Weekly Off') {
      presentDays += 1;
    } else if (rec.status === 'Late') {
      presentDays += 1;
      lateCount += 1;
    } else if (rec.status === 'Half-Day') {
      halfDays += 1;
      presentDays += 0.5;
    } else if (rec.status === 'Absent') {
      absentDays += 1;
    }
    overtimeHours += Number(rec.overtimeHours) || 0;
  });

  // Apply weekly-off / paid days credit when only working day logs are captured
  const weeklyOffCount = Array.from({ length: calDays }, (_, idx) => {
    const dayStr = `${monthYear}-${String(idx + 1).padStart(2, '0')}`;
    const dow = new Date(`${dayStr}T00:00:00`).getDay();
    const isOff = (policy.weeklyOffDays || [0]).includes(dow);
    const hasLog = empMonthAtt.some((a) => a.date === dayStr);
    return isOff && !hasLog ? 1 : 0;
  }).reduce<number>((a, b) => a + b, 0);

  const latePenaltyDays =
    policy.latePenaltyEveryN > 0
      ? Math.floor(lateCount / policy.latePenaltyEveryN) * 0.5
      : 0;

  const totalLwp = Number((explicitLwp + absentDays + latePenaltyDays).toFixed(2));
  const totalPresent = Math.min(
    workingDays,
    Number((presentDays + (policy.salaryCalcBasis === 'Calendar Days' ? weeklyOffCount : 0)).toFixed(2))
  );

  return {
    workingDays,
    presentDays: totalPresent,
    paidLeaveDays,
    lwpDays: totalLwp,
    halfDays,
    lateCount,
    overtimeHours: Number(overtimeHours.toFixed(2)),
    verifiedDays,
    pendingVerificationDays,
    allVerified: pendingVerificationDays === 0,
  };
}

/* ============================================================================
 * 4. INDIAN STATUTORY CALCULATION & ATTENDANCE-LINKED PAYROLL ENGINE
 * ==========================================================================*/

export function computeProfessionalTaxIndia(
  grossMonthly: number,
  ptState: PayrollPolicyConfig['defaultPtState'],
  monthNumber?: number
): number {
  if (grossMonthly <= 0) return 0;
  switch (ptState) {
    case 'Delhi':
      return 0;
    case 'Karnataka':
      return grossMonthly >= 25000 ? 200 : 0;
    case 'Gujarat':
      return grossMonthly >= 12000 ? 200 : 0;
    case 'West Bengal':
      if (grossMonthly > 40000) return 200;
      if (grossMonthly > 25000) return 150;
      if (grossMonthly > 15000) return 130;
      if (grossMonthly > 10000) return 110;
      return 0;
    case 'Tamil Nadu':
      return grossMonthly >= 12500 ? 208 : 0;
    case 'Maharashtra':
    default:
      if (grossMonthly <= 7500) return 0;
      if (grossMonthly <= 10000) return 175;
      return monthNumber === 2 ? 300 : 200; // Feb is ₹300 in MH (₹2,500/yr cap)
  }
}

export function computeLwfAmounts(
  lwfApplicable: boolean | undefined,
  ptState: PayrollPolicyConfig['defaultPtState']
): { employee: number; employer: number } {
  if (!lwfApplicable) return { employee: 0, employer: 0 };
  if (ptState === 'Maharashtra') return { employee: 25, employer: 75 };
  if (ptState === 'Karnataka') return { employee: 20, employer: 40 };
  if (ptState === 'Gujarat') return { employee: 6, employer: 12 };
  return { employee: 15, employer: 30 };
}

export function computeAttendanceLinkedMonthlyRun(params: {
  employee: PayrollEmployeeRecord;
  monthYear: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  attendanceSummary: PayrollAttendanceSummary;
  policy: PayrollPolicyConfig;
  capEpfWage?: boolean;
  arrears?: number;
  bonusIncentive?: number;
  otherDeductions?: number;
}): PayrollMonthlyRun {
  const {
    employee,
    monthYear,
    governingAct,
    attendanceSummary,
    policy,
    capEpfWage = true,
    arrears = 0,
    bonusIncentive = 0,
    otherDeductions = 0,
  } = params;

  const workingDays = Math.max(1, attendanceSummary.workingDays);
  const payableDays = Math.max(0, Math.min(workingDays, workingDays - attendanceSummary.lwpDays));
  const payFactor = payableDays / workingDays;

  const baseMonthlyGross =
    (Number(employee.monthlyBasic) || 0) +
    (Number(employee.monthlyHra) || 0) +
    (Number(employee.monthlyAllowances) || 0) +
    (Number(employee.specialAllowance) || 0);

  const basicPay = Math.round((Number(employee.monthlyBasic) || 0) * payFactor);
  const hraPay = Math.round((Number(employee.monthlyHra) || 0) * payFactor);
  const allowancePay = Math.round(
    ((Number(employee.monthlyAllowances) || 0) + (Number(employee.specialAllowance) || 0)) * payFactor
  );

  const fullShiftHourlyRate = baseMonthlyGross / (workingDays * Math.max(1, policy.fullDayHours || 8));
  const overtimePay = Math.round(
    (attendanceSummary.overtimeHours || 0) * fullShiftHourlyRate * (policy.overtimeMultiplier || 1.5)
  );
  const lwpDeduction = Math.max(0, Math.round(baseMonthlyGross - (basicPay + hraPay + allowancePay)));

  const grossPay =
    basicPay + hraPay + allowancePay + overtimePay + Math.round(arrears) + Math.round(bonusIncentive);

  // EPF: 12% Employee, 12% Employer (split 3.67% EPF + 8.33% EPS)
  const epfWage = capEpfWage ? Math.min(15000, basicPay) : basicPay;
  const epfEmployee = employee.pfApplicable ? Math.round(epfWage * 0.12) : 0;
  const epfEmployer = employee.pfApplicable ? Math.round(epfWage * 0.12) : 0;

  // ESI: 0.75% Employee, 3.25% Employer (eligible if gross salary <= 21,000)
  const esiEligible = employee.esiApplicable && grossPay > 0 && grossPay <= 21000;
  const esiEmployee = esiEligible ? Math.ceil(grossPay * 0.0075) : 0;
  const esiEmployer = esiEligible ? Math.ceil(grossPay * 0.0325) : 0;

  const monthNum = Number((monthYear || '2026-04').split('-')[1]) || 4;
  const profTax =
    employee.ptMonthly > 0
      ? employee.ptMonthly
      : computeProfessionalTaxIndia(grossPay, policy.defaultPtState, monthNum);

  const lwf = computeLwfAmounts(employee.lwfApplicable, policy.defaultPtState);

  // Annualized TDS projection under governing IT Act (Sec 192 / Cl. 392)
  const annualGrossProjected =
    baseMonthlyGross * 12 +
    (Number(employee.perquisitesAnnual) || 0) +
    Math.round(arrears) +
    Math.round(bonusIncentive) +
    overtimePay;
  const taxCmp = computeOldVsNewTax({
    category: 'Individual (<60)',
    salaryIncome: annualGrossProjected,
    housePropertyIncome: 0,
    businessIncome: 0,
    capitalGains: 0,
    otherSources: 0,
    deductions80C: Number(employee.declared80C) || 0,
    deductions80D: Number(employee.declared80D) || 0,
    deductionsOther: employee.taxRegime === 'Old' ? Math.round((Number(employee.monthlyHra) || 0) * 12 * 0.4) : 0,
  });
  const selectedAnnualTax =
    employee.taxRegime === 'Old' ? taxCmp.oldTotalTax : taxCmp.newTotalTax;
  const tdsDeducted = Math.round(selectedAnnualTax / 12);

  const netPay = Math.max(
    0,
    grossPay - epfEmployee - esiEmployee - profTax - lwf.employee - tdsDeducted - Math.round(otherDeductions)
  );

  const fyStart = monthNum >= 4 ? Number(monthYear.slice(0, 4)) : Number(monthYear.slice(0, 4)) - 1;
  const fy = `${fyStart}-${String(fyStart + 1).slice(2)}`;

  return {
    id: uid(),
    code: employee.code || 'GENERAL',
    fy,
    monthYear,
    governingAct,
    employeeId: employee.id,
    employeeName: employee.fullName,
    empCode: employee.empCode,
    department: employee.department,
    pan: employee.pan,
    grossPay,
    basicPay,
    hraPay,
    allowancePay,
    arrears: Math.round(arrears),
    bonusIncentive: Math.round(bonusIncentive),
    overtimePay,
    lwpDeduction,
    otherDeductions: Math.round(otherDeductions),
    epfEmployee,
    epfEmployer,
    esiEmployee,
    esiEmployer,
    profTax,
    lwfEmployee: lwf.employee,
    lwfEmployer: lwf.employer,
    tdsDeducted,
    netPay,
    tdsSectionRef: governingAct === 'ACT_2025' ? 'Cl. 392 (IT Act 2025)' : 'Sec 192 (IT Act 1961)',
    attendanceSummary,
    verificationStatus: attendanceSummary.allVerified ? 'Draft' : 'Draft',
    locked: false,
    status: 'Processed',
  };
}

export function buildStatutoryChallansFromRuns(
  runs: PayrollMonthlyRun[],
  monthYear: string,
  fy: string
): PayrollStatutoryChallan[] {
  const monthRuns = runs.filter((r) => r.monthYear === monthYear);
  if (monthRuns.length === 0) return [];
  const [yStr, mStr] = monthYear.split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 4;
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  const padM = String(nextMonth).padStart(2, '0');

  const epfEmp = monthRuns.reduce((s, r) => s + (r.epfEmployee || 0), 0);
  const epfEr = monthRuns.reduce((s, r) => s + (r.epfEmployer || r.epfEmployee || 0), 0);
  const esiEmp = monthRuns.reduce((s, r) => s + (r.esiEmployee || 0), 0);
  const esiEr = monthRuns.reduce((s, r) => s + (r.esiEmployer || Math.round((r.esiEmployee || 0) * (3.25 / 0.75))), 0);
  const ptTotal = monthRuns.reduce((s, r) => s + (r.profTax || 0), 0);
  const lwfEmp = monthRuns.reduce((s, r) => s + (r.lwfEmployee || 0), 0);
  const lwfEr = monthRuns.reduce((s, r) => s + (r.lwfEmployer || 0), 0);
  const tdsTotal = monthRuns.reduce((s, r) => s + (r.tdsDeducted || 0), 0);

  const code = monthRuns[0]?.code || 'GENERAL';
  const list: PayrollStatutoryChallan[] = [];

  if (tdsTotal > 0) {
    list.push({
      id: `stat-tds-${monthYear}`,
      code,
      fy,
      monthYear,
      statute: 'TDS-24Q',
      dueDate: `${nextYear}-${padM}-07`,
      employeeShare: tdsTotal,
      employerShare: 0,
      totalPayable: tdsTotal,
      amountPaid: 0,
      challanOrTrrn: '',
      status: 'Pending',
      notes: 'Monthly Salary TDS Deposit (Challan 281)',
    });
  }
  if (epfEmp + epfEr > 0) {
    list.push({
      id: `stat-epf-${monthYear}`,
      code,
      fy,
      monthYear,
      statute: 'EPF',
      dueDate: `${nextYear}-${padM}-15`,
      employeeShare: epfEmp,
      employerShare: epfEr,
      totalPayable: epfEmp + epfEr,
      amountPaid: 0,
      challanOrTrrn: '',
      status: 'Pending',
      notes: 'EPFO ECR Combined Challan (12% + 12%)',
    });
  }
  if (esiEmp + esiEr > 0) {
    list.push({
      id: `stat-esi-${monthYear}`,
      code,
      fy,
      monthYear,
      statute: 'ESI',
      dueDate: `${nextYear}-${padM}-15`,
      employeeShare: esiEmp,
      employerShare: esiEr,
      totalPayable: esiEmp + esiEr,
      amountPaid: 0,
      challanOrTrrn: '',
      status: 'Pending',
      notes: 'ESIC Monthly Contribution (0.75% + 3.25%)',
    });
  }
  if (ptTotal > 0) {
    list.push({
      id: `stat-pt-${monthYear}`,
      code,
      fy,
      monthYear,
      statute: 'PT',
      dueDate: `${nextYear}-${padM}-30`,
      employeeShare: ptTotal,
      employerShare: 0,
      totalPayable: ptTotal,
      amountPaid: 0,
      challanOrTrrn: '',
      status: 'Pending',
      notes: 'State Professional Tax Monthly Return',
    });
  }
  if (lwfEmp + lwfEr > 0) {
    list.push({
      id: `stat-lwf-${monthYear}`,
      code,
      fy,
      monthYear,
      statute: 'LWF',
      dueDate: `${nextYear}-${padM}-30`,
      employeeShare: lwfEmp,
      employerShare: lwfEr,
      totalPayable: lwfEmp + lwfEr,
      amountPaid: 0,
      challanOrTrrn: '',
      status: 'Pending',
      notes: 'Labour Welfare Fund Contribution',
    });
  }
  return list;
}

/* ============================================================================
 * 5. BIOMETRIC PUNCH LOG PARSER & BANK NEFT EXPORT FORMATTER
 * ==========================================================================*/

export function parseBiometricCsvLogs(
  csvText: string,
  employees: PayrollEmployeeRecord[],
  policy: PayrollPolicyConfig,
  holidays: PayrollHolidayRecord[] = []
): { records: PayrollAttendanceRecord[]; unmatchedCodes: string[] } {
  const lines = (csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const records: PayrollAttendanceRecord[] = [];
  const unmatched = new Set<string>();

  lines.forEach((line, idx) => {
    const cols = line.split(/[,\t;|]+/).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) return;
    if (idx === 0 && /emp|code|id/i.test(cols[0]) && /date/i.test(cols[1])) return;

    const empCodeRaw = cols[0].toUpperCase();
    const dateRaw = cols[1];
    const inTime = cols[2];
    const outTime = cols[3] || '';
    const deviceHint = cols[4] || 'Bio-Main';

    const emp = employees.find(
      (e) => e.empCode.toUpperCase() === empCodeRaw || e.id.toUpperCase() === empCodeRaw
    );
    if (!emp) {
      unmatched.add(empCodeRaw);
      return;
    }

    // Normalize DD/MM/YYYY or YYYY-MM-DD -> YYYY-MM-DD
    let dateIso = dateRaw;
    const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(dateRaw);
    if (dmy) {
      dateIso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return;

    const evalRes = evaluateAttendanceEntry({
      date: dateIso,
      inTime,
      outTime,
      policy,
      holidays,
    });

    records.push({
      id: uid(),
      code: emp.code || 'GENERAL',
      employeeId: emp.id,
      empCode: emp.empCode,
      employeeName: emp.fullName,
      department: emp.department,
      date: dateIso,
      monthYear: dateIso.slice(0, 7),
      inTime,
      outTime,
      workedHours: evalRes.workedHours,
      overtimeHours: evalRes.overtimeHours,
      lateMinutes: evalRes.lateMinutes,
      earlyLeaveMinutes: evalRes.earlyLeaveMinutes,
      status: evalRes.status,
      source: 'Biometric',
      approvalStatus: 'Pending',
      remarks: `Biometric Sync (${deviceHint})`,
    });
  });

  return { records, unmatchedCodes: Array.from(unmatched) };
}

export function buildBankNeftCsvContent(
  runs: PayrollMonthlyRun[],
  employees: PayrollEmployeeRecord[],
  monthYear: string
): string {
  const header = [
    'Payment_Mode',
    'Beneficiary_EmpCode',
    'Beneficiary_Name',
    'Account_Number',
    'IFSC_Code',
    'Bank_Name',
    'Net_Salary_INR',
    'Salary_Month',
    'Narration',
  ];
  const rows = runs.map((r) => {
    const emp = employees.find((e) => e.id === r.employeeId);
    const mode = r.netPay >= 200000 ? 'RTGS' : 'NEFT';
    return [
      mode,
      emp?.empCode || r.empCode || '',
      `"${(emp?.fullName || r.employeeName || '').replace(/"/g, '""')}"`,
      emp?.bankAccountNo || 'PENDING-AC',
      emp?.ifscCode || 'PENDING-IFSC',
      `"${(emp?.bankName || 'Bank Transfer').replace(/"/g, '""')}"`,
      r.netPay.toFixed(2),
      monthYear,
      `SALARY-${monthYear}-${emp?.empCode || r.empCode || ''}`,
    ].join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

/* ============================================================================
 * 6. DETERMINISTIC SVG QR CODE GENERATOR FOR EMPLOYEE ID CARD (NO EXTERNAL API)
 * ==========================================================================*/

export function generateDeterministicQrMatrix(payload: string, size = 21): boolean[][] {
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  // Place 7x7 finder patterns in 3 corners (top-left, top-right, bottom-left)
  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[r0 + r][c0 + c] = isBorder || isInner;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  // Deterministic PRNG seeded by payload FNV-1a hash
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 8 && c < 8) ||
        (r < 8 && c >= size - 8) ||
        (r >= size - 8 && c < 8) ||
        r === 6 ||
        c === 6;
      if (inFinder) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      matrix[r][c] = (hash >>> 0) % 2 === 1;
    }
  }
  return matrix;
}
