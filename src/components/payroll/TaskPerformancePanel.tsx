import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  PayrollAppraisalRecord,
  PayrollTaskRecord,
} from '../../types';
import { hasUserPermission } from '../../utils/payrollEnterpriseEngine';
import { money, uid } from '../../utils/tds';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import { Award, CheckCircle2, ClipboardList, Plus, TrendingUp } from 'lucide-react';

export type TaskPerfSubKey =
  | 'tsk_allocate'
  | 'tsk_daily'
  | 'tsk_pending'
  | 'tsk_completed'
  | 'tsk_team'
  | 'tsk_appraisal'
  | 'tsk_perf_reports'
  | 'tsk_increments';

interface TaskPerformancePanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: TaskPerfSubKey;
  onChangeSub: (sub: TaskPerfSubKey) => void;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const SUB_TABS: Array<{ id: TaskPerfSubKey; label: string }> = [
  { id: 'tsk_allocate', label: '1. Task Allocation' },
  { id: 'tsk_daily', label: '2. Daily Work Register' },
  { id: 'tsk_pending', label: '3. Pending Work' },
  { id: 'tsk_completed', label: '4. Completed Tasks' },
  { id: 'tsk_team', label: '5. Team Allocation' },
  { id: 'tsk_appraisal', label: '6. Performance Assessment' },
  { id: 'tsk_perf_reports', label: '7. Performance Reports' },
  { id: 'tsk_increments', label: '8. Appraisal & Revisions' },
];

export const TaskPerformancePanel: React.FC<TaskPerformancePanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const canApprove = hasUserPermission(currentUser, 'approve');
  const canSalary = hasUserPermission(currentUser, 'salaryAccess');

  const employees = state.payrollEmployees || [];
  const clients = state.clients || [];
  const tasks = state.payrollTasks || [];
  const appraisals = state.payrollAppraisals || [];

  // New Task Draft
  const [title, setTitle] = useState('');
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [clientCode, setClientCode] = useState(clients[0]?.code || '');
  const [category, setCategory] = useState<PayrollTaskRecord['category']>('Tax Filing');
  const [priority, setPriority] = useState<PayrollTaskRecord['priority']>('Medium');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [estHours, setEstHours] = useState(4);

  // Appraisal Draft
  const [appEmpId, setAppEmpId] = useState(employees[0]?.id || '');
  const [periodLabel, setPeriodLabel] = useState(state.ui?.fy || '2026-27');
  const [attScore, setAttScore] = useState(9);
  const [taskScore, setTaskScore] = useState(8);
  const [techScore, setTechScore] = useState(8);
  const [teamScore, setTeamScore] = useState(9);
  const [incPct, setIncPct] = useState(10);
  const [appRemarks, setAppRemarks] = useState('');

  const handleAssignTask = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === (empId || employees[0]?.id));
    if (!emp || !title.trim()) {
      notify('Select an employee and enter task title.', 'warning');
      return;
    }
    const client = clients.find((c) => c.code === clientCode);
    const task: PayrollTaskRecord = {
      id: uid(),
      code: emp.code || 'GENERAL',
      title: title.trim(),
      clientCode: client?.code,
      clientName: client?.name,
      category,
      assignedToEmployeeId: emp.id,
      assignedToName: emp.fullName,
      assignedBy: currentUser?.name || 'Admin',
      priority,
      dueDate,
      estimatedHours: estHours,
      loggedHours: 0,
      workDate: new Date().toISOString().slice(0, 10),
      status: 'Assigned',
    };
    onUpdateState((prev) => ({
      ...prev,
      payrollTasks: [task, ...(prev.payrollTasks || [])],
    }));
    setTitle('');
    notify(`Assigned "${task.title}" to ${emp.fullName}.`, 'success');
  };

  const handleSaveAppraisal = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === (appEmpId || employees[0]?.id));
    if (!emp) return;
    const avg = Number(((attScore + taskScore + techScore + teamScore) / 4).toFixed(2));
    const currentGross =
      (emp.monthlyBasic || 0) + (emp.monthlyHra || 0) + (emp.monthlyAllowances || 0) + (emp.specialAllowance || 0);
    const recommendedGross = Math.round(currentGross * (1 + incPct / 100));
    const rec: PayrollAppraisalRecord = {
      id: uid(),
      employeeId: emp.id,
      empCode: emp.empCode,
      employeeName: emp.fullName,
      department: emp.department,
      periodLabel,
      reviewerName: currentUser?.name || 'Manager',
      attendanceScore: attScore,
      taskDeliveryScore: taskScore,
      technicalAccuracyScore: techScore,
      teamworkScore: teamScore,
      overallRating: avg,
      currentMonthlyGross: currentGross,
      recommendedIncrementPct: incPct,
      recommendedMonthlyGross: recommendedGross,
      status: 'Submitted',
      remarks: appRemarks.trim() || 'Consistent tax compliance & timely deliverables',
      updatedAt: new Date().toISOString(),
    };
    onUpdateState((prev) => ({
      ...prev,
      payrollAppraisals: [rec, ...(prev.payrollAppraisals || [])],
    }));
    setAppRemarks('');
    notify(`Saved appraisal scorecard (${avg}/10) for ${emp.fullName}.`, 'success');
  };

  const perfSummary = useMemo(() => {
    return employees.map((emp) => {
      const empTasks = tasks.filter((t) => t.assignedToEmployeeId === emp.id);
      const completed = empTasks.filter((t) => t.status === 'Completed').length;
      const hours = empTasks.reduce((s, t) => s + (t.loggedHours || 0), 0);
      return {
        emp,
        total: empTasks.length,
        completed,
        pending: empTasks.length - completed,
        hours,
      };
    });
  }, [employees, tasks]);

  const filteredTasks = useMemo(() => {
    if (activeSub === 'tsk_pending') return tasks.filter((t) => t.status !== 'Completed');
    if (activeSub === 'tsk_completed') return tasks.filter((t) => t.status === 'Completed');
    return tasks;
  }, [tasks, activeSub]);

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

      {/* G.1–G.5 TASK MANAGEMENT */}
      {['tsk_allocate', 'tsk_daily', 'tsk_pending', 'tsk_completed', 'tsk_team'].includes(activeSub) && (
        <div className="space-y-4">
          <SuiteSectionCard title="Assign Task / Daily Work Log" subtitle="Allocate statutory compliance, audit, GST, ITR & TDS deliverables to Managers, Team Leaders & Articles">
            <form onSubmit={handleAssignTask} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Deliverable / Task Title..." className="sm:col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
              <select value={empId || employees[0]?.id || ''} onChange={(e) => setEmpId(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900 font-bold">
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
                ))}
              </select>
              <select value={category} onChange={(e) => setCategory(e.target.value as any)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900">
                {['Tax Filing', 'GST', 'TDS', 'Audit', 'Accounting', 'ROC', 'Payroll', 'Admin'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-2 bg-white dark:bg-slate-900 font-mono" />
              <button type="submit" className="px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">+ Assign Task</button>
            </form>
          </SuiteSectionCard>

          <SuiteSectionCard title={`Task Register (${filteredTasks.length})`} subtitle="Log hours, mark In Progress / Completed & monitor pending client work">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                    <th className="p-2">Task &amp; Category</th>
                    <th className="p-2">Assignee</th>
                    <th className="p-2">Due Date</th>
                    <th className="p-2 text-right">Logged Hrs</th>
                    <th className="p-2">Status</th>
                    <th className="p-2 text-right">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredTasks.map((t) => (
                    <tr key={t.id}>
                      <td className="p-2">
                        <div className="font-bold">{t.title}</div>
                        <div className="text-[11px] text-slate-500">{t.category} · {t.clientName || 'Internal'}</div>
                      </td>
                      <td className="p-2 font-semibold">{t.assignedToName}</td>
                      <td className="p-2 font-mono">{t.dueDate}</td>
                      <td className="p-2 text-right font-mono">
                        <input
                          type="number"
                          step="0.5"
                          value={t.loggedHours}
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              payrollTasks: (prev.payrollTasks || []).map((x) =>
                                x.id === t.id ? { ...x, loggedHours: Number(e.target.value) } : x
                              ),
                            }))
                          }
                          className="w-16 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 text-right bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="p-2 font-bold text-[#881337]">{t.status}</td>
                      <td className="p-2 text-right">
                        {t.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                payrollTasks: (prev.payrollTasks || []).map((x) =>
                                  x.id === t.id ? { ...x, status: 'Completed', completedAt: new Date().toISOString() } : x
                                ),
                              }))
                            }
                            className="px-2.5 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                          >
                            Mark Done
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SuiteSectionCard>
        </div>
      )}

      {/* G.6, G.7, G.8 PERFORMANCE APPRAISAL & SALARY REVISION */}
      {['tsk_appraisal', 'tsk_perf_reports', 'tsk_increments'].includes(activeSub) && (
        <div className="space-y-4">
          <SuiteSectionCard title="Employee Performance Assessment & Increment Proposal" subtitle="Evaluate attendance discipline, task completion, technical accuracy & recommend salary revisions">
            <form onSubmit={handleSaveAppraisal} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
              <select value={appEmpId || employees[0]?.id || ''} onChange={(e) => setAppEmpId(e.target.value)} className="col-span-2 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 font-bold">
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.empCode} – {e.fullName}</option>
                ))}
              </select>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Attendance (1-10)</span>
                <input type="number" min={1} max={10} value={attScore} onChange={(e) => setAttScore(Number(e.target.value))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Delivery (1-10)</span>
                <input type="number" min={1} max={10} value={taskScore} onChange={(e) => setTaskScore(Number(e.target.value))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Technical (1-10)</span>
                <input type="number" min={1} max={10} value={techScore} onChange={(e) => setTechScore(Number(e.target.value))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Increment %</span>
                <input type="number" min={0} max={100} value={incPct} onChange={(e) => setIncPct(Number(e.target.value))} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono font-bold" />
              </label>
              <input value={appRemarks} onChange={(e) => setAppRemarks(e.target.value)} placeholder="Appraisal feedback & promotion remarks..." className="col-span-2 sm:col-span-4 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900" />
              <button type="submit" className="col-span-2 px-3 py-2 rounded-lg bg-[#881337] text-white font-bold cursor-pointer">Save Appraisal Scorecard</button>
            </form>
          </SuiteSectionCard>

          <SuiteSectionCard title="Performance Summary & Increment Recommendations" subtitle="Admin can approve & apply recommended salary increments directly to Employee Master">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                    <th className="p-2">Employee</th>
                    <th className="p-2 text-right">Rating (/10)</th>
                    <th className="p-2 text-right">Increment %</th>
                    {canSalary && <th className="p-2 text-right">Proposed Gross</th>}
                    <th className="p-2">Status</th>
                    <th className="p-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                  {appraisals.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2 font-sans font-bold">{a.empCode} – {a.employeeName}</td>
                      <td className="p-2 text-right font-bold">{a.overallRating}</td>
                      <td className="p-2 text-right text-emerald-700 font-bold">+{a.recommendedIncrementPct}%</td>
                      {canSalary && <td className="p-2 text-right font-bold">{money(a.recommendedMonthlyGross)}</td>}
                      <td className="p-2 font-sans font-bold">{a.status}</td>
                      <td className="p-2 text-right font-sans">
                        {canApprove && canSalary && a.status !== 'Applied to Salary' && (
                          <button
                            type="button"
                            onClick={() => {
                              const mult = 1 + a.recommendedIncrementPct / 100;
                              onUpdateState((prev) => ({
                                ...prev,
                                payrollAppraisals: (prev.payrollAppraisals || []).map((x) =>
                                  x.id === a.id ? { ...x, status: 'Applied to Salary' } : x
                                ),
                                payrollEmployees: (prev.payrollEmployees || []).map((e) =>
                                  e.id === a.employeeId
                                    ? {
                                        ...e,
                                        monthlyBasic: Math.round(e.monthlyBasic * mult),
                                        monthlyHra: Math.round(e.monthlyHra * mult),
                                        monthlyAllowances: Math.round(e.monthlyAllowances * mult),
                                      }
                                    : e
                                ),
                              }));
                              notify(`Applied +${a.recommendedIncrementPct}% increment to ${a.employeeName}'s Salary Master.`, 'success');
                            }}
                            className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                          >
                            Apply Increment
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SuiteSectionCard>

          <SuiteSectionCard title="Task Productivity Matrix by Employee" subtitle="Live completion rate & logged hours across team">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              {perfSummary.map((p) => (
                <div key={p.emp.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="font-bold">{p.emp.fullName}</div>
                    <div className="text-[11px] text-slate-500">{p.completed}/{p.total} Tasks Done · {p.hours}h logged</div>
                  </div>
                  <span className="font-mono font-bold text-[#881337]">
                    {p.total > 0 ? Math.round((p.completed / p.total) * 100) : 100}%
                  </span>
                </div>
              ))}
            </div>
          </SuiteSectionCard>
        </div>
      )}
    </div>
  );
};
