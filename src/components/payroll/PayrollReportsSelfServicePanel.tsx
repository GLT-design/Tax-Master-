import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { AppState, AppUser } from '../../types';
import { hasUserPermission } from '../../utils/payrollEnterpriseEngine';
import { money } from '../../utils/tds';
import { decodeUploadedTextBuffer } from '../../utils/xmlFinancialEngine';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import {
  CalendarCheck,
  Database,
  Download,
  FileSpreadsheet,
  Printer,
  Upload,
  UserCheck,
} from 'lucide-react';

export type ReportsSelfSubKey = 'rep_suite' | 'ess_portal' | 'pay_backup';

interface PayrollReportsSelfServicePanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: ReportsSelfSubKey;
  onChangeSub: (sub: ReportsSelfSubKey) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onNavigateModule: (menuId: string, subKey?: string) => void;
}

const REPORTS_CATALOG = [
  { id: 'emp_master', title: '1. Employee Master Report', desc: 'Complete employee directory, PAN, bank, statutory UAN/ESIC & regime' },
  { id: 'login_logout', title: '2. User Login & Logout Report', desc: 'Chronological sign-in, sign-out & active session log' },
  { id: 'att_daily', title: '3. Daily Attendance Report', desc: 'Daily punch in/out, late minutes & worked hours' },
  { id: 'att_monthly', title: '4. Monthly Attendance Report', desc: 'Employee-wise payable days, LWP & OT summary' },
  { id: 'leave_summary', title: '5. Leave Summary Report', desc: 'CL, SL, EL, Comp-Off & LWP applications & balances' },
  { id: 'overtime', title: '6. Overtime Report', desc: 'Verified overtime hours & overtime payout register' },
  { id: 'salary_reg', title: '7. Employee-wise Salary Register', desc: 'Monthly Gross, EPF, ESI, PT, LWF, TDS & Net Pay' },
  { id: 'dept_payroll', title: '8. Department-wise Payroll', desc: 'Cost-centre & department total payroll cost breakdown' },
  { id: 'statutory', title: '9. Statutory Compliance Report', desc: 'EPF, ESI, PT, LWF & Sec 192 / Cl. 392 Challan summary' },
  { id: 'emp_activity', title: '10. Employee Activity Report', desc: 'Tasks assigned, hours logged & activity audit trail' },
  { id: 'user_perms', title: '11. User Permission Report', desc: 'RBAC matrix: roles, suite locks, client restrictions & expiry' },
  { id: 'cost_analysis', title: '12. Payroll Cost Analysis', desc: 'CTC vs employer statutory share (EPF+ESI+LWF) cost variance' },
];

export const PayrollReportsSelfServicePanel: React.FC<PayrollReportsSelfServicePanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  onUpdateState,
  onNavigateModule,
}) => {
  const { notify } = useUiFeedback();
  const canDownload = hasUserPermission(currentUser, 'download');
  const canPrint = hasUserPermission(currentUser, 'print');
  const canSalary = hasUserPermission(currentUser, 'salaryAccess');

  const employees = state.payrollEmployees || [];
  const runs = state.payrollRuns || [];
  const attendance = state.payrollAttendanceRecords || [];
  const leaves = state.payrollLeaveRequests || [];
  const users = state.appUsers || [];
  const challans = state.payrollStatutoryChallans || [];
  const tasks = state.payrollTasks || [];
  const loginEvents = state.authLoginEvents || [];

  const [selectedReport, setSelectedReport] = useState(REPORTS_CATALOG[0].id);

  const buildReportRows = (reportId: string): Array<Record<string, any>> => {
    switch (reportId) {
      case 'emp_master':
        return employees.map((e) => ({
          EmpCode: e.empCode,
          Name: e.fullName,
          Department: e.department,
          Designation: e.designation,
          PAN: e.pan,
          DOJ: e.doj,
          Status: e.status || 'Active',
          MonthlyCTC: canSalary ? (e.monthlyBasic || 0) + (e.monthlyHra || 0) + (e.monthlyAllowances || 0) : 'Restricted',
        }));
      case 'login_logout':
        return loginEvents.map((ev) => ({
          Timestamp: ev.timestamp,
          Username: ev.username,
          User: ev.userName,
          Role: ev.role,
          Event: ev.eventType,
        }));
      case 'att_daily':
        return attendance.map((a) => ({
          Date: a.date,
          EmpCode: a.empCode,
          Name: a.employeeName,
          InTime: a.inTime,
          OutTime: a.outTime || '-',
          WorkedHrs: a.workedHours,
          Status: a.status,
          Approval: a.approvalStatus,
        }));
      case 'att_monthly':
      case 'overtime':
        return attendance
          .filter((a) => (reportId === 'overtime' ? a.overtimeHours > 0 : true))
          .map((a) => ({
            Month: a.monthYear,
            EmpCode: a.empCode,
            Name: a.employeeName,
            Date: a.date,
            WorkedHrs: a.workedHours,
            OT_Hrs: a.overtimeHours,
            Status: a.status,
          }));
      case 'leave_summary':
        return leaves.map((l) => ({
          EmpCode: l.empCode,
          Name: l.employeeName,
          Type: l.leaveTypeCode,
          From: l.fromDate,
          To: l.toDate,
          Days: l.days,
          Paid: l.paid ? 'Paid' : 'LWP',
          Status: l.status,
        }));
      case 'salary_reg':
      case 'cost_analysis':
        if (!canSalary) return [{ Note: 'Salary Access restricted for this login role' }];
        return runs.map((r) => ({
          Month: r.monthYear,
          EmpCode: r.empCode || '',
          Name: r.employeeName,
          Gross: r.grossPay,
          EPF_EE: r.epfEmployee,
          EPF_ER: r.epfEmployer || r.epfEmployee,
          ESI_EE: r.esiEmployee,
          PT: r.profTax,
          TDS: r.tdsDeducted,
          NetPay: r.netPay,
        }));
      case 'dept_payroll': {
        if (!canSalary) return [{ Note: 'Salary Access restricted for this login role' }];
        const map = new Map<string, { Department: string; Employees: number; MonthlyGross: number }>();
        employees.forEach((e) => {
          const d = e.department || 'General';
          const cur = map.get(d) || { Department: d, Employees: 0, MonthlyGross: 0 };
          cur.Employees += 1;
          cur.MonthlyGross += (e.monthlyBasic || 0) + (e.monthlyHra || 0) + (e.monthlyAllowances || 0);
          map.set(d, cur);
        });
        return Array.from(map.values());
      }
      case 'statutory':
        return challans.map((c) => ({
          Month: c.monthYear,
          Statute: c.statute,
          DueDate: c.dueDate,
          EmployeeShare: c.employeeShare,
          EmployerShare: c.employerShare,
          TotalPayable: c.totalPayable,
          TRRN_Challan: c.challanOrTrrn,
          Status: c.status,
        }));
      case 'emp_activity':
        return tasks.map((t) => ({
          Title: t.title,
          Assignee: t.assignedToName,
          Category: t.category,
          DueDate: t.dueDate,
          LoggedHrs: t.loggedHours,
          Status: t.status,
        }));
      case 'user_perms':
        return users.map((u) => ({
          Username: u.username,
          Name: u.name,
          Role: u.roleCategory || u.role,
          CanLogin: u.canLogin !== false ? 'Yes' : 'No',
          Validity: u.permissionDuration || 'Permanent',
          ExpiresAt: u.permissionExpiresAt || 'Never',
          SalaryAccess: u.actionPermissions?.salaryAccess ? 'Yes' : 'No',
          StatutoryAccess: u.actionPermissions?.statutoryAccess ? 'Yes' : 'No',
        }));
      default:
        return [];
    }
  };

  const previewRows = useMemo(() => buildReportRows(selectedReport), [selectedReport, state]);

  const handleExportExcel = () => {
    if (!canDownload) {
      notify('Export Denied: Download permission is disabled on your role.', 'warning');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(previewRows.length > 0 ? previewRows : [{ Info: 'No records' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `Payroll_${selectedReport}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    notify('Exported report to Excel (.xlsx).', 'success');
  };

  const handleExportPdf = () => {
    if (!canPrint && !canDownload) {
      notify('Print/PDF permission is disabled on your role.', 'warning');
      return;
    }
    const doc = new jsPDF({ orientation: 'landscape' });
    const meta = REPORTS_CATALOG.find((r) => r.id === selectedReport);
    doc.setFontSize(13);
    doc.text(`${state.firm?.name || 'TAXMASTER PRO'} — ${meta?.title || selectedReport}`, 14, 15);
    doc.setFontSize(9);
    let y = 24;
    previewRows.slice(0, 30).forEach((row) => {
      const line = Object.entries(row)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ');
      doc.text(line.slice(0, 145), 14, y);
      y += 6;
    });
    doc.save(`Payroll_${selectedReport}.pdf`);
    notify('Generated formatted PDF report.', 'success');
  };

  // Self-service data scoped strictly to logged-in user's employeeId
  const myEmp = employees.find((e) => e.id === currentUser?.employeeId || e.empCode === currentUser?.empCode);
  const myAttendance = attendance.filter((a) => a.employeeId === myEmp?.id);
  const myLeaves = leaves.filter((l) => l.employeeId === myEmp?.id);
  const myRuns = runs.filter((r) => r.employeeId === myEmp?.id);
  const myTasks = tasks.filter((t) => t.assignedToEmployeeId === myEmp?.id);

  const handleExportPayrollBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      suite: 'payroll',
      payrollEmployees: state.payrollEmployees || [],
      payrollRuns: state.payrollRuns || [],
      payrollDepartments: state.payrollDepartments || [],
      payrollDesignations: state.payrollDesignations || [],
      payrollAttendanceRecords: state.payrollAttendanceRecords || [],
      payrollHolidays: state.payrollHolidays || [],
      payrollLeaveTypes: state.payrollLeaveTypes || [],
      payrollLeaveRequests: state.payrollLeaveRequests || [],
      payrollStatutoryChallans: state.payrollStatutoryChallans || [],
      payrollTasks: state.payrollTasks || [],
      payrollAppraisals: state.payrollAppraisals || [],
      payrollAssets: state.payrollAssets || [],
      payrollPolicyConfig: state.payrollPolicyConfig,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `TaxMaster_Payroll_HR_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    notify('Downloaded Payroll, HR & Attendance backup snapshot.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap items-center gap-1 text-xs">
        {[
          { id: 'rep_suite' as const, label: '1. All 12 Statutory & HR Reports' },
          { id: 'ess_portal' as const, label: '2. Employee Self-Service Desk' },
          { id: 'pay_backup' as const, label: '3. Suite Backup & Recovery' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeSub(t.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold whitespace-nowrap cursor-pointer transition ${
              activeSub === t.id
                ? 'bg-[#881337] text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-[#fff1f2] hover:text-[#881337] dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* H.1 ALL 12 REPORTS */}
      {activeSub === 'rep_suite' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-1.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="text-xs font-black uppercase text-[#881337] px-2 pb-1">12 Payroll &amp; HR Reports</div>
            {REPORTS_CATALOG.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedReport(r.id)}
                className={`w-full text-left p-2.5 rounded-lg text-xs cursor-pointer transition ${
                  selectedReport === r.id
                    ? 'bg-[#fff1f2] text-[#881337] font-bold border border-[#fecdd3]'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="font-bold">{r.title}</div>
                <div className="text-[11px] text-slate-500">{r.desc}</div>
              </button>
            ))}
          </div>
          <div className="lg:col-span-8">
            <SuiteSectionCard
              title={REPORTS_CATALOG.find((r) => r.id === selectedReport)?.title || 'Report'}
              subtitle={`${previewRows.length} row(s) ready for Excel / PDF export`}
              rightSlot={
                <div className="flex items-center gap-2">
                  <button type="button" onClick={handleExportExcel} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
                  </button>
                  <button type="button" onClick={handleExportPdf} className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                    <Printer className="w-3.5 h-3.5" /> PDF Report
                  </button>
                </div>
              }
            >
              <div className="">
                {previewRows.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 overflow-x-auto">No records available for this report yet.</div>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                        {Object.keys(previewRows[0]).map((col) => (
                          <th key={col} className="p-2 font-bold">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {previewRows.slice(0, 50).map((row, idx) => (
                        <tr key={idx}>
                          {Object.values(row).map((val, cIdx) => (
                            <td key={cIdx} className="p-2 font-mono">{String(val)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </SuiteSectionCard>
          </div>
        </div>
      )}

      {/* H.2 EMPLOYEE SELF-SERVICE DESK */}
      {activeSub === 'ess_portal' && (
        <SuiteSectionCard
          title="Employee Self-Service (ESS) Portal"
          subtitle={
            myEmp
              ? `Personal desk for ${myEmp.fullName} (${myEmp.empCode} · ${myEmp.designation})`
              : `Signed in as ${currentUser?.name || 'Operator'} — link this login to an Employee Master record in B.5 to unlock personal payslips & leave ledger.`
          }
          rightSlot={
            <div className="flex gap-2">
              <button type="button" onClick={() => onNavigateModule('leave', 'lv_apply')} className="px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-bold cursor-pointer">
                Apply Leave
              </button>
              <button type="button" onClick={() => onNavigateModule('attendance', 'att_regularisation')} className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold cursor-pointer">
                Regularise Attendance
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs mb-4">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">My Attendance Logs</div>
              <div className="text-lg font-black font-mono mt-1">{myAttendance.length}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">My Leave Applications</div>
              <div className="text-lg font-black font-mono mt-1">{myLeaves.length}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">My Assigned Tasks</div>
              <div className="text-lg font-black font-mono mt-1">{myTasks.length}</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">My Payslips Available</div>
              <div className="text-lg font-black font-mono mt-1">{myRuns.length}</div>
            </div>
          </div>

          {myRuns.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                    <th className="p-2">Month</th>
                    <th className="p-2 text-right">Gross</th>
                    <th className="p-2 text-right">Deductions</th>
                    <th className="p-2 text-right">Net Credited</th>
                    <th className="p-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                  {myRuns.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2 font-bold">{r.monthYear}</td>
                      <td className="p-2 text-right">{money(r.grossPay)}</td>
                      <td className="p-2 text-right">{money(r.epfEmployee + r.esiEmployee + r.profTax + r.tdsDeducted)}</td>
                      <td className="p-2 text-right font-bold text-[#881337]">{money(r.netPay)}</td>
                      <td className="p-2 font-sans font-bold text-emerald-700">{r.verificationStatus || r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SuiteSectionCard>
      )}

      {/* H.3 PAYROLL SUITE BACKUP & RECOVERY */}
      {activeSub === 'pay_backup' && (
        <SuiteSectionCard title="Payroll, HR & Attendance Backup & Recovery" subtitle="Download or restore verified JSON snapshot scoped to the Payroll & Statutory Compliance suite">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button type="button" onClick={handleExportPayrollBackup} className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <Download className="w-4 h-4" />
              Export Payroll &amp; HR JSON Backup
            </button>
            <label className="px-4 py-2 rounded-lg bg-[#0f2145] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              Restore Payroll Backup JSON
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const text = decodeUploadedTextBuffer(await file.arrayBuffer());
                    const parsed = JSON.parse(text || '{}');
                    if (parsed.suite !== 'payroll') {
                      notify('Select a valid Payroll & HR suite backup JSON file.', 'warning');
                      return;
                    }
                    onUpdateState((prev) => ({
                      ...prev,
                      payrollEmployees: parsed.payrollEmployees ?? prev.payrollEmployees,
                      payrollRuns: parsed.payrollRuns ?? prev.payrollRuns,
                      payrollDepartments: parsed.payrollDepartments ?? prev.payrollDepartments,
                      payrollDesignations: parsed.payrollDesignations ?? prev.payrollDesignations,
                      payrollAttendanceRecords: parsed.payrollAttendanceRecords ?? prev.payrollAttendanceRecords,
                      payrollHolidays: parsed.payrollHolidays ?? prev.payrollHolidays,
                      payrollLeaveTypes: parsed.payrollLeaveTypes ?? prev.payrollLeaveTypes,
                      payrollLeaveRequests: parsed.payrollLeaveRequests ?? prev.payrollLeaveRequests,
                      payrollStatutoryChallans: parsed.payrollStatutoryChallans ?? prev.payrollStatutoryChallans,
                      payrollTasks: parsed.payrollTasks ?? prev.payrollTasks,
                      payrollAppraisals: parsed.payrollAppraisals ?? prev.payrollAppraisals,
                      payrollAssets: parsed.payrollAssets ?? prev.payrollAssets,
                      payrollPolicyConfig: parsed.payrollPolicyConfig ?? prev.payrollPolicyConfig,
                    }));
                    notify('Restored Payroll & HR suite backup snapshot.', 'success');
                  } catch {
                    notify('Invalid JSON backup file.', 'warning');
                  }
                }}
              />
            </label>
          </div>
        </SuiteSectionCard>
      )}
    </div>
  );
};
