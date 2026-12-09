import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  AppState,
  AppUser,
  PayrollEmployeeRecord,
  PayrollFnfSettlement,
  PayrollMonthlyRun,
} from '../../types';
import {
  buildBankNeftCsvContent,
  buildStatutoryChallansFromRuns,
  computeAttendanceLinkedMonthlyRun,
  defaultPayrollPolicyConfig,
  hasUserPermission,
  summarizeMonthlyAttendance,
} from '../../utils/payrollEnterpriseEngine';
import { money, uid } from '../../utils/tds';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';

export type SalaryPayrollSubKey =
  | 'pay_processing'
  | 'pay_salary_master'
  | 'pay_structure'
  | 'pay_attendance_calc'
  | 'pay_arrears'
  | 'pay_bonus'
  | 'pay_overtime'
  | 'pay_deductions'
  | 'pay_verify'
  | 'pay_approve'
  | 'pay_register'
  | 'pay_payslips'
  | 'pay_bank_export'
  | 'pay_fnf'
  | 'pay_lock';

interface SalaryPayrollPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: SalaryPayrollSubKey;
  onChangeSub: (sub: SalaryPayrollSubKey) => void;
  governingAct: 'ACT_1961' | 'ACT_2025';
  onLogPayrollRun: (runs: PayrollMonthlyRun[]) => void;
  onDeletePayrollRun: (id: string) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const SUB_TABS: Array<{ id: SalaryPayrollSubKey; label: string }> = [
  { id: 'pay_processing', label: '1. Monthly Processing' },
  { id: 'pay_salary_master', label: '2. Salary Master' },
  { id: 'pay_structure', label: '3. Salary Structure' },
  { id: 'pay_attendance_calc', label: '4. Attendance Preview' },
  { id: 'pay_arrears', label: '5. Arrears' },
  { id: 'pay_bonus', label: '6. Bonus & Incentives' },
  { id: 'pay_overtime', label: '7. Overtime Pay' },
  { id: 'pay_deductions', label: '8. Deductions' },
  { id: 'pay_verify', label: '9. Verify Payroll' },
  { id: 'pay_approve', label: '10. Approve Payroll' },
  { id: 'pay_register', label: '11. Payment Register' },
  { id: 'pay_payslips', label: '12. Payslips' },
  { id: 'pay_bank_export', label: '13. Bank NEFT Export' },
  { id: 'pay_fnf', label: '14. F&F Settlement' },
  { id: 'pay_lock', label: '15. Month Lock' },
];

export const SalaryPayrollPanel: React.FC<SalaryPayrollPanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  governingAct,
  onLogPayrollRun,
  onDeletePayrollRun,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const canSalary = hasUserPermission(currentUser, 'salaryAccess');
  const canApprove = hasUserPermission(currentUser, 'approve');
  const canDelete = hasUserPermission(currentUser, 'delete');

  const employees = state.payrollEmployees || [];
  const runs = state.payrollRuns || [];
  const attendance = state.payrollAttendanceRecords || [];
  const leaves = state.payrollLeaveRequests || [];
  const holidays = state.payrollHolidays || [];
  const locks = state.payrollMonthLocks || [];
  const fnfList = state.payrollFnfSettlements || [];
  const policy = state.payrollPolicyConfig || defaultPayrollPolicyConfig();

  const [runMonth, setRunMonth] = useState<string>(`${(state.ui?.fy || '2026-27').slice(0, 4)}-04`);
  const [capEpfWage, setCapEpfWage] = useState<boolean>(true);
  const [extrasByEmp, setExtrasByEmp] = useState<
    Record<string, { arrears: number; bonus: number; otherDeductions: number }>
  >({});

  // F&F Settlement inputs
  const [fnfEmpId, setFnfEmpId] = useState<string>(employees[0]?.id || '');
  const [fnfPayDays, setFnfPayDays] = useState<number>(15);
  const [fnfYears, setFnfYears] = useState<number>(5);
  const [fnfNoticeRecovery, setFnfNoticeRecovery] = useState<number>(0);

  const isMonthLocked = useMemo(
    () => locks.some((l) => l.monthYear === runMonth && l.locked),
    [locks, runMonth]
  );

  // Live Attendance-Linked Preview
  const previews = useMemo(() => {
    return employees
      .filter((e) => e.active)
      .map((emp) => {
        const sum = summarizeMonthlyAttendance({
          employee: emp,
          monthYear: runMonth,
          attendanceRecords: attendance,
          leaveRequests: leaves,
          policy,
          holidays,
        });
        const ext = extrasByEmp[emp.id] || { arrears: 0, bonus: 0, otherDeductions: 0 };
        const runPreview = computeAttendanceLinkedMonthlyRun({
          employee: emp,
          monthYear: runMonth,
          governingAct,
          attendanceSummary: sum,
          policy,
          capEpfWage,
          arrears: ext.arrears,
          bonusIncentive: ext.bonus,
          otherDeductions: ext.otherDeductions,
        });
        return { emp, sum, runPreview };
      });
  }, [employees, runMonth, attendance, leaves, policy, holidays, extrasByEmp, governingAct, capEpfWage]);

  const unverifiedEmployees = useMemo(
    () => previews.filter((p) => !p.sum.allVerified),
    [previews]
  );

  const monthRuns = useMemo(
    () => runs.filter((r) => r.monthYear === runMonth),
    [runs, runMonth]
  );

  if (!canSalary) {
    return (
      <SuiteSectionCard title="Salary & Payroll Module Restricted" subtitle="Access Controlled by Practice Administrator">
        <div className="p-6 text-center text-xs space-y-2">
          <Lock className="w-8 h-8 mx-auto text-[#881337]" />
          <div className="font-bold text-slate-900 dark:text-slate-100">Salary Access Permission Required</div>
          <p className="text-slate-500">
            Ask your Administrator to enable <strong>Salary &amp; Pay Access</strong> on your operator role in B.11, or view your personal payslips in <strong>H.2 Employee Self-Service Desk</strong>.
          </p>
        </div>
      </SuiteSectionCard>
    );
  }

  const handleProcessMonthlyPayroll = () => {
    if (isMonthLocked) {
      notify(`Payroll for ${runMonth} is LOCKED. Reopen in E.15 before processing.`, 'warning');
      return;
    }
    if (previews.length === 0) {
      notify('No active employees in Centralized Employee Master.', 'warning');
      return;
    }
    if (unverifiedEmployees.length > 0) {
      notify(
        `Attendance Gate Blocked: ${unverifiedEmployees.length} employee(s) have unapproved attendance logs for ${runMonth}. Approve them in C.14 first.`,
        'warning'
      );
      onChangeSub('pay_attendance_calc');
      return;
    }
    const generatedRuns = previews.map((p) => p.runPreview);
    onLogPayrollRun(generatedRuns);

    // Also auto-generate statutory challan obligations for this month
    const challans = buildStatutoryChallansFromRuns(generatedRuns, runMonth, state.ui?.fy || '2026-27');
    if (challans.length > 0) {
      onUpdateState((prev) => ({
        ...prev,
        payrollStatutoryChallans: [
          ...challans,
          ...(prev.payrollStatutoryChallans || []).filter((c) => c.monthYear !== runMonth),
        ],
      }));
    }
    notify(
      `Processed attendance-linked payroll for ${generatedRuns.length} employee(s) for ${runMonth} and synced EPF/ESI/PT/TDS challans.`,
      'success'
    );
  };

  const handleDownloadPayslipPdf = (r: PayrollMonthlyRun) => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(state.firm?.name || 'TAXMASTER PRO PRACTICE', 14, 18);
    doc.setFontSize(10);
    doc.text(`OFFICIAL MONTHLY PAYSLIP — ${r.monthYear} (${r.tdsSectionRef})`, 14, 25);
    doc.line(14, 28, 196, 28);
    doc.text(`Employee: ${r.employeeName} (${r.empCode || ''})`, 14, 36);
    doc.text(`PAN: ${r.pan} | Department: ${r.department || 'Operations'}`, 14, 42);
    doc.text(`Working Days: ${r.attendanceSummary?.workingDays ?? 30} | Present: ${r.attendanceSummary?.presentDays ?? 30} | LWP: ${r.attendanceSummary?.lwpDays ?? 0}`, 14, 48);

    doc.text('EARNINGS (INR)', 14, 60);
    doc.text(`Basic Pay: Rs. ${(r.basicPay || 0).toLocaleString('en-IN')}`, 14, 67);
    doc.text(`HRA: Rs. ${(r.hraPay || 0).toLocaleString('en-IN')}`, 14, 73);
    doc.text(`Allowances / Arrears / Bonus / OT: Rs. ${((r.allowancePay || 0) + (r.arrears || 0) + (r.bonusIncentive || 0) + (r.overtimePay || 0)).toLocaleString('en-IN')}`, 14, 79);
    doc.text(`GROSS EARNINGS: Rs. ${r.grossPay.toLocaleString('en-IN')}`, 14, 87);

    doc.text('DEDUCTIONS (INR)', 115, 60);
    doc.text(`EPF (Employee 12%): Rs. ${r.epfEmployee.toLocaleString('en-IN')}`, 115, 67);
    doc.text(`ESI (0.75%): Rs. ${r.esiEmployee.toLocaleString('en-IN')}`, 115, 73);
    doc.text(`Prof. Tax + LWF: Rs. ${(r.profTax + (r.lwfEmployee || 0)).toLocaleString('en-IN')}`, 115, 79);
    doc.text(`Income Tax TDS: Rs. ${r.tdsDeducted.toLocaleString('en-IN')}`, 115, 85);

    doc.line(14, 95, 196, 95);
    doc.setFontSize(12);
    doc.text(`NET SALARY PAYABLE: Rs. ${r.netPay.toLocaleString('en-IN')}`, 14, 104);
    doc.save(`Payslip_${r.empCode || r.employeeName}_${r.monthYear}.pdf`);
  };

  const handleExportNeft = () => {
    if (monthRuns.length === 0) {
      notify(`No payroll runs found for ${runMonth}.`, 'warning');
      return;
    }
    const csv = buildBankNeftCsvContent(monthRuns, employees, runMonth);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Bank_NEFT_Salary_${runMonth}.csv`;
    a.click();

    const batchId = uid();
    onUpdateState((prev) => ({
      ...prev,
      payrollBankBatches: [
        {
          id: batchId,
          monthYear: runMonth,
          fy: state.ui?.fy || '2026-27',
          format: 'NEFT CSV',
          employeeCount: monthRuns.length,
          totalAmount: monthRuns.reduce((s, r) => s + r.netPay, 0),
          exportedBy: currentUser?.name || 'Admin',
          exportedAt: new Date().toISOString(),
          status: 'Generated',
        },
        ...(prev.payrollBankBatches || []),
      ],
    }));
    notify(`Exported NEFT/RTGS bank upload batch for ${runMonth}.`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 space-y-2">
        <div className="flex flex-wrap items-center gap-1 text-xs pb-1">
          {SUB_TABS.map((t) => (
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 font-semibold">
              <span>Payroll Month:</span>
              <input type="month" value={runMonth} onChange={(e) => setRunMonth(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
              <input type="checkbox" checked={capEpfWage} onChange={(e) => setCapEpfWage(e.target.checked)} />
              Cap EPF Wage at ₹15,000
            </label>
            {isMonthLocked && (
              <span className="font-bold text-rose-700 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> Month Locked
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isMonthLocked}
              onClick={handleProcessMonthlyPayroll}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              Run Attendance-Linked Payroll ({runMonth})
            </button>
          </div>
        </div>
      </div>

      {/* Attendance Gate Warning */}
      {unverifiedEmployees.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs flex items-center justify-between gap-2 text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Attendance Verification Gate: {unverifiedEmployees.length} employee(s) have pending attendance approvals for {runMonth}. Approve attendance before finalizing payroll.
            </span>
          </div>
        </div>
      )}

      {/* E.2 & E.3 SALARY MASTER & STRUCTURE */}
      {(activeSub === 'pay_salary_master' || activeSub === 'pay_structure') && (
        <SuiteSectionCard title="Employee Salary Master & Tax Regime Structure" subtitle="Edit CTC components (Basic, HRA, Special Allowance) & statutory applicability">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2 text-right">Basic (₹)</th>
                  <th className="p-2 text-right">HRA (₹)</th>
                  <th className="p-2 text-right">Allowances (₹)</th>
                  <th className="p-2 text-right">Monthly CTC</th>
                  <th className="p-2">Regime &amp; Statutory</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {employees.map((e) => {
                  const gross = (e.monthlyBasic || 0) + (e.monthlyHra || 0) + (e.monthlyAllowances || 0) + (e.specialAllowance || 0);
                  return (
                    <tr key={e.id}>
                      <td className="p-2 font-sans font-bold">{e.empCode} – {e.fullName}</td>
                      <td className="p-2 text-right">{money(e.monthlyBasic)}</td>
                      <td className="p-2 text-right">{money(e.monthlyHra)}</td>
                      <td className="p-2 text-right">{money(e.monthlyAllowances)}</td>
                      <td className="p-2 text-right font-bold text-[#881337]">{money(gross)}</td>
                      <td className="p-2 font-sans">
                        {e.taxRegime} Regime · {e.pfApplicable ? 'EPF' : 'No PF'} · {e.esiApplicable ? 'ESI' : 'No ESI'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* E.4, E.5, E.6, E.7, E.8 ATTENDANCE LINKED PREVIEW & EXTRAS */}
      {['pay_attendance_calc', 'pay_arrears', 'pay_bonus', 'pay_overtime', 'pay_deductions'].includes(activeSub) && (
        <SuiteSectionCard
          title="Attendance-Linked Salary, Arrears, Bonus, OT & Deductions Preview"
          subtitle={`Verified payable days, LWP deductions, overtime pay (${policy.overtimeMultiplier}x) & one-time adjustments for ${runMonth}`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2 text-right">Present / LWP</th>
                  <th className="p-2 text-right">OT Pay</th>
                  <th className="p-2 text-right">Arrears (₹)</th>
                  <th className="p-2 text-right">Bonus (₹)</th>
                  <th className="p-2 text-right">Other Ded (₹)</th>
                  <th className="p-2 text-right">Net Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {previews.map(({ emp, sum, runPreview }) => {
                  const ext = extrasByEmp[emp.id] || { arrears: 0, bonus: 0, otherDeductions: 0 };
                  return (
                    <tr key={emp.id}>
                      <td className="p-2 font-bold">{emp.empCode} – {emp.fullName}</td>
                      <td className="p-2 text-right font-mono">{sum.presentDays}/{sum.workingDays} (LWP {sum.lwpDays})</td>
                      <td className="p-2 text-right font-mono">{money(runPreview.overtimePay || 0)}</td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          value={ext.arrears}
                          onChange={(e) => setExtrasByEmp({ ...extrasByEmp, [emp.id]: { ...ext, arrears: Number(e.target.value) } })}
                          className="w-20 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-right font-mono bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          value={ext.bonus}
                          onChange={(e) => setExtrasByEmp({ ...extrasByEmp, [emp.id]: { ...ext, bonus: Number(e.target.value) } })}
                          className="w-20 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-right font-mono bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          value={ext.otherDeductions}
                          onChange={(e) => setExtrasByEmp({ ...extrasByEmp, [emp.id]: { ...ext, otherDeductions: Number(e.target.value) } })}
                          className="w-20 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-right font-mono bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="p-2 text-right font-mono font-bold text-[#881337]">{money(runPreview.netPay)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* E.14 FULL & FINAL SETTLEMENT */}
      {activeSub === 'pay_fnf' && (
        <SuiteSectionCard title="Full & Final (F&F) Exit Settlement Calculator" subtitle="Computes pro-rata pay, leave encashment & Payment of Gratuity Act formula (Basic × 15/26 × Years)">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 mb-4 text-xs">
            <select value={fnfEmpId || employees[0]?.id || ''} onChange={(e) => setFnfEmpId(e.target.value)} className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Unpaid Days</span>
              <input type="number" value={fnfPayDays} onChange={(e) => setFnfPayDays(Number(e.target.value))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Service Years</span>
              <input type="number" value={fnfYears} onChange={(e) => setFnfYears(Number(e.target.value))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <button
              type="button"
              onClick={() => {
                const emp = employees.find((x) => x.id === (fnfEmpId || employees[0]?.id));
                if (!emp) return;
                const gross = (emp.monthlyBasic || 0) + (emp.monthlyHra || 0) + (emp.monthlyAllowances || 0);
                const proRata = Math.round((gross / 30) * fnfPayDays);
                const gratuity = fnfYears >= 5 ? Math.round((emp.monthlyBasic * 15 * fnfYears) / 26) : 0;
                const leaveEnc = Math.round(((emp.monthlyBasic || 0) / 30) * 10);
                const net = Math.max(0, proRata + gratuity + leaveEnc - fnfNoticeRecovery);
                const rec: PayrollFnfSettlement = {
                  id: uid(),
                  employeeId: emp.id,
                  empCode: emp.empCode,
                  employeeName: emp.fullName,
                  lastWorkingDate: emp.lastWorkingDate || new Date().toISOString().slice(0, 10),
                  payableDays: fnfPayDays,
                  proRataSalary: proRata,
                  leaveEncashment: leaveEnc,
                  gratuityAmount: gratuity,
                  bonusOrArrears: 0,
                  noticePayRecovery: fnfNoticeRecovery,
                  assetOrAdvanceRecovery: 0,
                  tdsDeducted: 0,
                  netSettlement: net,
                  status: 'Draft',
                };
                onUpdateState((prev) => ({ ...prev, payrollFnfSettlements: [rec, ...(prev.payrollFnfSettlements || [])] }));
                notify(`Calculated F&F settlement (${money(net)}) for ${emp.fullName}.`, 'success');
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer self-end"
            >
              + Compute F&amp;F
            </button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                <th className="p-2">Employee</th>
                <th className="p-2 text-right">Pro-Rata</th>
                <th className="p-2 text-right">Gratuity</th>
                <th className="p-2 text-right">Leave Enc.</th>
                <th className="p-2 text-right">Net F&amp;F</th>
                <th className="p-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {fnfList.map((f) => (
                <tr key={f.id}>
                  <td className="p-2 font-sans font-bold">{f.empCode} – {f.employeeName}</td>
                  <td className="p-2 text-right">{money(f.proRataSalary)}</td>
                  <td className="p-2 text-right">{money(f.gratuityAmount)}</td>
                  <td className="p-2 text-right">{money(f.leaveEncashment)}</td>
                  <td className="p-2 text-right font-bold text-[#881337]">{money(f.netSettlement)}</td>
                  <td className="p-2 font-sans font-bold">{f.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SuiteSectionCard>
      )}

      {/* E.15 PAYROLL LOCK & REOPENING */}
      {activeSub === 'pay_lock' && (
        <SuiteSectionCard title="Payroll Month Lock & Audit Reopening" subtitle="Freeze finalized payroll months to prevent accidental edits or backdated recalculation">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              disabled={!canApprove}
              onClick={() => {
                onUpdateState((prev) => ({
                  ...prev,
                  payrollMonthLocks: [
                    {
                      id: uid(),
                      monthYear: runMonth,
                      fy: state.ui?.fy || '2026-27',
                      locked: !isMonthLocked,
                      lockedBy: currentUser?.name || 'Admin',
                      lockedAt: new Date().toISOString(),
                    },
                    ...(prev.payrollMonthLocks || []).filter((l) => l.monthYear !== runMonth),
                  ],
                }));
                notify(`${runMonth} payroll ${!isMonthLocked ? 'LOCKED' : 'REOPENED'}.`, 'success');
              }}
              className={`px-4 py-2 rounded-lg font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                isMonthLocked ? 'bg-amber-700' : 'bg-[#881337]'
              }`}
            >
              {isMonthLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              {isMonthLocked ? `Reopen ${runMonth} Payroll` : `Lock ${runMonth} Payroll`}
            </button>
          </div>
        </SuiteSectionCard>
      )}

      {/* RUNS REGISTER FOR PROCESSING / VERIFY / APPROVE / REGISTER / PAYSLIPS / BANK EXPORT */}
      {['pay_processing', 'pay_verify', 'pay_approve', 'pay_register', 'pay_payslips', 'pay_bank_export'].includes(activeSub) && (
        <SuiteSectionCard
          title={`Monthly Payroll Runs — ${runMonth} (${monthRuns.length})`}
          subtitle="Verify → Approve → Export Bank NEFT File → Generate Official Payslips"
          rightSlot={
            <div className="flex flex-wrap gap-2">
              {canApprove && monthRuns.length > 0 && !isMonthLocked && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateState((prev) => ({
                      ...prev,
                      payrollRuns: (prev.payrollRuns || []).map((r) =>
                        r.monthYear === runMonth
                          ? { ...r, verificationStatus: 'Approved', approvedBy: currentUser?.name || 'Admin', status: 'Paid' }
                          : r
                      ),
                    }));
                    notify(`Approved & marked Paid for ${runMonth} runs.`, 'success');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Approve All ({runMonth})
                </button>
              )}
              <button type="button" onClick={handleExportNeft} className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                <Download className="w-3.5 h-3.5" />
                Export Bank NEFT CSV
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2 text-right">Gross (₹)</th>
                  <th className="p-2 text-right">EPF / ESI / PT</th>
                  <th className="p-2 text-right">TDS (192/392)</th>
                  <th className="p-2 text-right">Net Pay (₹)</th>
                  <th className="p-2">Workflow</th>
                  <th className="p-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {monthRuns.length === 0 ? (
                  <tr><td colSpan={7} className="p-5 text-center text-slate-400">Click "Run Attendance-Linked Payroll ({runMonth})" above to process salaries.</td></tr>
                ) : (
                  monthRuns.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2">
                        <div className="font-bold">{r.empCode ? `${r.empCode} – ` : ''}{r.employeeName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{r.pan} · {r.tdsSectionRef}</div>
                      </td>
                      <td className="p-2 text-right font-mono">{money(r.grossPay)}</td>
                      <td className="p-2 text-right font-mono">{money(r.epfEmployee + r.esiEmployee + r.profTax + (r.lwfEmployee || 0))}</td>
                      <td className="p-2 text-right font-mono">{money(r.tdsDeducted)}</td>
                      <td className="p-2 text-right font-mono font-bold text-[#881337]">{money(r.netPay)}</td>
                      <td className="p-2 font-bold text-emerald-700">{r.verificationStatus || r.status}</td>
                      <td className="p-2 text-right space-x-1 whitespace-nowrap">
                        <button type="button" onClick={() => handleDownloadPayslipPdf(r)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer inline-flex items-center gap-1">
                          <Printer className="w-3 h-3" /> Payslip PDF
                        </button>
                        {canDelete && !isMonthLocked && (
                          <button type="button" onClick={() => onDeletePayrollRun(r.id)} className="p-1 text-rose-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}
    </div>
  );
};
