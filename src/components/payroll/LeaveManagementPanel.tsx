import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollCompOffRecord,
  PayrollLeaveRequest,
  PayrollLeaveType,
} from '../../types';
import { hasUserPermission } from '../../utils/payrollEnterpriseEngine';
import { money, uid } from '../../utils/tds';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import { CheckCircle2, Plus, XCircle } from 'lucide-react';

export type LeaveSubKey =
  | 'lv_apply'
  | 'lv_approve'
  | 'lv_types'
  | 'lv_balance'
  | 'lv_encash'
  | 'lv_compoff'
  | 'lv_lwp'
  | 'lv_history'
  | 'lv_summary';

interface LeaveManagementPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: LeaveSubKey;
  onChangeSub: (sub: LeaveSubKey) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const SUB_TABS: Array<{ id: LeaveSubKey; label: string }> = [
  { id: 'lv_apply', label: '1. Leave Application' },
  { id: 'lv_approve', label: '2. Approval Queue' },
  { id: 'lv_types', label: '3. Leave Types Master' },
  { id: 'lv_balance', label: '4. Leave Balance' },
  { id: 'lv_encash', label: '5. Leave Encashment' },
  { id: 'lv_compoff', label: '6. Comp-Off' },
  { id: 'lv_lwp', label: '7. LWP Register' },
  { id: 'lv_history', label: '8. Leave History' },
  { id: 'lv_summary', label: '9. Monthly Summary' },
];

export const LeaveManagementPanel: React.FC<LeaveManagementPanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const canApprove = hasUserPermission(currentUser, 'approve');
  const employees = state.payrollEmployees || [];
  const leaveTypes = state.payrollLeaveTypes || [];
  const leaveRequests = state.payrollLeaveRequests || [];
  const compOffs = state.payrollCompOffs || [];

  const [empId, setEmpId] = useState(currentUser?.employeeId || employees[0]?.id || '');
  const [typeCode, setTypeCode] = useState(leaveTypes[0]?.shortCode || 'CL');
  const [fromDate, setFromDate] = useState(new Date().toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');

  // New leave type
  const [ltName, setLtName] = useState('');
  const [ltCode, setLtCode] = useState('');
  const [ltQuota, setLtQuota] = useState(12);
  const [ltPaid, setLtPaid] = useState(true);

  // Encashment
  const [encashDays, setEncashDays] = useState(5);

  // Comp-off
  const [coDate, setCoDate] = useState(new Date().toISOString().slice(0, 10));
  const [coReason, setCoReason] = useState('');

  const handleApplyLeave = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === (empId || employees[0]?.id));
    if (!emp) {
      notify('Add an employee in Employee Master before submitting leave.', 'warning');
      return;
    }
    const lt = leaveTypes.find((t) => t.shortCode === typeCode) || {
      name: typeCode,
      shortCode: typeCode,
      paid: typeCode !== 'LWP',
    };
    const d1 = new Date(`${fromDate}T00:00:00`).getTime();
    const d2 = new Date(`${toDate}T00:00:00`).getTime();
    const days = Math.max(1, Math.round((d2 - d1) / (24 * 60 * 60 * 1000)) + 1);

    const req: PayrollLeaveRequest = {
      id: uid(),
      code: emp.code || 'GENERAL',
      employeeId: emp.id,
      empCode: emp.empCode,
      employeeName: emp.fullName,
      department: emp.department,
      leaveTypeCode: lt.shortCode,
      leaveTypeName: lt.name,
      fromDate,
      toDate,
      days,
      paid: lt.paid,
      reason: reason.trim() || 'Personal / Medical Leave',
      appliedAt: new Date().toISOString(),
      status: 'Pending',
    };
    onUpdateState((prev) => ({
      ...prev,
      payrollLeaveRequests: [req, ...(prev.payrollLeaveRequests || [])],
    }));
    setReason('');
    notify(`Submitted ${req.days}-day ${req.leaveTypeCode} leave request for ${emp.fullName}.`, 'success');
  };

  const leaveBalanceRows = useMemo(() => {
    return employees.map((emp) => {
      const empReqs = leaveRequests.filter((r) => r.employeeId === emp.id && r.status === 'Approved');
      const usedCl = empReqs.filter((r) => r.leaveTypeCode === 'CL').reduce((s, r) => s + r.days, 0);
      const usedSl = empReqs.filter((r) => r.leaveTypeCode === 'SL').reduce((s, r) => s + r.days, 0);
      const usedEl = empReqs.filter((r) => r.leaveTypeCode === 'EL').reduce((s, r) => s + r.days, 0);
      const usedLwp = empReqs.filter((r) => !r.paid).reduce((s, r) => s + r.days, 0);

      const clQ = leaveTypes.find((t) => t.shortCode === 'CL')?.annualQuota ?? 12;
      const slQ = leaveTypes.find((t) => t.shortCode === 'SL')?.annualQuota ?? 8;
      const elQ = leaveTypes.find((t) => t.shortCode === 'EL')?.annualQuota ?? 15;
      return {
        emp,
        clBal: Math.max(0, clQ - usedCl),
        slBal: Math.max(0, slQ - usedSl),
        elBal: Math.max(0, elQ - usedEl),
        lwpDays: usedLwp,
      };
    });
  }, [employees, leaveRequests, leaveTypes]);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap items-center gap-1 text-xs">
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

      {/* D.1 LEAVE APPLICATION */}
      {activeSub === 'lv_apply' && (
        <SuiteSectionCard title="Submit Leave Application" subtitle="Approved paid/unpaid (LWP) leaves automatically update Payroll payable days">
          <form onSubmit={handleApplyLeave} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
            <select value={empId || employees[0]?.id || ''} onChange={(e) => setEmpId(e.target.value)} className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <select value={typeCode} onChange={(e) => setTypeCode(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {leaveTypes.map((t) => (
                <option key={t.id} value={t.shortCode}>{t.shortCode} – {t.name} ({t.paid ? 'Paid' : 'LWP'})</option>
              ))}
            </select>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">Apply Leave</button>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason / Handover coverage note..." className="sm:col-span-6 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
          </form>
        </SuiteSectionCard>
      )}

      {/* D.3 LEAVE TYPES MASTER */}
      {activeSub === 'lv_types' && (
        <SuiteSectionCard title="Leave Types Master" subtitle="Configure annual leave quotas, paid vs Leave Without Pay (LWP), and encashment flags">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 mb-4 text-xs">
            <input value={ltCode} onChange={(e) => setLtCode(e.target.value.toUpperCase())} placeholder="Code (e.g. ML)" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input value={ltName} onChange={(e) => setLtName(e.target.value)} placeholder="Leave Name..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <input type="number" value={ltQuota} onChange={(e) => setLtQuota(Number(e.target.value))} placeholder="Annual Quota" className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <label className="flex items-center gap-2 px-2 font-semibold">
              <input type="checkbox" checked={ltPaid} onChange={(e) => setLtPaid(e.target.checked)} /> Paid Leave
            </label>
            <button
              type="button"
              onClick={() => {
                if (!ltCode.trim() || !ltName.trim()) return;
                const item: PayrollLeaveType = {
                  id: uid(),
                  code: 'GENERAL',
                  name: ltName.trim(),
                  shortCode: ltCode.trim(),
                  annualQuota: ltQuota,
                  paid: ltPaid,
                  carryForward: false,
                  encashable: false,
                  active: true,
                };
                onUpdateState((prev) => ({ ...prev, payrollLeaveTypes: [...(prev.payrollLeaveTypes || []), item] }));
                setLtCode('');
                setLtName('');
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Add Leave Type
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {leaveTypes.map((t) => (
              <div key={t.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="font-bold">{t.shortCode} · {t.name}</div>
                  <div className="text-[11px] text-slate-500">Quota: {t.annualQuota} days/yr · {t.paid ? 'Paid' : 'Unpaid (LWP)'}</div>
                </div>
              </div>
            ))}
          </div>
        </SuiteSectionCard>
      )}

      {/* D.4 LEAVE BALANCE REGISTER */}
      {activeSub === 'lv_balance' && (
        <SuiteSectionCard title="Leave Balance Register" subtitle="Real-time CL, SL, EL & LWP balances computed from approved applications">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2 text-right">CL Balance</th>
                  <th className="p-2 text-right">SL Balance</th>
                  <th className="p-2 text-right">EL Balance</th>
                  <th className="p-2 text-right">LWP Taken</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {leaveBalanceRows.map((row) => (
                  <tr key={row.emp.id}>
                    <td className="p-2 font-sans font-bold">{row.emp.empCode} – {row.emp.fullName}</td>
                    <td className="p-2 text-right">{row.clBal}</td>
                    <td className="p-2 text-right">{row.slBal}</td>
                    <td className="p-2 text-right text-emerald-700 font-bold">{row.elBal}</td>
                    <td className="p-2 text-right text-rose-700 font-bold">{row.lwpDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* D.5 LEAVE ENCASHMENT */}
      {activeSub === 'lv_encash' && (
        <SuiteSectionCard title="Earned Leave Encashment Calculator" subtitle="Computes encashment value on Basic Pay / 30 days">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 text-xs">
            <select value={empId || employees[0]?.id || ''} onChange={(e) => setEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 font-semibold">
              <span>Days to Encash:</span>
              <input type="number" min={1} max={30} value={encashDays} onChange={(e) => setEncashDays(Number(e.target.value))} className="w-24 border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
            </label>
            {(() => {
              const emp = employees.find((e) => e.id === (empId || employees[0]?.id));
              const amt = emp ? Math.round(((emp.monthlyBasic || 0) / 30) * encashDays) : 0;
              return (
                <div className="p-2.5 rounded-lg bg-[#fff1f2] border border-[#fecdd3] font-bold text-[#881337] flex items-center justify-between">
                  <span>Encashment Payout:</span>
                  <span className="font-mono text-sm">{money(amt)}</span>
                </div>
              );
            })()}
          </div>
        </SuiteSectionCard>
      )}

      {/* D.6 COMPENSATORY OFF */}
      {activeSub === 'lv_compoff' && (
        <SuiteSectionCard title="Compensatory Off (Comp-Off) Register" subtitle="Track weekend/holiday duty credits & expiry">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-4 text-xs">
            <select value={empId || employees[0]?.id || ''} onChange={(e) => setEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
              ))}
            </select>
            <input type="date" value={coDate} onChange={(e) => setCoDate(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-mono" />
            <input value={coReason} onChange={(e) => setCoReason(e.target.value)} placeholder="Holiday / Audit filing reason..." className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
            <button
              type="button"
              onClick={() => {
                const emp = employees.find((x) => x.id === (empId || employees[0]?.id));
                if (!emp) return;
                const exp = new Date(`${coDate}T00:00:00`);
                exp.setDate(exp.getDate() + 90);
                const co: PayrollCompOffRecord = {
                  id: uid(),
                  employeeId: emp.id,
                  empCode: emp.empCode,
                  employeeName: emp.fullName,
                  workedDate: coDate,
                  reason: coReason || 'Extra Weekend / Deadline Duty',
                  daysEarned: 1,
                  expiryDate: exp.toISOString().slice(0, 10),
                  status: 'Pending',
                };
                onUpdateState((prev) => ({ ...prev, payrollCompOffs: [co, ...(prev.payrollCompOffs || [])] }));
                setCoReason('');
              }}
              className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer"
            >
              + Claim Comp-Off
            </button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                <th className="p-2">Employee</th>
                <th className="p-2">Worked Date</th>
                <th className="p-2">Expiry</th>
                <th className="p-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {compOffs.map((c) => (
                <tr key={c.id}>
                  <td className="p-2 font-bold">{c.empCode} – {c.employeeName}</td>
                  <td className="p-2 font-mono">{c.workedDate}</td>
                  <td className="p-2 font-mono">{c.expiryDate}</td>
                  <td className="p-2 font-bold">{c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SuiteSectionCard>
      )}

      {/* LEAVE REQUEST TABLE (D.1, D.2, D.7, D.8, D.9) */}
      {['lv_apply', 'lv_approve', 'lv_lwp', 'lv_history', 'lv_summary'].includes(activeSub) && (
        <SuiteSectionCard
          title={
            activeSub === 'lv_lwp'
              ? 'Leave Without Pay (LWP) Register'
              : activeSub === 'lv_approve'
              ? 'Leave Approval Queue'
              : 'Leave Applications & History'
          }
          subtitle="Approve or reject leave requests — approved LWP deducts automatically during Payroll Run"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2">Leave Type</th>
                  <th className="p-2">Dates</th>
                  <th className="p-2 text-right">Days</th>
                  <th className="p-2">Status</th>
                  <th className="p-2 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {leaveRequests
                  .filter((r) => (activeSub === 'lv_lwp' ? !r.paid : activeSub === 'lv_approve' ? r.status === 'Pending' : true))
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="p-2 font-bold">{r.empCode} – {r.employeeName}</td>
                      <td className="p-2">{r.leaveTypeCode} ({r.paid ? 'Paid' : 'LWP'})</td>
                      <td className="p-2 font-mono">{r.fromDate} → {r.toDate}</td>
                      <td className="p-2 text-right font-mono font-bold">{r.days}</td>
                      <td className="p-2 font-bold text-[#881337]">{r.status}</td>
                      <td className="p-2 text-right space-x-1">
                        {r.status === 'Pending' && canApprove ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateState((prev) => ({
                                  ...prev,
                                  payrollLeaveRequests: (prev.payrollLeaveRequests || []).map((x) =>
                                    x.id === r.id ? { ...x, status: 'Approved', reviewedBy: currentUser?.name || 'Admin', reviewedAt: new Date().toISOString() } : x
                                  ),
                                }))
                              }
                              className="px-2 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateState((prev) => ({
                                  ...prev,
                                  payrollLeaveRequests: (prev.payrollLeaveRequests || []).map((x) =>
                                    x.id === r.id ? { ...x, status: 'Rejected', reviewedBy: currentUser?.name || 'Admin' } : x
                                  ),
                                }))
                              }
                              className="px-2 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-slate-400">{r.reviewedBy || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}
    </div>
  );
};
