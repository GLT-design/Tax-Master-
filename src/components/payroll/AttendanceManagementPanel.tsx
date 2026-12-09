import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollAttendanceRecord,
  PayrollBiometricDevice,
  PayrollHolidayRecord,
} from '../../types';
import {
  defaultPayrollPolicyConfig,
  evaluateAttendanceEntry,
  hasUserPermission,
  parseBiometricCsvLogs,
  summarizeMonthlyAttendance,
} from '../../utils/payrollEnterpriseEngine';
import { uid } from '../../utils/tds';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Fingerprint,
  Plus,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';

export type AttendanceSubKey =
  | 'att_daily'
  | 'att_monthly'
  | 'att_employee'
  | 'att_login_logout'
  | 'att_late'
  | 'att_early'
  | 'att_halfday'
  | 'att_absent'
  | 'att_overtime'
  | 'att_holidays'
  | 'att_wfh'
  | 'att_regularisation'
  | 'att_biometric'
  | 'att_approval';

interface AttendanceManagementPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: AttendanceSubKey;
  onChangeSub: (sub: AttendanceSubKey) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const SUB_TABS: Array<{ id: AttendanceSubKey; label: string }> = [
  { id: 'att_daily', label: '1. Daily Register' },
  { id: 'att_monthly', label: '2. Monthly Matrix' },
  { id: 'att_employee', label: '3. Employee-wise' },
  { id: 'att_login_logout', label: '4. Login/Logout Att.' },
  { id: 'att_late', label: '5. Late Arrivals' },
  { id: 'att_early', label: '6. Early Departure' },
  { id: 'att_halfday', label: '7. Half-Day' },
  { id: 'att_absent', label: '8. Absentee' },
  { id: 'att_overtime', label: '9. Overtime' },
  { id: 'att_holidays', label: '10. Holidays & Offs' },
  { id: 'att_wfh', label: '11. WFH Register' },
  { id: 'att_regularisation', label: '12. Regularisation' },
  { id: 'att_biometric', label: '13. Biometric Sync' },
  { id: 'att_approval', label: '14. Approval Gate' },
];

export const AttendanceManagementPanel: React.FC<AttendanceManagementPanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const canApprove = hasUserPermission(currentUser, 'approve');
  const canAdd = hasUserPermission(currentUser, 'add') || true; // Employees can log own WFH/Regularisation

  const employees = state.payrollEmployees || [];
  const attendance = state.payrollAttendanceRecords || [];
  const leaves = state.payrollLeaveRequests || [];
  const holidays = state.payrollHolidays || [];
  const devices = state.payrollBiometricDevices || [];
  const policy = state.payrollPolicyConfig || defaultPayrollPolicyConfig();

  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selectedEmpId, setSelectedEmpId] = useState(employees[0]?.id || '');
  const [showPolicyPanel, setShowPolicyPanel] = useState(false);

  // Manual / WFH / Regularisation draft
  const [punchEmpId, setPunchEmpId] = useState(employees[0]?.id || '');
  const [inTime, setInTime] = useState(policy.shiftStartTime || '09:30');
  const [outTime, setOutTime] = useState(policy.shiftEndTime || '18:30');
  const [punchSource, setPunchSource] = useState<PayrollAttendanceRecord['source']>('Manual');
  const [punchReason, setPunchReason] = useState('');

  // Holiday draft
  const [holDate, setHolDate] = useState(selectedDate);
  const [holName, setHolName] = useState('');
  const [holType, setHolType] = useState<PayrollHolidayRecord['holidayType']>('State / Festival');

  // Biometric draft & CSV
  const [bioDeviceName, setBioDeviceName] = useState('');
  const [bioDeviceIp, setBioDeviceIp] = useState('192.168.1.201');
  const [bioCsv, setBioCsv] = useState('');

  const handleMarkPunch = (e: React.FormEvent, forceWfh = false) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === (punchEmpId || employees[0]?.id));
    if (!emp) {
      notify('Add at least one employee in Employee Master first.', 'warning');
      return;
    }
    const isWfh = forceWfh || punchSource === 'WFH';
    const evalRes = evaluateAttendanceEntry({
      date: selectedDate,
      inTime,
      outTime,
      policy,
      holidays,
      isWfh,
    });
    const rec: PayrollAttendanceRecord = {
      id: uid(),
      code: emp.code || 'GENERAL',
      employeeId: emp.id,
      empCode: emp.empCode,
      employeeName: emp.fullName,
      department: emp.department,
      date: selectedDate,
      monthYear: selectedDate.slice(0, 7),
      inTime,
      outTime,
      workedHours: evalRes.workedHours,
      overtimeHours: evalRes.overtimeHours,
      lateMinutes: evalRes.lateMinutes,
      earlyLeaveMinutes: evalRes.earlyLeaveMinutes,
      status: evalRes.status,
      source: forceWfh ? 'WFH' : punchSource,
      regularisationReason: punchReason || undefined,
      regularisationRequested: activeSub === 'att_regularisation',
      approvalStatus: canApprove && activeSub !== 'att_regularisation' ? 'Approved' : 'Pending',
      approvedBy: canApprove ? currentUser?.name : undefined,
      remarks: punchReason || undefined,
    };

    onUpdateState((prev) => ({
      ...prev,
      payrollAttendanceRecords: [
        rec,
        ...(prev.payrollAttendanceRecords || []).filter(
          (a) => !(a.employeeId === emp.id && a.date === selectedDate)
        ),
      ],
    }));
    setPunchReason('');
    notify(`Recorded ${rec.status} attendance for ${emp.fullName} on ${selectedDate}.`, 'success');
  };

  const handleBulkApproveMonth = () => {
    if (!canApprove) {
      notify('Approval Denied: Manager or Admin permission required.', 'warning');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      payrollAttendanceRecords: (prev.payrollAttendanceRecords || []).map((a) =>
        a.monthYear === selectedMonth
          ? { ...a, approvalStatus: 'Approved', approvedBy: currentUser?.name || 'Admin' }
          : a
      ),
    }));
    notify(`All attendance logs for ${selectedMonth} approved for payroll processing.`, 'success');
  };

  const handleBiometricImport = () => {
    if (!bioCsv.trim()) {
      notify('Paste or upload a biometric CSV punch log first.', 'warning');
      return;
    }
    const { records, unmatchedCodes } = parseBiometricCsvLogs(bioCsv, employees, policy, holidays);
    if (records.length === 0) {
      notify('No matching employee attendance rows found. Format: EmpCode, YYYY-MM-DD, HH:mm, HH:mm', 'warning');
      return;
    }
    onUpdateState((prev) => ({
      ...prev,
      payrollAttendanceRecords: [...records, ...(prev.payrollAttendanceRecords || [])],
    }));
    setBioCsv('');
    notify(
      `Imported ${records.length} biometric punch log(s)${unmatchedCodes.length ? ` (Unmatched codes: ${unmatchedCodes.join(', ')})` : ''}.`,
      'success'
    );
  };

  const filteredRecords = useMemo(() => {
    return attendance.filter((a) => {
      if (activeSub === 'att_daily') return a.date === selectedDate;
      if (activeSub === 'att_employee') return a.employeeId === (selectedEmpId || employees[0]?.id) && a.monthYear === selectedMonth;
      if (activeSub === 'att_login_logout') return a.source === 'Login-Logout';
      if (activeSub === 'att_late') return a.monthYear === selectedMonth && (a.status === 'Late' || a.lateMinutes > 0);
      if (activeSub === 'att_early') return a.monthYear === selectedMonth && a.earlyLeaveMinutes > 0;
      if (activeSub === 'att_halfday') return a.monthYear === selectedMonth && a.status === 'Half-Day';
      if (activeSub === 'att_absent') return a.monthYear === selectedMonth && a.status === 'Absent';
      if (activeSub === 'att_overtime') return a.monthYear === selectedMonth && a.overtimeHours > 0;
      if (activeSub === 'att_wfh') return a.monthYear === selectedMonth && (a.status === 'WFH' || a.source === 'WFH');
      if (activeSub === 'att_regularisation') return a.regularisationRequested || a.source === 'Regularised';
      if (activeSub === 'att_approval') return a.monthYear === selectedMonth;
      return a.monthYear === selectedMonth;
    });
  }, [attendance, activeSub, selectedDate, selectedMonth, selectedEmpId, employees]);

  return (
    <div className="space-y-4">
      {/* Top Strip & Configurable Policy Drawer */}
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
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 font-semibold">
              <span>Date:</span>
              <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex items-center gap-1.5 font-semibold">
              <span>Month:</span>
              <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
          </div>
          <button
            type="button"
            onClick={() => setShowPolicyPanel((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Settings className="w-3.5 h-3.5 text-[#881337]" />
            Attendance &amp; Shift Rules ({policy.shiftStartTime}–{policy.shiftEndTime})
          </button>
        </div>

        {showPolicyPanel && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Shift Start</span>
              <input type="time" value={policy.shiftStartTime} onChange={(e) => onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, shiftStartTime: e.target.value } }))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Shift End</span>
              <input type="time" value={policy.shiftEndTime} onChange={(e) => onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, shiftEndTime: e.target.value } }))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Grace (Mins)</span>
              <input type="number" value={policy.graceMinutes} onChange={(e) => onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, graceMinutes: Number(e.target.value) } }))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Half-Day &lt; Hrs</span>
              <input type="number" step="0.5" value={policy.halfDayThresholdHours} onChange={(e) => onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, halfDayThresholdHours: Number(e.target.value) } }))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">OT Multiplier</span>
              <input type="number" step="0.25" value={policy.overtimeMultiplier} onChange={(e) => onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, overtimeMultiplier: Number(e.target.value) } }))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Salary Basis</span>
              <select value={policy.salaryCalcBasis} onChange={(e) => onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, salaryCalcBasis: e.target.value as any } }))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-semibold">
                <option value="Calendar Days">Calendar Days</option>
                <option value="26 Days">26 Days</option>
                <option value="30 Days">30 Days</option>
              </select>
            </label>
          </div>
        )}
      </div>

      {/* Mark Attendance / WFH / Regularisation Bar */}
      {['att_daily', 'att_wfh', 'att_regularisation'].includes(activeSub) && canAdd && (
        <SuiteSectionCard
          title={
            activeSub === 'att_wfh'
              ? 'Log Work From Home (WFH) Check-In'
              : activeSub === 'att_regularisation'
              ? 'Submit Attendance Regularisation Request'
              : 'Record Daily Punch / Attendance'
          }
          subtitle={`Evaluated automatically against Shift ${policy.shiftStartTime}–${policy.shiftEndTime} (+${policy.graceMinutes}m grace)`}
        >
          <form onSubmit={(e) => handleMarkPunch(e, activeSub === 'att_wfh')} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
            <select value={punchEmpId || employees[0]?.id || ''} onChange={(e) => setPunchEmpId(e.target.value)} className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <input type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input value={punchReason} onChange={(e) => setPunchReason(e.target.value)} placeholder="Reason / Location notes..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">
              + Save Entry
            </button>
          </form>
        </SuiteSectionCard>
      )}

      {/* C.2 MONTHLY ATTENDANCE MATRIX */}
      {activeSub === 'att_monthly' && (
        <SuiteSectionCard title={`Monthly Attendance & Payroll Summary (${selectedMonth})`} subtitle="Live attendance verification status feeding into Salary & Payroll processing">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2 text-right">Working Days</th>
                  <th className="p-2 text-right">Present</th>
                  <th className="p-2 text-right">Paid Leave</th>
                  <th className="p-2 text-right">LWP</th>
                  <th className="p-2 text-right">Late</th>
                  <th className="p-2 text-right">OT Hrs</th>
                  <th className="p-2 text-center">Gate Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {employees.map((emp) => {
                  const sum = summarizeMonthlyAttendance({
                    employee: emp,
                    monthYear: selectedMonth,
                    attendanceRecords: attendance,
                    leaveRequests: leaves,
                    policy,
                    holidays,
                  });
                  return (
                    <tr key={emp.id}>
                      <td className="p-2 font-sans font-bold">{emp.empCode} – {emp.fullName}</td>
                      <td className="p-2 text-right">{sum.workingDays}</td>
                      <td className="p-2 text-right text-emerald-700 font-bold">{sum.presentDays}</td>
                      <td className="p-2 text-right">{sum.paidLeaveDays}</td>
                      <td className="p-2 text-right text-rose-700 font-bold">{sum.lwpDays}</td>
                      <td className="p-2 text-right">{sum.lateCount}</td>
                      <td className="p-2 text-right">{sum.overtimeHours}</td>
                      <td className="p-2 text-center font-sans font-bold">
                        {sum.allVerified ? (
                          <span className="text-emerald-700">Verified Ready</span>
                        ) : (
                          <span className="text-amber-700">{sum.pendingVerificationDays} Pending</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* C.10 HOLIDAYS & WEEKLY OFFS */}
      {activeSub === 'att_holidays' && (
        <SuiteSectionCard title="Holiday & Weekly Off Register" subtitle="Configure gazetted holidays and firm weekly off days">
          <div className="flex flex-wrap items-center gap-3 mb-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
            <span className="font-bold">Weekly Off Days:</span>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dLabel, dow) => {
              const checked = (policy.weeklyOffDays || [0]).includes(dow);
              return (
                <label key={dLabel} className="flex items-center gap-1 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? Array.from(new Set([...(policy.weeklyOffDays || []), dow]))
                        : (policy.weeklyOffDays || []).filter((x) => x !== dow);
                      onUpdateState((prev) => ({ ...prev, payrollPolicyConfig: { ...policy, weeklyOffDays: next } }));
                    }}
                  />
                  {dLabel}
                </label>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3 text-xs">
            <input type="date" value={holDate} onChange={(e) => setHolDate(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input value={holName} onChange={(e) => setHolName(e.target.value)} placeholder="Holiday Name (e.g. Diwali)..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <select value={holType} onChange={(e) => setHolType(e.target.value as any)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900">
              <option value="National">National</option>
              <option value="State / Festival">State / Festival</option>
              <option value="Firm Weekly Off">Firm Weekly Off</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!holName.trim()) return;
                onUpdateState((prev) => ({
                  ...prev,
                  payrollHolidays: [...(prev.payrollHolidays || []), { id: uid(), date: holDate, name: holName.trim(), holidayType: holType, optional: false }],
                }));
                setHolName('');
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Add Holiday
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {holidays.map((h) => (
              <div key={h.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="font-bold">{h.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">{h.date} · {h.holidayType}</div>
                </div>
              </div>
            ))}
          </div>
        </SuiteSectionCard>
      )}

      {/* C.13 BIOMETRIC ATTENDANCE INTEGRATION */}
      {activeSub === 'att_biometric' && (
        <SuiteSectionCard title="Biometric Hardware & Punch Log Integration" subtitle="Register ESSL/ZKTeco devices & import CSV/TXT punch logs into daily attendance">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="space-y-3">
              <div className="font-bold text-slate-900 dark:text-slate-100">Register Biometric Device</div>
              <div className="grid grid-cols-3 gap-2">
                <input value={bioDeviceName} onChange={(e) => setBioDeviceName(e.target.value)} placeholder="Device Name (Reception)..." className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900" />
                <input value={bioDeviceIp} onChange={(e) => setBioDeviceIp(e.target.value)} placeholder="192.168.1.201" className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
                <button
                  type="button"
                  onClick={() => {
                    if (!bioDeviceName.trim()) return;
                    const dev: PayrollBiometricDevice = {
                      id: uid(),
                      deviceName: bioDeviceName.trim(),
                      deviceCode: `BIO-${devices.length + 1}`,
                      location: 'Main Office',
                      ipAddress: bioDeviceIp,
                      port: 4370,
                      protocol: 'ESSL / ZKTeco CSV',
                      status: 'Active',
                      lastSyncAt: new Date().toISOString(),
                    };
                    onUpdateState((prev) => ({ ...prev, payrollBiometricDevices: [...(prev.payrollBiometricDevices || []), dev] }));
                    setBioDeviceName('');
                  }}
                  className="px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  + Add Device
                </button>
              </div>
              <div className="space-y-1.5">
                {devices.map((d) => (
                  <div key={d.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="font-bold flex items-center gap-1.5"><Fingerprint className="w-3.5 h-3.5 text-[#881337]" />{d.deviceName} ({d.deviceCode})</div>
                      <div className="text-[11px] font-mono text-slate-500">{d.ipAddress}:{d.port} · {d.protocol}</div>
                    </div>
                    <span className="font-bold text-emerald-700">{d.status}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <div className="font-bold text-slate-900 dark:text-slate-100">Import Biometric CSV / TXT Punch Logs</div>
              <textarea
                rows={4}
                value={bioCsv}
                onChange={(e) => setBioCsv(e.target.value)}
                placeholder="EmpCode, Date (YYYY-MM-DD), InTime (HH:mm), OutTime (HH:mm), Device&#10;EMP-001, 2026-04-02, 09:35, 18:45, Bio-1"
                className="w-full border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 bg-white dark:bg-slate-900 font-mono"
              />
              <button type="button" onClick={handleBiometricImport} className="px-4 py-2 rounded-lg bg-[#881337] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Parse &amp; Sync Biometric Punches
              </button>
            </div>
          </div>
        </SuiteSectionCard>
      )}

      {/* STANDARD REGISTER TABLE FOR DAILY, EMPLOYEE, LOGIN-LOGOUT, LATE, EARLY, HALF-DAY, ABSENT, OT, WFH, REGULARISATION, APPROVAL */}
      {activeSub !== 'att_monthly' && activeSub !== 'att_holidays' && (
        <SuiteSectionCard
          title={`Attendance Records (${filteredRecords.length})`}
          subtitle={activeSub === 'att_approval' ? 'Verify & Approve attendance punches prior to running Monthly Payroll' : 'Live attendance log evaluated by configured shift & grace rules'}
          rightSlot={
            <div className="flex items-center gap-2">
              {activeSub === 'att_employee' && (
                <select value={selectedEmpId || employees[0]?.id || ''} onChange={(e) => setSelectedEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs bg-white dark:bg-slate-900 font-bold">
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
                  ))}
                </select>
              )}
              {canApprove && (
                <button type="button" onClick={handleBulkApproveMonth} className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Approve All ({selectedMonth})
                </button>
              )}
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Date</th>
                  <th className="p-2">Employee</th>
                  <th className="p-2">In / Out</th>
                  <th className="p-2 text-right">Hrs / OT</th>
                  <th className="p-2">Status &amp; Source</th>
                  <th className="p-2">Approval Gate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRecords.length === 0 ? (
                  <tr><td colSpan={6} className="p-5 text-center text-slate-400">No attendance records matching this filter.</td></tr>
                ) : (
                  filteredRecords.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2 font-mono">{a.date}</td>
                      <td className="p-2 font-bold">{a.empCode} – {a.employeeName}</td>
                      <td className="p-2 font-mono">{a.inTime} → {a.outTime || 'Active'}</td>
                      <td className="p-2 text-right font-mono">{a.workedHours}h {a.overtimeHours > 0 ? `(+${a.overtimeHours} OT)` : ''}</td>
                      <td className="p-2">
                        <span className={`font-bold ${a.status === 'Late' || a.status === 'Absent' ? 'text-rose-700' : 'text-emerald-700'}`}>{a.status}</span>
                        <span className="text-slate-400 ml-1.5">[{a.source}]</span>
                        {a.lateMinutes > 0 && <span className="text-[11px] text-amber-700 ml-1">({a.lateMinutes}m late)</span>}
                      </td>
                      <td className="p-2">
                        {a.approvalStatus === 'Approved' ? (
                          <span className="text-emerald-700 font-bold">Approved ({a.approvedBy || 'Admin'})</span>
                        ) : canApprove ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateState((prev) => ({
                                  ...prev,
                                  payrollAttendanceRecords: (prev.payrollAttendanceRecords || []).map((x) =>
                                    x.id === a.id ? { ...x, approvalStatus: 'Approved', approvedBy: currentUser?.name || 'Admin' } : x
                                  ),
                                }))
                              }
                              className="px-2 py-0.5 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateState((prev) => ({
                                  ...prev,
                                  payrollAttendanceRecords: (prev.payrollAttendanceRecords || []).map((x) =>
                                    x.id === a.id ? { ...x, approvalStatus: 'Rejected' } : x
                                  ),
                                }))
                              }
                              className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-amber-700 font-semibold">{a.approvalStatus}</span>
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
