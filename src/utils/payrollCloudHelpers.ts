import {
  AppState,
  PayrollEmployeeDocument,
  PayrollEmployeeRecord,
} from '../types';

export interface CloudWorkspaceSummaryInput {
  ownerId: string;
  firmName: string;
  clientCode: string;
  fy: string;
  syncRevision: number;
  totalEmployees: number;
  presentToday: number;
  absentToday: number;
  pendingLeaveApprovals: number;
  pendingAttendanceApprovals: number;
  latestMonth: string;
  monthlyPayrollNet: number;
  monthlyPayrollGross: number;
  pendingPayrollApprovals: number;
  nextStatutoryDue: string;
  pendingStatutoryLiability: number;
}

export interface PayrollDashboardSummaryMetrics {
  totalEmployees: number;
  activeEmployees: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  onLeaveToday: number;
  attendanceRatePct: number;
  pendingAttApprovals: number;
  pendingLeaveApps: number;
  latestMonth: string;
  monthlyPayrollNet: number;
  monthlyPayrollGross: number;
  pendingPayrollApprovals: number;
  statusBreakdown: {
    draft: number;
    verified: number;
    approved: number;
    paidOrLocked: number;
  };
  statutorySchedule: Array<{
    statute: 'TDS (Sec 192 / Cl. 392)' | 'EPF (ECR)' | 'ESIC' | 'PT & LWF';
    dueDayLabel: string;
    dueDate: string;
    daysRemaining: number;
    status: 'Paid' | 'Filed' | 'Reconciled' | 'Prepared' | 'Pending';
    payableAmount: number;
    isOverdue: boolean;
    isApproaching: boolean;
  }>;
  nextStatDueLabel: string;
  pendingStatAmt: number;
  pendingStatCount: number;
}

/**
 * Sanitizes any identifier so it strictly matches Firestore rule:
 * ^[a-zA-Z0-9_\-]+$ with length 1..128
 */
export function deriveSafeCloudId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_default`;
}

export function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : String(val ?? '').trim();
  const effective = s || fallback;
  return effective.slice(0, maxLen);
}

export function nonNegInt(val: unknown): number {
  const n = Math.round(Number(val) || 0);
  return n < 0 ? 0 : n;
}

export function nonNegNum(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function maskBankAccount(accNo?: string): string {
  const clean = String(accNo || '').replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`.slice(0, 32);
}

/**
 * Builds strict PayrollWorkspace fields matching firestore.rules isValidWorkspace().
 * Caller appends createdAt / updatedAt using serverTimestamp() or preserves existing createdAt.
 */
export function buildCloudWorkspaceFields(input: CloudWorkspaceSummaryInput) {
  return {
    ownerId: deriveSafeCloudId(input.ownerId, 'owner'),
    firmName: clampString(input.firmName, 160, 'TaxMaster Pro Practice'),
    clientCode: clampString(input.clientCode, 64, 'GENERAL'),
    fy: clampString(input.fy, 24, '2026-27').padEnd(4, '0'),
    syncRevision: nonNegInt(input.syncRevision),
    totalEmployees: nonNegInt(input.totalEmployees),
    presentToday: nonNegInt(input.presentToday),
    absentToday: nonNegInt(input.absentToday),
    pendingLeaveApprovals: nonNegInt(input.pendingLeaveApprovals),
    pendingAttendanceApprovals: nonNegInt(input.pendingAttendanceApprovals),
    latestMonth: clampString(input.latestMonth, 16, '2026-04').padEnd(4, '0'),
    monthlyPayrollNet: nonNegNum(input.monthlyPayrollNet),
    monthlyPayrollGross: nonNegNum(input.monthlyPayrollGross),
    pendingPayrollApprovals: nonNegInt(input.pendingPayrollApprovals),
    nextStatutoryDue: clampString(input.nextStatutoryDue, 80, '7th / 15th Next Month'),
    pendingStatutoryLiability: nonNegNum(input.pendingStatutoryLiability),
  };
}

/**
 * Builds strict CloudPayrollEmployee fields matching firestore.rules isValidEmployee().
 * Excludes raw base64 photoDataUrl & full bankAccountNo for PII/doc-size safety.
 */
export function buildCloudEmployeeFields(
  emp: PayrollEmployeeRecord,
  ownerId: string,
  workspaceId: string
) {
  const employeeId = deriveSafeCloudId(emp.id || emp.empCode, 'emp');
  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'ws'),
    employeeId,
    empCode: clampString(emp.empCode || employeeId, 40, 'EMP-000'),
    fullName: clampString(emp.fullName, 140, 'Unnamed Staff'),
    pan: clampString((emp.pan || '').toUpperCase(), 16, 'PENDINGPAN'),
    designation: clampString(emp.designation, 100, 'Executive'),
    department: clampString(emp.department, 100, 'Operations'),
    doj: clampString(emp.doj, 20, '2026-04-01').padEnd(4, '0'),
    status: clampString(emp.status || (emp.active ? 'Active' : 'Relieved'), 32, 'Active'),
    taxRegime: emp.taxRegime === 'Old' ? 'Old' : 'New',
    monthlyBasic: nonNegNum(emp.monthlyBasic),
    monthlyHra: nonNegNum(emp.monthlyHra),
    monthlyAllowances: nonNegNum(emp.monthlyAllowances),
    pfApplicable: Boolean(emp.pfApplicable),
    esiApplicable: Boolean(emp.esiApplicable),
    lwfApplicable: Boolean(emp.lwfApplicable),
    ptMonthly: nonNegNum(emp.ptMonthly),
    qrToken: clampString(emp.qrToken || `TMPRO-${emp.empCode || employeeId}`, 120, 'TMPRO-ID'),
    hasPhoto: Boolean(emp.photoDataUrl),
    active: emp.active !== false && emp.status !== 'Relieved',
  };

  if (emp.email?.trim()) payload.email = clampString(emp.email, 160);
  if (emp.phone?.trim()) payload.phone = clampString(emp.phone, 32);
  if (emp.dob?.trim()) payload.dob = clampString(emp.dob, 20);
  if (emp.employmentType?.trim()) payload.employmentType = clampString(emp.employmentType, 40);
  if (emp.workMode?.trim()) payload.workMode = clampString(emp.workMode, 40);
  if (emp.specialAllowance !== undefined) payload.specialAllowance = nonNegNum(emp.specialAllowance);
  if (emp.bankName?.trim()) payload.bankName = clampString(emp.bankName, 80);
  const maskedAcc = maskBankAccount(emp.bankAccountNo);
  if (maskedAcc) payload.bankAccountMasked = maskedAcc;
  if (emp.ifscCode?.trim()) payload.ifscCode = clampString(emp.ifscCode.toUpperCase(), 16);
  if (emp.linkedUserId?.trim()) payload.linkedUserId = clampString(emp.linkedUserId, 128);

  return { employeeId, payload };
}

/**
 * Builds strict CloudEmployeeDocumentMeta fields matching firestore.rules isValidVaultDoc().
 * Excludes raw base64 dataUrl; preserves central employeeId foreign key.
 */
export function buildCloudVaultDocFields(
  docItem: PayrollEmployeeDocument,
  ownerId: string,
  workspaceId: string
) {
  const docId = deriveSafeCloudId(docItem.id, 'doc');
  const employeeId = deriveSafeCloudId(docItem.employeeId || docItem.empCode, 'emp');
  const payload: Record<string, unknown> = {
    ownerId: deriveSafeCloudId(ownerId, 'owner'),
    workspaceId: deriveSafeCloudId(workspaceId, 'ws'),
    docId,
    employeeId,
    empCode: clampString(docItem.empCode, 40, 'EMP'),
    employeeName: clampString(docItem.employeeName, 140, 'Employee'),
    docCategory: clampString(docItem.docCategory, 60, 'Other'),
    title: clampString(docItem.title || docItem.fileName, 180, 'Document'),
    fileName: clampString(docItem.fileName, 180, 'document.pdf'),
    verified: Boolean(docItem.verified),
    uploadedAt: clampString(docItem.uploadedAt || new Date().toISOString(), 40, '2026-04-01'),
  };
  if (docItem.verifiedBy?.trim()) {
    payload.verifiedBy = clampString(docItem.verifiedBy, 120);
  }
  return { docId, payload };
}

export function buildCloudCopilotBriefFields(params: {
  briefId: string;
  ownerId: string;
  workspaceId: string;
  topic: string;
  promptSummary: string;
  responseText: string;
  modelName: string;
}) {
  const briefId = deriveSafeCloudId(params.briefId, 'brief');
  return {
    briefId,
    payload: {
      ownerId: deriveSafeCloudId(params.ownerId, 'owner'),
      workspaceId: deriveSafeCloudId(params.workspaceId, 'ws'),
      briefId,
      topic: clampString(params.topic, 120, 'Payroll & Statutory Copilot Advisory'),
      promptSummary: clampString(params.promptSummary, 600, 'Payroll compliance review'),
      responseText: clampString(params.responseText, 8000, 'No summary'),
      modelName: clampString(params.modelName, 64, 'gemini-4-hydrogen'),
    },
  };
}

function getNextMonthlyDueIso(dayOfMonth: number, refDateIso: string): string {
  const ref = new Date(`${refDateIso}T00:00:00Z`);
  if (Number.isNaN(ref.getTime())) return `${refDateIso.slice(0, 7)}-${String(dayOfMonth).padStart(2, '0')}`;
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const candidate = new Date(Date.UTC(y, m, dayOfMonth));
  if (candidate.getTime() < ref.getTime()) {
    const nextMonth = new Date(Date.UTC(y, m + 1, dayOfMonth));
    return nextMonth.toISOString().slice(0, 10);
  }
  return candidate.toISOString().slice(0, 10);
}

function diffDaysIso(targetIso: string, baseIso: string): number {
  const t = new Date(`${targetIso}T00:00:00Z`).getTime();
  const b = new Date(`${baseIso}T00:00:00Z`).getTime();
  if (Number.isNaN(t) || Number.isNaN(b)) return 0;
  return Math.round((t - b) / (24 * 60 * 60 * 1000));
}

export function computePayrollDashboardMetrics(
  state: AppState,
  todayIso = new Date().toISOString().slice(0, 10)
): PayrollDashboardSummaryMetrics {
  const employees = state.payrollEmployees || [];
  const attendance = state.payrollAttendanceRecords || [];
  const leaves = state.payrollLeaveRequests || [];
  const runs = state.payrollRuns || [];
  const challans = state.payrollStatutoryChallans || [];

  const activeEmps = employees.filter((e) => e.active && e.status !== 'Relieved');
  const todayAtt = attendance.filter((a) => a.date === todayIso);
  const presentToday = todayAtt.filter((a) =>
    ['Present', 'Late', 'WFH', 'Half-Day'].includes(a.status)
  ).length;
  const lateToday = todayAtt.filter((a) => a.status === 'Late' || a.lateMinutes > 0).length;
  const onLeaveToday = leaves.filter(
    (l) => l.status === 'Approved' && l.fromDate <= todayIso && l.toDate >= todayIso
  ).length;
  const absentToday = todayAtt.filter((a) => a.status === 'Absent').length;
  const attendanceRatePct =
    activeEmps.length > 0 ? Math.min(100, Math.round((presentToday / activeEmps.length) * 100)) : 100;

  const pendingAttApprovals = attendance.filter((a) => a.approvalStatus === 'Pending').length;
  const pendingLeaveApps = leaves.filter((l) => l.status === 'Pending').length;

  const currentMonth = todayIso.slice(0, 7);
  const latestMonth = runs.length > 0 ? runs[0].monthYear : currentMonth;
  const monthRuns = runs.filter((r) => r.monthYear === latestMonth);
  const monthlyPayrollNet = monthRuns.reduce((s, r) => s + (r.netPay || 0), 0);
  const monthlyPayrollGross = monthRuns.reduce((s, r) => s + (r.grossPay || 0), 0);

  const statusBreakdown = {
    draft: 0,
    verified: 0,
    approved: 0,
    paidOrLocked: 0,
  };
  for (const r of monthRuns) {
    if (r.verificationStatus === 'Paid' || r.verificationStatus === 'Locked') {
      statusBreakdown.paidOrLocked += 1;
    } else if (r.verificationStatus === 'Approved') {
      statusBreakdown.approved += 1;
    } else if (r.verificationStatus === 'Verified') {
      statusBreakdown.verified += 1;
    } else {
      statusBreakdown.draft += 1;
    }
  }

  const pendingPayrollApprovals = runs.filter(
    (r) =>
      r.verificationStatus !== 'Approved' &&
      r.verificationStatus !== 'Paid' &&
      r.verificationStatus !== 'Locked'
  ).length;

  const pendingStatPayments = challans.filter((c) => c.status === 'Pending' || c.status === 'Prepared');
  const pendingStatAmt = pendingStatPayments.reduce(
    (s, c) => s + Math.max(0, (c.totalPayable || 0) - (c.amountPaid || 0)),
    0
  );

  const findStatRow = (
    statuteMatch: string[],
    label: PayrollDashboardSummaryMetrics['statutorySchedule'][number]['statute'],
    dueDay: number,
    dueDayLabel: string
  ) => {
    const matched = challans
      .filter((c) => statuteMatch.includes(c.statute))
      .sort((a, b) => b.monthYear.localeCompare(a.monthYear));
    const latest = matched[0];
    const dueDate = latest?.dueDate || getNextMonthlyDueIso(dueDay, todayIso);
    const status = latest?.status || 'Pending';
    const payableAmount = latest ? Math.max(0, (latest.totalPayable || 0) - (latest.amountPaid || 0)) : 0;
    const daysRemaining = diffDaysIso(dueDate, todayIso);
    const isSettled = status === 'Paid' || status === 'Filed' || status === 'Reconciled';
    return {
      statute: label,
      dueDayLabel,
      dueDate,
      daysRemaining,
      status,
      payableAmount,
      isOverdue: !isSettled && daysRemaining < 0,
      isApproaching: !isSettled && daysRemaining >= 0 && daysRemaining <= 7,
    };
  };

  const statutorySchedule = [
    findStatRow(['TDS-24Q'], 'TDS (Sec 192 / Cl. 392)', 7, '7th of Next Month'),
    findStatRow(['EPF'], 'EPF (ECR)', 15, '15th of Next Month'),
    findStatRow(['ESI'], 'ESIC', 15, '15th of Next Month'),
    findStatRow(['PT', 'LWF'], 'PT & LWF', 20, 'Last Day / 15th Semi-Annual'),
  ];

  const nextStatDue = challans
    .filter((c) => c.status !== 'Paid' && c.status !== 'Filed' && c.status !== 'Reconciled')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  return {
    totalEmployees: employees.length,
    activeEmployees: activeEmps.length,
    presentToday,
    absentToday,
    lateToday,
    onLeaveToday,
    attendanceRatePct,
    pendingAttApprovals,
    pendingLeaveApps,
    latestMonth,
    monthlyPayrollNet,
    monthlyPayrollGross,
    pendingPayrollApprovals,
    statusBreakdown,
    statutorySchedule,
    nextStatDueLabel: nextStatDue ? `${nextStatDue.statute} (${nextStatDue.dueDate})` : '7th / 15th Next Month',
    pendingStatAmt,
    pendingStatCount: pendingStatPayments.length,
  };
}
