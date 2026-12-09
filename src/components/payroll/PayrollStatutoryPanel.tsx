import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
} from '../../types';
import { computeOldVsNewTax } from '../../utils/practiceSuites';
import {
  buildStatutoryChallansFromRuns,
  hasUserPermission,
} from '../../utils/payrollEnterpriseEngine';
import { money } from '../../utils/tds';
import { SuiteSectionCard } from '../ExecutiveDashboardKit';
import { useUiFeedback } from '../UiFeedback';
import { CalendarClock, CheckCircle2, Lock, Scale } from 'lucide-react';

export type StatutorySubKey =
  | 'stat_form16'
  | 'stat_epf'
  | 'stat_esi'
  | 'stat_pt'
  | 'stat_lwf'
  | 'stat_tds'
  | 'stat_challans'
  | 'stat_register'
  | 'stat_recon'
  | 'stat_due_dates';

interface PayrollStatutoryPanelProps {
  state: AppState;
  currentUser: AppUser | null;
  activeSub: StatutorySubKey;
  onChangeSub: (sub: StatutorySubKey) => void;
  governingAct: 'ACT_1961' | 'ACT_2025';
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
}

const SUB_TABS: Array<{ id: StatutorySubKey; label: string }> = [
  { id: 'stat_form16', label: '1. Form 24Q & 16' },
  { id: 'stat_epf', label: '2. EPF (12%+12%)' },
  { id: 'stat_esi', label: '3. ESI (0.75%+3.25%)' },
  { id: 'stat_pt', label: '4. Prof. Tax' },
  { id: 'stat_lwf', label: '5. LWF' },
  { id: 'stat_tds', label: '6. Salary TDS' },
  { id: 'stat_challans', label: '7. Returns & Challans' },
  { id: 'stat_register', label: '8. Employee Reg.' },
  { id: 'stat_recon', label: '9. Monthly Recon' },
  { id: 'stat_due_dates', label: '10. Due Date Tracker' },
];

export const PayrollStatutoryPanel: React.FC<PayrollStatutoryPanelProps> = ({
  state,
  currentUser,
  activeSub,
  onChangeSub,
  governingAct,
  onUpdateState,
}) => {
  const { notify } = useUiFeedback();
  const canStatutory = hasUserPermission(currentUser, 'statutoryAccess');
  const canApprove = hasUserPermission(currentUser, 'approve');

  const employees = state.payrollEmployees || [];
  const runs = state.payrollRuns || [];
  const challans = state.payrollStatutoryChallans || [];
  const [selectedMonth, setSelectedMonth] = useState(`${(state.ui?.fy || '2026-27').slice(0, 4)}-04`);

  const annualProjections = useMemo(() => {
    return employees.map((emp) => {
      const annualGross =
        ((emp.monthlyBasic || 0) + (emp.monthlyHra || 0) + (emp.monthlyAllowances || 0) + (emp.specialAllowance || 0)) * 12 +
        (emp.perquisitesAnnual || 0);
      const cmp = computeOldVsNewTax({
        category: 'Individual (<60)',
        salaryIncome: annualGross,
        housePropertyIncome: 0,
        businessIncome: 0,
        capitalGains: 0,
        otherSources: 0,
        deductions80C: emp.declared80C || 0,
        deductions80D: emp.declared80D || 0,
        deductionsOther: emp.taxRegime === 'Old' ? Math.round((emp.monthlyHra || 0) * 12 * 0.4) : 0,
      });
      const selectedTax = emp.taxRegime === 'Old' ? cmp.oldTotalTax : cmp.newTotalTax;
      const deductedYtd = runs.filter((r) => r.employeeId === emp.id).reduce((s, r) => s + (r.tdsDeducted || 0), 0);
      return { emp, annualGross, cmp, selectedTax, deductedYtd };
    });
  }, [employees, runs, governingAct]);

  const monthRuns = useMemo(() => runs.filter((r) => r.monthYear === selectedMonth), [runs, selectedMonth]);
  const monthChallans = useMemo(() => challans.filter((c) => c.monthYear === selectedMonth), [challans, selectedMonth]);

  if (!canStatutory) {
    return (
      <SuiteSectionCard title="Employee Statutory Compliance Restricted" subtitle="Access Controlled by Practice Administrator">
        <div className="p-6 text-center text-xs space-y-2">
          <Lock className="w-8 h-8 mx-auto text-[#881337]" />
          <div className="font-bold">Statutory Compliance Permission Required</div>
          <p className="text-slate-500">Enable Statutory Access in B.11 Role &amp; Action Permissions to view EPF, ESI, PT, LWF &amp; Form 24Q filings.</p>
        </div>
      </SuiteSectionCard>
    );
  }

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
          <div className="flex items-center gap-2">
            <span className="font-semibold">Return Month:</span>
            <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-mono" />
            <span className="text-slate-500 font-semibold">
              Act: {governingAct === 'ACT_2025' ? 'Income-tax Act, 2025 (Cl. 392)' : 'Income-tax Act, 1961 (Sec 192)'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const generated = buildStatutoryChallansFromRuns(runs, selectedMonth, state.ui?.fy || '2026-27');
              if (generated.length === 0) {
                notify(`Process payroll for ${selectedMonth} first to generate statutory challans.`, 'warning');
                return;
              }
              onUpdateState((prev) => ({
                ...prev,
                payrollStatutoryChallans: [
                  ...generated,
                  ...(prev.payrollStatutoryChallans || []).filter((c) => c.monthYear !== selectedMonth),
                ],
              }));
              notify(`Synced ${generated.length} statutory return challan(s) for ${selectedMonth}.`, 'success');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
          >
            Sync Challans from Payroll ({selectedMonth})
          </button>
        </div>
      </div>

      {/* F.1 & F.6 ANNUAL FORM 24Q / 16 & SALARY TDS PROJECTION */}
      {(activeSub === 'stat_form16' || activeSub === 'stat_tds') && (
        <SuiteSectionCard
          title="Annual Form 24Q / Form 16 Part-B & Dual-Act Salary TDS Projection"
          subtitle={`Old vs New Regime Comparison under ${governingAct === 'ACT_2025' ? 'IT Act 2025 Clause 392' : 'IT Act 1961 Section 192'}`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee &amp; PAN</th>
                  <th className="p-2 text-right">Annual Gross</th>
                  <th className="p-2 text-right">Old Regime Tax</th>
                  <th className="p-2 text-right">New Regime Tax</th>
                  <th className="p-2 text-right">Selected Tax</th>
                  <th className="p-2 text-right">TDS Deducted YTD</th>
                  <th className="p-2 text-right">Balance TDS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {annualProjections.map(({ emp, annualGross, cmp, selectedTax, deductedYtd }) => (
                  <tr key={emp.id}>
                    <td className="p-2 font-sans">
                      <div className="font-bold">{emp.empCode} – {emp.fullName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{emp.pan} · {emp.taxRegime} Regime</div>
                    </td>
                    <td className="p-2 text-right">{money(annualGross)}</td>
                    <td className="p-2 text-right">{money(cmp.oldTotalTax)}</td>
                    <td className="p-2 text-right">{money(cmp.newTotalTax)}</td>
                    <td className="p-2 text-right font-bold text-[#881337]">{money(selectedTax)}</td>
                    <td className="p-2 text-right text-emerald-700 font-bold">{money(deductedYtd)}</td>
                    <td className="p-2 text-right font-bold">{money(Math.max(0, selectedTax - deductedYtd))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* F.2, F.3, F.4, F.5, F.8 EMPLOYEE-WISE STATUTORY CONTRIBUTION REGISTER */}
      {['stat_epf', 'stat_esi', 'stat_pt', 'stat_lwf', 'stat_register'].includes(activeSub) && (
        <SuiteSectionCard
          title={`Employee-wise Statutory Contribution Register — ${selectedMonth}`}
          subtitle="EPF (12% EE + 12% ER) · ESI (0.75% EE + 3.25% ER) · State PT · LWF · Salary TDS"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Employee</th>
                  <th className="p-2 text-right">Gross Pay</th>
                  <th className="p-2 text-right">EPF (EE / ER)</th>
                  <th className="p-2 text-right">ESI (EE / ER)</th>
                  <th className="p-2 text-right">Prof. Tax</th>
                  <th className="p-2 text-right">LWF (EE/ER)</th>
                  <th className="p-2 text-right">TDS 192/392</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {monthRuns.length === 0 ? (
                  <tr><td colSpan={7} className="p-4 text-center font-sans text-slate-400">No payroll runs processed for {selectedMonth}.</td></tr>
                ) : (
                  monthRuns.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2 font-sans font-bold">{r.empCode} – {r.employeeName}</td>
                      <td className="p-2 text-right">{money(r.grossPay)}</td>
                      <td className="p-2 text-right">{money(r.epfEmployee)} / {money(r.epfEmployer || r.epfEmployee)}</td>
                      <td className="p-2 text-right">{money(r.esiEmployee)} / {money(r.esiEmployer || 0)}</td>
                      <td className="p-2 text-right">{money(r.profTax)}</td>
                      <td className="p-2 text-right">{money(r.lwfEmployee || 0)} / {money(r.lwfEmployer || 0)}</td>
                      <td className="p-2 text-right font-bold text-[#881337]">{money(r.tdsDeducted)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SuiteSectionCard>
      )}

      {/* F.7, F.9, F.10 STATUTORY CHALLANS, RECONCILIATION & DUE DATES */}
      {['stat_challans', 'stat_recon', 'stat_due_dates'].includes(activeSub) && (
        <SuiteSectionCard
          title="Statutory Challans, Monthly Reconciliation & Compliance Due Date Tracker"
          subtitle="Statutory deadlines: TDS Challan 281 (7th) · EPF ECR & ESIC (15th) · PT & LWF (Monthly/Half-Yearly)"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-left">
                  <th className="p-2">Statute &amp; Month</th>
                  <th className="p-2">Due Date</th>
                  <th className="p-2 text-right">EE Share</th>
                  <th className="p-2 text-right">ER Share</th>
                  <th className="p-2 text-right">Total Payable</th>
                  <th className="p-2">TRRN / Challan Ref</th>
                  <th className="p-2">Status</th>
                  <th className="p-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {(monthChallans.length > 0 ? monthChallans : challans).length === 0 ? (
                  <tr><td colSpan={8} className="p-4 text-center font-sans text-slate-400">Click "Sync Challans from Payroll" above after processing monthly payroll.</td></tr>
                ) : (
                  (monthChallans.length > 0 ? monthChallans : challans).map((c) => (
                    <tr key={c.id}>
                      <td className="p-2 font-sans font-bold text-[#881337]">{c.statute} ({c.monthYear})</td>
                      <td className="p-2">{c.dueDate}</td>
                      <td className="p-2 text-right">{money(c.employeeShare)}</td>
                      <td className="p-2 text-right">{money(c.employerShare)}</td>
                      <td className="p-2 text-right font-bold">{money(c.totalPayable)}</td>
                      <td className="p-2">
                        <input
                          value={c.challanOrTrrn}
                          placeholder="TRRN / BSR-Challan"
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              payrollStatutoryChallans: (prev.payrollStatutoryChallans || []).map((x) =>
                                x.id === c.id ? { ...x, challanOrTrrn: e.target.value } : x
                              ),
                            }))
                          }
                          className="w-32 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="p-2 font-sans font-bold">{c.status}</td>
                      <td className="p-2 text-right font-sans">
                        {canApprove && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                payrollStatutoryChallans: (prev.payrollStatutoryChallans || []).map((x) =>
                                  x.id === c.id
                                    ? {
                                        ...x,
                                        status: 'Reconciled',
                                        amountPaid: x.totalPayable,
                                        paymentDate: new Date().toISOString().slice(0, 10),
                                      }
                                    : x
                                ),
                              }))
                            }
                            className="px-2 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                          >
                            Mark Paid &amp; Reconcile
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
