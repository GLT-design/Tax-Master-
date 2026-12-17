import React from 'react';
import type { ItrPrefillSource } from '../../types';
import type {
  MasterTaxWorkbookResult,
  MasterWorkbookInput,
} from '../../utils/masterTaxWorkbookEngine';
import {
  DUAL_ACT_SECTION_MAPPINGS,
  REFERENCE_FORMULA_REGISTER,
  REFERENCE_WORKBOOK_SHEETS,
  ReferenceSheetMeta,
  SPECIAL_INCOME_RATES_TABLE,
  TDS_SECTION_CK_TABLE,
} from '../../utils/taxWorkbookReferenceCatalog';
import { Plus, Trash2, ShieldAlert, CheckCircle2 } from 'lucide-react';

export type ReferenceSheetId = ReferenceSheetMeta['id'];

interface Props {
  activeSheet: ReferenceSheetId;
  wbInput: MasterWorkbookInput;
  workbook: MasterTaxWorkbookResult;
  sourceTags: Record<string, ItrPrefillSource>;
  setWbInput: React.Dispatch<React.SetStateAction<MasterWorkbookInput>>;
}

const fmtInr = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return '—';
  const rounded = Math.round(val);
  const absStr = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `(₹ ${absStr})` : `₹ ${absStr}`;
};

const computeDynamicAgeFromDob = (dob?: string): string => {
  if (!dob) return '—';
  const d = new Date(dob);
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1900) return '— (Guarded)';
  const refDate = new Date('2026-04-01');
  let age = refDate.getFullYear() - d.getFullYear();
  const mDiff = refDate.getMonth() - d.getMonth();
  if (mDiff < 0 || (mDiff === 0 && refDate.getDate() < d.getDate())) age--;
  return age >= 0 && age <= 120 ? `${age} yrs` : '—';
};

const inputCls = (tag?: ItrPrefillSource) => {
  if (tag === 'ais' || tag === 'form_26as' || tag === 'portal_prefill' || tag === 'imported_schedule' || tag === 'books') {
    return 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700 text-emerald-950 dark:text-emerald-200 font-semibold';
  }
  return 'bg-[#fefce8] dark:bg-amber-950/20 border-amber-300 dark:border-amber-700 text-[#0b3b8c] dark:text-sky-300 font-semibold';
};

export const TaxComputationReferenceSheetsView: React.FC<Props> = ({
  activeSheet,
  wbInput,
  workbook,
  sourceTags,
  setWbInput,
}) => {
  const p1 = workbook.page1;
  const p2 = workbook.page2;
  const prof = wbInput.referenceProfile || {};
  const newTotalTax = p2.newRegime.totalTax;
  const oldTotalTax = p2.oldRegime.totalTax;
  const newWins = newTotalTax <= oldTotalTax;
  const taxDiff = Math.abs(oldTotalTax - newTotalTax);

  const updateProfile = (patch: Partial<NonNullable<MasterWorkbookInput['referenceProfile']>>) => {
    setWbInput((prev) => ({
      ...prev,
      referenceProfile: {
        ...(prev.referenceProfile || {}),
        ...patch,
      },
    }));
  };

  /* -------------------- SHEET 1: DASHBOARD -------------------- */
  if (activeSheet === 'ref_dashboard') {
    return (
      <div className="space-y-4 text-xs">
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
            newWins
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
              : 'bg-sky-50 dark:bg-sky-950/30 border-sky-300 dark:border-sky-800'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Regime Winner Verdict (Cell Ref E11 / H11)
            </div>
            <div className="text-sm md:text-base font-extrabold text-[#0b3266] dark:text-white mt-0.5">
              {newWins
                ? `NEW / DEFAULT REGIME RECOMMENDED — Saves ₹ ${taxDiff.toLocaleString('en-IN')}`
                : `OLD / REGULAR REGIME RECOMMENDED — Saves ₹ ${taxDiff.toLocaleString('en-IN')}`}
            </div>
          </div>
          <div className="flex items-center gap-4 font-mono tabular-nums">
            <div className="text-right">
              <div className="text-[10px] text-slate-500">New Regime Tax</div>
              <div className="text-sm font-bold text-[#0b3266] dark:text-sky-300">{fmtInr(newTotalTax)}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-slate-500">Old Regime Tax</div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">{fmtInr(oldTotalTax)}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
          {[
            ['1. Salary', p1.taxableSalary],
            ['2. House Property', p1.taxableHouseProperty],
            ['3. Business / Prof.', p1.taxableBusiness],
            ['4. Capital Gains', p1.taxableCapitalGains],
            ['5. Other Sources', p1.taxableOtherSources],
          ].map(([head, amt]) => (
            <div
              key={String(head)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
            >
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{head}</div>
              <div className="mt-1 text-sm font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                {fmtInr(Number(amt))}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 font-bold uppercase tracking-wide">
            Executive Side-by-Side Tax Summary ({workbook.actResolution.yearLabel})
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px] text-[#0b3266] dark:text-slate-200">
              <tr>
                <th className="py-2 px-3">Metric</th>
                <th className="py-2 px-3">Statute Ref</th>
                <th className="py-2 px-3 text-right">New Regime (₹)</th>
                <th className="py-2 px-3 text-right">Old Regime (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {[
                ['Gross Total Income (GTI after Set-off)', 'Sec 14 / Cl. 13', p1.gtiAfterSetOff, p1.gtiAfterSetOff, false],
                ['Eligible Chapter VI-A / VIII Deductions', 'Ch. VI-A / VIII', -p2.totalDeductionsNew, -p2.totalDeductionsOld, false],
                ['Total Taxable Income (Sec 288A)', 'Sec 288A', p2.newRegime.taxableIncome, p2.oldRegime.taxableIncome, true],
                ['Normal + Special Tax Before Rebate', 'Slabs + Special', p2.newRegime.grossTaxBeforeRebate, p2.oldRegime.grossTaxBeforeRebate, false],
                ['Less: Rebate (Sec 87A / Cl. 156)', '87A / Cl. 156', -(p2.newRegime.rebate87A + p2.newRegime.marginalReliefRebate), -(p2.oldRegime.rebate87A + p2.oldRegime.marginalReliefRebate), false],
                ['Surcharge & 4% Cess', 'Finance Act', p2.newRegime.surcharge + p2.newRegime.cess4Pct, p2.oldRegime.surcharge + p2.oldRegime.cess4Pct, false],
                ['Total Tax Liability', 'Gross Tax', newTotalTax, oldTotalTax, true],
                ['Less: Prepaid Taxes (TDS + TCS + Adv + SAT + FTC)', '26AS / 280 / F67', -p2.activeTaxSummary.totalTaxPaidCredits, -p2.activeTaxSummary.totalTaxPaidCredits, false],
                ['NET TAX PAYABLE / (REFUND)', 'Sec 140A / 237', newTotalTax - p2.activeTaxSummary.totalTaxPaidCredits, oldTotalTax - p2.activeTaxSummary.totalTaxPaidCredits, true],
              ].map(([lbl, ref, nv, ov, isTot], i) => (
                <tr key={i} className={isTot ? 'bg-amber-50/70 dark:bg-amber-950/20 font-bold' : ''}>
                  <td className="py-2 px-3 text-slate-900 dark:text-slate-100">{lbl}</td>
                  <td className="py-2 px-3 text-slate-500">{ref}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-teal-800 dark:text-teal-300">{fmtInr(Number(nv))}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{fmtInr(Number(ov))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* -------------------- SHEET 2: ASSESSEE DETAILS -------------------- */
  if (activeSheet === 'ref_assessee') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 font-bold uppercase tracking-wide">
            Sec A &amp; B — Assessee Profile, DOB Age &amp; Sec 6 Residency
          </div>
          <div className="p-3.5 grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Assessee Name</span>
              <input
                type="text"
                value={wbInput.assesseeName}
                onChange={(e) => setWbInput({ ...wbInput, assesseeName: e.target.value })}
                className={`border rounded px-2 py-1.5 ${inputCls(sourceTags['assesseeName'])}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">PAN</span>
              <input
                type="text"
                maxLength={10}
                value={wbInput.pan}
                onChange={(e) => setWbInput({ ...wbInput, pan: e.target.value.toUpperCase() })}
                className={`border rounded px-2 py-1.5 font-mono uppercase ${inputCls(sourceTags['pan'])}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Father&apos;s Name</span>
              <input
                type="text"
                value={prof.fatherName || ''}
                onChange={(e) => updateProfile({ fatherName: e.target.value })}
                className={`border rounded px-2 py-1.5 ${inputCls(sourceTags['referenceProfile.fatherName'])}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">
                Date of Birth · Computed Age: <strong className="text-teal-700">{computeDynamicAgeFromDob(prof.dateOfBirth)}</strong>
              </span>
              <input
                type="date"
                value={prof.dateOfBirth || ''}
                onChange={(e) => updateProfile({ dateOfBirth: e.target.value })}
                className={`border rounded px-2 py-1.5 font-mono ${inputCls(sourceTags['referenceProfile.dateOfBirth'])}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Days in India (Current Year)</span>
              <input
                type="number"
                value={prof.daysInIndiaCy || 0}
                onChange={(e) => updateProfile({ daysInIndiaCy: Number(e.target.value) || 0 })}
                className={`border rounded px-2 py-1.5 font-mono text-right ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Days in India (Prior 4 Years)</span>
              <input
                type="number"
                value={prof.daysInIndiaPrior4Yrs || 0}
                onChange={(e) => updateProfile({ daysInIndiaPrior4Yrs: Number(e.target.value) || 0 })}
                className={`border rounded px-2 py-1.5 font-mono text-right ${inputCls()}`}
              />
            </label>
            <label className="flex items-center gap-2 col-span-2 pt-1 font-semibold">
              <input
                type="checkbox"
                checked={Boolean(prof.sec6_1A_deemedResident)}
                onChange={(e) => updateProfile({ sec6_1A_deemedResident: e.target.checked })}
              />
              <span>Sec 6(1A) Deemed Resident Check (Indian Citizen with Indian Income &gt; ₹15L &amp; not liable abroad)</span>
            </label>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 font-bold uppercase tracking-wide">
            Sec C &amp; D — Address, Contact &amp; Primary Refund Bank (B.NR1–10)
          </div>
          <div className="p-3.5 grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 col-span-2">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Full Address</span>
              <input
                type="text"
                value={prof.addressLine || ''}
                onChange={(e) => updateProfile({ addressLine: e.target.value })}
                className={`border rounded px-2 py-1.5 ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">City / State / PIN</span>
              <input
                type="text"
                value={prof.cityStatePin || ''}
                onChange={(e) => updateProfile({ cityStatePin: e.target.value })}
                className={`border rounded px-2 py-1.5 ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Aadhaar / Enrolment No</span>
              <input
                type="text"
                value={prof.aadhaarNo || ''}
                onChange={(e) => updateProfile({ aadhaarNo: e.target.value })}
                className={`border rounded px-2 py-1.5 font-mono ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Mobile</span>
              <input
                type="text"
                value={prof.mobile || ''}
                onChange={(e) => updateProfile({ mobile: e.target.value })}
                className={`border rounded px-2 py-1.5 font-mono ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Email</span>
              <input
                type="email"
                value={prof.email || ''}
                onChange={(e) => updateProfile({ email: e.target.value })}
                className={`border rounded px-2 py-1.5 ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Primary Bank Name</span>
              <input
                type="text"
                value={prof.bankName || ''}
                onChange={(e) => updateProfile({ bankName: e.target.value })}
                className={`border rounded px-2 py-1.5 ${inputCls()}`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Account No &amp; IFSC</span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Account No"
                  value={prof.bankAccountNo || ''}
                  onChange={(e) => updateProfile({ bankAccountNo: e.target.value })}
                  className={`w-1/2 border rounded px-2 py-1.5 font-mono ${inputCls()}`}
                />
                <input
                  type="text"
                  placeholder="IFSC"
                  value={prof.ifscCode || ''}
                  onChange={(e) => updateProfile({ ifscCode: e.target.value.toUpperCase() })}
                  className={`w-1/2 border rounded px-2 py-1.5 font-mono uppercase ${inputCls()}`}
                />
              </div>
            </label>
          </div>
        </div>
      </div>
    );
  }

  /* -------------------- SHEET 3: TAX COMPUTATION (SIDE-BY-SIDE + SO.1-7 + NR.A-G + DTAA) -------------------- */
  if (activeSheet === 'ref_computation') {
    const dtaaRows = wbInput.dtaaClaims || [];
    return (
      <div className="space-y-4 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 font-bold uppercase tracking-wide flex justify-between">
            <span>Tax Computation — Side-by-Side Regime &amp; Loss Set-Off (SO.1–SO.7)</span>
            <span className="font-mono">Formula H135 / G210 / E208 Active</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px] text-[#0b3266] dark:text-slate-200">
                <tr>
                  <th className="py-2 px-3">Ref</th>
                  <th className="py-2 px-3">Particular</th>
                  <th className="py-2 px-3 text-right">New Regime (₹)</th>
                  <th className="py-2 px-3 text-right">Old Regime (₹)</th>
                  <th className="py-2 px-3">Rule / Audit Formula</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {[
                  ['SO.1', 'Net Taxable Salary', p1.taxableSalary, p1.taxableSalary, 'Std Ded ₹75k New / ₹50k Old + PT/HRA Old'],
                  ['SO.2', 'Net Taxable House Property', p1.taxableHouseProperty, p1.taxableHouseProperty, 'HP inter-head loss capped at ₹2,00,000'],
                  ['SO.3', 'Net Business / Profession', p1.taxableBusiness, p1.taxableBusiness, 'PGBP net of 43B(h)/40(a)/Sec 32'],
                  ['SO.4', 'Net Capital Gains (111A / 112A / 112)', p1.taxableCapitalGains, p1.taxableCapitalGains, 'Special CG rates separated from Normal GTI'],
                  ['SO.5', 'Other Sources (Normal + 115BBH/BBJ)', p1.taxableOtherSources, p1.taxableOtherSources, '30% VDA/Gaming segregated'],
                  ['SO.6', 'Less: Loss Set-Off & Brought Forward Losses', -(p1.intraHeadSetOff + p1.interHeadSetOff + wbInput.lossSetOff.broughtForwardLossSetOff), -(p1.intraHeadSetOff + p1.interHeadSetOff + wbInput.lossSetOff.broughtForwardLossSetOff), 'Sec 70–74 / Cl. 108–115'],
                  ['SO.7', 'Gross Total Income (GTI)', p1.gtiAfterSetOff, p1.gtiAfterSetOff, 'Aggregate post set-off'],
                  ['H135', 'Less: Chapter Deductions (Capped at Normal GTI)', -p2.totalDeductionsNew, -p2.totalDeductionsOld, 'MIN(Normal GTI, Total Eligible Ch. VI-A/VIII)'],
                  ['TI', 'Total Taxable Income (Sec 288A)', p2.newRegime.taxableIncome, p2.oldRegime.taxableIncome, 'Rounded to nearest multiple of ₹10'],
                  ['G210', 'Surcharge (NR CG & Dividend capped at 15%)', p2.newRegime.surcharge, p2.oldRegime.surcharge, 'Includes marginal relief & 15% CG cap'],
                  ['TAX', 'Total Tax Liability (incl. 4% Cess)', newTotalTax, oldTotalTax, 'Net of Sec 87A / Cl. 156 (E208)'],
                ].map(([ref, lbl, nv, ov, note], i) => (
                  <tr key={i} className={ref === 'TI' || ref === 'TAX' ? 'bg-amber-50/70 dark:bg-amber-950/20 font-bold' : ''}>
                    <td className="py-1.5 px-3 font-mono text-[#0b3266] dark:text-sky-300">{ref}</td>
                    <td className="py-1.5 px-3">{lbl}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-teal-800 dark:text-teal-300">{fmtInr(Number(nv))}</td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums">{fmtInr(Number(ov))}</td>
                    <td className="py-1.5 px-3 text-slate-500">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* NR.A-G + 5-Row DTAA Claim Matrix */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 font-bold uppercase tracking-wide flex items-center justify-between">
            <span>NR.A–G &amp; DTAA Treaty Rate Override Schedule (Up to 5 Treaty Claims)</span>
            <button
              type="button"
              onClick={() =>
                setWbInput((prev) => ({
                  ...prev,
                  dtaaClaims: [
                    ...(prev.dtaaClaims || []).slice(0, 4),
                    {
                      id: `dtaa-${Date.now()}`,
                      country: 'USA / Singapore / UAE',
                      incomeNature: 'Dividend',
                      grossIncome: 0,
                      normalActRatePct: 20,
                      dtaaArticleRatePct: 15,
                      trcVerified: true,
                      form10FFiled: true,
                    },
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#d4af37] text-slate-950 font-bold text-[11px] cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add DTAA Row
            </button>
          </div>
          {dtaaRows.length === 0 ? (
            <div className="p-4 text-slate-500 text-center">
              No DTAA treaty claims logged. Click &quot;Add DTAA Row&quot; if claiming Sec 90/90A treaty rate with valid TRC &amp; Form 10F.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 text-[11px]">
                  <tr>
                    <th className="py-1.5 px-2.5">Treaty Country</th>
                    <th className="py-1.5 px-2.5">Nature</th>
                    <th className="py-1.5 px-2.5 text-right">Gross Income (₹)</th>
                    <th className="py-1.5 px-2.5 text-right">Act %</th>
                    <th className="py-1.5 px-2.5 text-right">DTAA %</th>
                    <th className="py-1.5 px-2.5 text-right">Effective Tax (₹)</th>
                    <th className="py-1.5 px-2.5">TRC / 10F</th>
                    <th className="py-1.5 px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dtaaRows.map((d, idx) => {
                    const effPct = d.trcVerified && d.form10FFiled ? Math.min(d.normalActRatePct, d.dtaaArticleRatePct) : d.normalActRatePct;
                    const tax = Math.round((d.grossIncome * effPct) / 100);
                    return (
                      <tr key={d.id}>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={d.country}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                dtaaClaims: prev.dtaaClaims!.map((x, i) => (i === idx ? { ...x, country: e.target.value } : x)),
                              }))
                            }
                            className={`w-36 border rounded px-1.5 py-0.5 ${inputCls()}`}
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            value={d.incomeNature}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                dtaaClaims: prev.dtaaClaims!.map((x, i) =>
                                  i === idx ? { ...x, incomeNature: e.target.value as any } : x
                                ),
                              }))
                            }
                            className="border rounded px-1.5 py-0.5 bg-white dark:bg-slate-950"
                          >
                            {['Dividend', 'Interest', 'Royalty', 'FTS', 'Capital Gains', 'Salary', 'Other'].map((n) => (
                              <option key={n} value={n}>{n}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={d.grossIncome}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                dtaaClaims: prev.dtaaClaims!.map((x, i) =>
                                  i === idx ? { ...x, grossIncome: Number(e.target.value) || 0 } : x
                                ),
                              }))
                            }
                            className={`w-28 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={d.normalActRatePct}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                dtaaClaims: prev.dtaaClaims!.map((x, i) =>
                                  i === idx ? { ...x, normalActRatePct: Number(e.target.value) || 0 } : x
                                ),
                              }))
                            }
                            className={`w-16 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={d.dtaaArticleRatePct}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                dtaaClaims: prev.dtaaClaims!.map((x, i) =>
                                  i === idx ? { ...x, dtaaArticleRatePct: Number(e.target.value) || 0 } : x
                                ),
                              }))
                            }
                            className={`w-16 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                          />
                        </td>
                        <td className="p-1.5 text-right font-mono font-bold text-teal-800 dark:text-teal-300">
                          {fmtInr(tax)} ({effPct}%)
                        </td>
                        <td className="p-1.5">
                          <label className="inline-flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={d.trcVerified && d.form10FFiled}
                              onChange={(e) =>
                                setWbInput((prev) => ({
                                  ...prev,
                                  dtaaClaims: prev.dtaaClaims!.map((x, i) =>
                                    i === idx ? { ...x, trcVerified: e.target.checked, form10FFiled: e.target.checked } : x
                                  ),
                                }))
                              }
                            />
                            <span>Verified</span>
                          </label>
                        </td>
                        <td className="p-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setWbInput((prev) => ({
                                ...prev,
                                dtaaClaims: prev.dtaaClaims!.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* -------------------- SHEET 4: ADVANCE TAX -------------------- */
  if (activeSheet === 'ref_adv_tax') {
    const advQ = wbInput.advanceTaxQuarters || {
      q1Paid: 0,
      q2Paid: 0,
      q3Paid: 0,
      q4Paid: wbInput.creditsAndInterest.advanceTaxPaid,
      seniorResidentNoBusiness: false,
    };
    const netAdvLiab = Math.max(0, p2.activeTaxSummary.grossTaxLiability - p2.activeTaxSummary.tdsTcsCredits);
    const exempt = netAdvLiab < 10000 || Boolean(advQ.seniorResidentNoBusiness);
    const quarters: Array<{ key: 'q1Paid' | 'q2Paid' | 'q3Paid' | 'q4Paid'; label: string; due: string; pct: number }> = [
      { key: 'q1Paid', label: 'Q1 Installment', due: '15-Jun', pct: 0.15 },
      { key: 'q2Paid', label: 'Q2 Installment', due: '15-Sep', pct: 0.45 },
      { key: 'q3Paid', label: 'Q3 Installment', due: '15-Dec', pct: 0.75 },
      { key: 'q4Paid', label: 'Q4 Installment', due: '15-Mar', pct: 1.0 },
    ];
    let cumPaid = 0;

    const updateQtr = (key: 'q1Paid' | 'q2Paid' | 'q3Paid' | 'q4Paid', val: number) => {
      const nextQ = { ...advQ, [key]: val };
      const sum = nextQ.q1Paid + nextQ.q2Paid + nextQ.q3Paid + nextQ.q4Paid;
      setWbInput((prev) => ({
        ...prev,
        advanceTaxQuarters: nextQ,
        creditsAndInterest: { ...prev.creditsAndInterest, advanceTaxPaid: sum },
      }));
    };

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
        <div className="bg-[#0b3266] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold uppercase tracking-wide">
            Advance Tax Installment Schedule (Sec 207–211 · Threshold ₹10,000)
          </span>
          <label className="inline-flex items-center gap-1.5 font-semibold text-sky-100 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(advQ.seniorResidentNoBusiness)}
              onChange={(e) =>
                setWbInput((prev) => ({
                  ...prev,
                  advanceTaxQuarters: { ...advQ, seniorResidentNoBusiness: e.target.checked },
                }))
              }
            />
            <span>Senior Citizen (&gt;=60, No PGBP) Exempt u/s 207</span>
          </label>
        </div>
        <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-3">
          <span>
            Net Assessed Liability (Gross Tax − TDS/TCS): <strong className="font-mono">{fmtInr(netAdvLiab)}</strong>
          </span>
          <span className={`font-bold ${exempt ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
            {exempt ? 'EXEMPT FROM ADVANCE TAX (Net Tax < ₹10,000 or Sec 207 Senior Resident)' : 'ADVANCE TAX APPLICABLE (Quarterly Q1–Q4)'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px] text-[#0b3266] dark:text-slate-200">
              <tr>
                <th className="py-2 px-3">Quarter</th>
                <th className="py-2 px-3">Due Date</th>
                <th className="py-2 px-3 text-right">Cum %</th>
                <th className="py-2 px-3 text-right">Required Cum. (₹)</th>
                <th className="py-2 px-3 text-right">Paid in Quarter (₹)</th>
                <th className="py-2 px-3 text-right">Cum. Paid (₹)</th>
                <th className="py-2 px-3 text-right">Shortfall (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {quarters.map((q) => {
                const req = exempt ? 0 : Math.round(netAdvLiab * q.pct);
                const paid = advQ[q.key] || 0;
                cumPaid += paid;
                const shortfall = Math.max(0, req - cumPaid);
                return (
                  <tr key={q.key}>
                    <td className="py-2 px-3 font-semibold">{q.label}</td>
                    <td className="py-2 px-3 font-mono">{q.due}</td>
                    <td className="py-2 px-3 text-right font-mono">{(q.pct * 100).toFixed(0)}%</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInr(req)}</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        value={paid}
                        onChange={(e) => updateQtr(q.key, Number(e.target.value) || 0)}
                        className={`w-28 border rounded px-2 py-1 text-right font-mono tabular-nums ${inputCls(sourceTags['creditsAndInterest.advanceTaxPaid'])}`}
                      />
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{fmtInr(cumPaid)}</td>
                    <td className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${shortfall > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {fmtInr(shortfall)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* -------------------- SHEET 5: TDS CREDIT - 26AS -------------------- */
  if (activeSheet === 'ref_tds_26as') {
    const rows = wbInput.tds26asEntries || [];
    return (
      <div className="space-y-4 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 flex items-center justify-between">
            <span className="font-bold uppercase tracking-wide">
              T.1–T.9 Form 26AS / Form 168 AIS vs Books TDS Reconciliation
            </span>
            <button
              type="button"
              onClick={() =>
                setWbInput((prev) => ({
                  ...prev,
                  tds26asEntries: [
                    ...(prev.tds26asEntries || []),
                    {
                      id: `t26-${Date.now()}`,
                      deductorName: 'Deductor Name',
                      tan: '',
                      section2025: 'Cl. 393[Interest] (194A)',
                      amountPaidCredited: 0,
                      tdsPer26AS: 0,
                      tdsPerBooks: 0,
                    },
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#d4af37] text-slate-950 font-bold text-[11px] cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Deductor Line
            </button>
          </div>
          {rows.length === 0 ? (
            <div className="p-4 text-center text-slate-500">
              No deductor rows yet. Upload Form 26AS / AIS in Document Intelligence and click Sync, or add manually.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px]">
                  <tr>
                    <th className="py-1.5 px-2.5">Ref</th>
                    <th className="py-1.5 px-2.5">Deductor Name</th>
                    <th className="py-1.5 px-2.5">TAN</th>
                    <th className="py-1.5 px-2.5">Sec (393 / 192–195)</th>
                    <th className="py-1.5 px-2.5 text-right">Gross Credited (₹)</th>
                    <th className="py-1.5 px-2.5 text-right">26AS TDS (₹)</th>
                    <th className="py-1.5 px-2.5 text-right">Books TDS (₹)</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    <th className="py-1.5 px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((r, idx) => {
                    const diff = r.tdsPer26AS - r.tdsPerBooks;
                    return (
                      <tr key={r.id}>
                        <td className="p-1.5 font-mono">T.{idx + 1}</td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={r.deductorName}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                tds26asEntries: prev.tds26asEntries!.map((x, i) =>
                                  i === idx ? { ...x, deductorName: e.target.value } : x
                                ),
                              }))
                            }
                            className={`w-44 border rounded px-1.5 py-0.5 ${inputCls('form_26as')}`}
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            maxLength={10}
                            value={r.tan}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                tds26asEntries: prev.tds26asEntries!.map((x, i) =>
                                  i === idx ? { ...x, tan: e.target.value.toUpperCase() } : x
                                ),
                              }))
                            }
                            className={`w-24 border rounded px-1.5 py-0.5 font-mono uppercase ${inputCls('form_26as')}`}
                          />
                        </td>
                        <td className="p-1.5 text-slate-600 dark:text-slate-300">{r.section2025}</td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={r.amountPaidCredited}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                tds26asEntries: prev.tds26asEntries!.map((x, i) =>
                                  i === idx ? { ...x, amountPaidCredited: Number(e.target.value) || 0 } : x
                                ),
                              }))
                            }
                            className={`w-24 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls('form_26as')}`}
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={r.tdsPer26AS}
                            onChange={(e) =>
                              setWbInput((prev) => {
                                const nextRows = prev.tds26asEntries!.map((x, i) =>
                                  i === idx ? { ...x, tdsPer26AS: Number(e.target.value) || 0 } : x
                                );
                                return {
                                  ...prev,
                                  tds26asEntries: nextRows,
                                  creditsAndInterest: {
                                    ...prev.creditsAndInterest,
                                    tdsDeducted: nextRows.reduce((s, item) => s + item.tdsPer26AS, 0),
                                  },
                                };
                              })
                            }
                            className={`w-24 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls('form_26as')}`}
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            value={r.tdsPerBooks}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                tds26asEntries: prev.tds26asEntries!.map((x, i) =>
                                  i === idx ? { ...x, tdsPerBooks: Number(e.target.value) || 0 } : x
                                ),
                              }))
                            }
                            className={`w-24 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                          />
                        </td>
                        <td className="p-1.5 font-bold">
                          {Math.abs(diff) < 1 ? (
                            <span className="text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Matched
                            </span>
                          ) : (
                            <span className="text-amber-700">Mismatch: {fmtInr(diff)}</span>
                          )}
                        </td>
                        <td className="p-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setWbInput((prev) => ({
                                ...prev,
                                tds26asEntries: prev.tds26asEntries!.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* CK.1-CK.8 Reference Mapping */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-slate-800 text-white px-4 py-2 font-bold uppercase tracking-wide">
            CK.1–CK.8 TDS Withholding Code Concordance (1961 Sec 192–195 ↔ 2025 Clause 393)
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-[11px]">
              <tr>
                <th className="py-1.5 px-3">CK Ref</th>
                <th className="py-1.5 px-3">Payment Nature</th>
                <th className="py-1.5 px-3">IT Act 1961</th>
                <th className="py-1.5 px-3">IT Act 2025</th>
                <th className="py-1.5 px-3">Statutory Rate / Threshold</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {TDS_SECTION_CK_TABLE.map((c) => (
                <tr key={c.ckCode}>
                  <td className="py-1.5 px-3 font-mono font-bold text-[#0b3266] dark:text-sky-300">{c.ckCode}</td>
                  <td className="py-1.5 px-3">{c.nature}</td>
                  <td className="py-1.5 px-3 font-mono">{c.sec1961}</td>
                  <td className="py-1.5 px-3 font-mono text-teal-700 dark:text-teal-300">{c.sec2025}</td>
                  <td className="py-1.5 px-3 text-slate-600 dark:text-slate-400">{c.standardRate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* -------------------- SHEET 6: FOREIGN TAX CREDIT (FORM 67) -------------------- */
  if (activeSheet === 'ref_ftc') {
    const entries = wbInput.ftcEntries || [];
    const totalFtc = entries.reduce(
      (s, e) => s + Math.min(e.foreignTaxInr || Math.round(e.foreignTaxForeignCurrency * (e.rbiTtBuyRate || 1)), e.indianTaxOnSuchIncome),
      0
    );
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
        <div className="bg-[#0b3266] text-white px-4 py-2 flex items-center justify-between">
          <span className="font-bold uppercase tracking-wide">
            Form 67 Foreign Tax Credit (Rule 128 · MIN(Foreign Tax INR, Indian Tax Attributable))
          </span>
          <button
            type="button"
            onClick={() =>
              setWbInput((prev) => ({
                ...prev,
                ftcEntries: [
                  ...(prev.ftcEntries || []),
                  {
                    id: `ftc-${Date.now()}`,
                    countryName: 'USA',
                    incomeHead: 'Dividend / Salary',
                    foreignIncomeInr: 0,
                    foreignTaxForeignCurrency: 0,
                    rbiTtBuyRate: 85,
                    foreignTaxInr: 0,
                    indianTaxOnSuchIncome: 0,
                  },
                ],
              }))
            }
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#d4af37] text-slate-950 font-bold text-[11px] cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add Country Claim
          </button>
        </div>
        {entries.length === 0 ? (
          <div className="p-4 text-center text-slate-500">
            No Form 67 country claims recorded. Click &quot;Add Country Claim&quot; to compute Sec 90/91 / Cl. 159 relief.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px]">
                <tr>
                  <th className="py-1.5 px-2.5">Country</th>
                  <th className="py-1.5 px-2.5">Income Head</th>
                  <th className="py-1.5 px-2.5 text-right">Foreign Inc (₹)</th>
                  <th className="py-1.5 px-2.5 text-right">Tax (FC)</th>
                  <th className="py-1.5 px-2.5 text-right">RBI TT Rate</th>
                  <th className="py-1.5 px-2.5 text-right">Foreign Tax (₹)</th>
                  <th className="py-1.5 px-2.5 text-right">Indian Tax (₹)</th>
                  <th className="py-1.5 px-2.5 text-right">Admissible FTC (₹)</th>
                  <th className="py-1.5 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {entries.map((f, idx) => {
                  const fInr = f.foreignTaxForeignCurrency > 0 ? Math.round(f.foreignTaxForeignCurrency * (f.rbiTtBuyRate || 1)) : f.foreignTaxInr;
                  const adm = Math.min(fInr, f.indianTaxOnSuchIncome);
                  return (
                    <tr key={f.id}>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={f.countryName}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              ftcEntries: prev.ftcEntries!.map((x, i) => (i === idx ? { ...x, countryName: e.target.value } : x)),
                            }))
                          }
                          className={`w-28 border rounded px-1.5 py-0.5 ${inputCls()}`}
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={f.incomeHead}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              ftcEntries: prev.ftcEntries!.map((x, i) => (i === idx ? { ...x, incomeHead: e.target.value } : x)),
                            }))
                          }
                          className={`w-32 border rounded px-1.5 py-0.5 ${inputCls()}`}
                        />
                      </td>
                      {(['foreignIncomeInr', 'foreignTaxForeignCurrency', 'rbiTtBuyRate'] as const).map((fld) => (
                        <td key={fld} className="p-1.5 text-right">
                          <input
                            type="number"
                            value={f[fld]}
                            onChange={(e) =>
                              setWbInput((prev) => {
                                const nextList = prev.ftcEntries!.map((x, i) => {
                                  if (i !== idx) return x;
                                  const upd = { ...x, [fld]: Number(e.target.value) || 0 };
                                  if (upd.foreignTaxForeignCurrency > 0) {
                                    upd.foreignTaxInr = Math.round(upd.foreignTaxForeignCurrency * (upd.rbiTtBuyRate || 1));
                                  }
                                  return upd;
                                });
                                const nextFtc = nextList.reduce(
                                  (s, it) => s + Math.min(it.foreignTaxInr, it.indianTaxOnSuchIncome),
                                  0
                                );
                                return {
                                  ...prev,
                                  ftcEntries: nextList,
                                  creditsAndInterest: { ...prev.creditsAndInterest, foreignTaxCreditForm67: nextFtc },
                                };
                              })
                            }
                            className={`w-24 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                          />
                        </td>
                      ))}
                      <td className="p-1.5 text-right font-mono tabular-nums">{fmtInr(fInr)}</td>
                      <td className="p-1.5 text-right">
                        <input
                          type="number"
                          value={f.indianTaxOnSuchIncome}
                          onChange={(e) =>
                            setWbInput((prev) => {
                              const nextList = prev.ftcEntries!.map((x, i) =>
                                i === idx ? { ...x, indianTaxOnSuchIncome: Number(e.target.value) || 0 } : x
                              );
                              const nextFtc = nextList.reduce(
                                (s, it) => s + Math.min(it.foreignTaxInr, it.indianTaxOnSuchIncome),
                                0
                              );
                              return {
                                ...prev,
                                ftcEntries: nextList,
                                creditsAndInterest: { ...prev.creditsAndInterest, foreignTaxCreditForm67: nextFtc },
                              };
                            })
                          }
                          className={`w-24 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                        />
                      </td>
                      <td className="p-1.5 text-right font-mono font-bold text-teal-800 dark:text-teal-300">{fmtInr(adm)}</td>
                      <td className="p-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setWbInput((prev) => ({
                              ...prev,
                              ftcEntries: prev.ftcEntries!.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-amber-50/70 dark:bg-amber-950/20 font-bold">
                  <td colSpan={7} className="py-2 px-3 text-right">Total Form 67 FTC Relief Linked to Computation (E104):</td>
                  <td className="py-2 px-2.5 text-right font-mono text-[#0b3266] dark:text-sky-300">{fmtInr(totalFtc)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  /* -------------------- SHEET 7: FOREIGN ASSETS & INCOME -------------------- */
  if (activeSheet === 'ref_foreign_assets') {
    const faRows = wbInput.foreignAssetEntries || [];
    const rorGuardActive = wbInput.residentialStatus === 'ROR';
    return (
      <div className="space-y-4 text-xs">
        <div className="p-3 rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-800 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-amber-900 dark:text-amber-200">
              Black Money (Undisclosed Foreign Income and Assets) Act Guard — Sec 42 / 43 ₹10,00,000 Penalty
            </div>
            <div className="text-amber-800 dark:text-amber-300 mt-0.5">
              {rorGuardActive
                ? 'Assessee is ROR: Schedule FA (FA-1 to FA-9, Tables A1–G) & Schedule FSI are MANDATORY if any overseas account, ESOP, RSU, property, or signing authority is held.'
                : `Assessee is ${wbInput.residentialStatus}: Schedule FA mandatory disclosure applies only to ROR individuals.`}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="bg-[#0b3266] text-white px-4 py-2 flex items-center justify-between">
            <span className="font-bold uppercase tracking-wide">
              Schedule FA (FA-1..FA-9) &amp; FSI Foreign Assets Register
            </span>
            <button
              type="button"
              onClick={() =>
                setWbInput((prev) => ({
                  ...prev,
                  foreignAssetEntries: [
                    ...(prev.foreignAssetEntries || []),
                    {
                      id: `fa-${Date.now()}`,
                      tableCode: 'A1',
                      countryName: 'USA',
                      institutionOrProperty: 'Overseas Depository / Broker Account',
                      accountOrRefNo: '',
                      peakBalanceInr: 0,
                      closingBalanceInr: 0,
                      incomeGeneratedInr: 0,
                      offeredInItr: true,
                    },
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#d4af37] text-slate-950 font-bold text-[11px] cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Foreign Asset
            </button>
          </div>
          {faRows.length === 0 ? (
            <div className="p-4 text-center text-slate-500">No foreign assets recorded.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px]">
                  <tr>
                    <th className="py-1.5 px-2.5">Table</th>
                    <th className="py-1.5 px-2.5">Country</th>
                    <th className="py-1.5 px-2.5">Institution / Asset</th>
                    <th className="py-1.5 px-2.5 text-right">Peak Bal (₹)</th>
                    <th className="py-1.5 px-2.5 text-right">Closing Bal (₹)</th>
                    <th className="py-1.5 px-2.5 text-right">Income (₹)</th>
                    <th className="py-1.5 px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {faRows.map((fa, idx) => (
                    <tr key={fa.id}>
                      <td className="p-1.5">
                        <select
                          value={fa.tableCode}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              foreignAssetEntries: prev.foreignAssetEntries!.map((x, i) =>
                                i === idx ? { ...x, tableCode: e.target.value as any } : x
                              ),
                            }))
                          }
                          className="border rounded px-1.5 py-0.5 bg-white dark:bg-slate-950 font-mono"
                        >
                          {['A1', 'A2', 'A3', 'A4', 'B', 'C', 'D', 'E', 'F', 'G'].map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={fa.countryName}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              foreignAssetEntries: prev.foreignAssetEntries!.map((x, i) =>
                                i === idx ? { ...x, countryName: e.target.value } : x
                              ),
                            }))
                          }
                          className={`w-28 border rounded px-1.5 py-0.5 ${inputCls()}`}
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={fa.institutionOrProperty}
                          onChange={(e) =>
                            setWbInput((prev) => ({
                              ...prev,
                              foreignAssetEntries: prev.foreignAssetEntries!.map((x, i) =>
                                i === idx ? { ...x, institutionOrProperty: e.target.value } : x
                              ),
                            }))
                          }
                          className={`w-48 border rounded px-1.5 py-0.5 ${inputCls()}`}
                        />
                      </td>
                      {(['peakBalanceInr', 'closingBalanceInr', 'incomeGeneratedInr'] as const).map((fld) => (
                        <td key={fld} className="p-1.5 text-right">
                          <input
                            type="number"
                            value={fa[fld]}
                            onChange={(e) =>
                              setWbInput((prev) => ({
                                ...prev,
                                foreignAssetEntries: prev.foreignAssetEntries!.map((x, i) =>
                                  i === idx ? { ...x, [fld]: Number(e.target.value) || 0 } : x
                                ),
                              }))
                            }
                            className={`w-28 border rounded px-1.5 py-0.5 text-right font-mono ${inputCls()}`}
                          />
                        </td>
                      ))}
                      <td className="p-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setWbInput((prev) => ({
                              ...prev,
                              foreignAssetEntries: prev.foreignAssetEntries!.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* -------------------- SHEET 8: SPECIAL INCOME TAX RATES -------------------- */
  if (activeSheet === 'ref_special_rates') {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden text-xs">
        <div className="bg-[#0b3266] text-white px-4 py-2.5 font-bold uppercase tracking-wide">
          Special Income Tax Rates Schedule (1961 Sections ↔ 2025 Clauses)
        </div>
        <table className="w-full text-left border-collapse">
          <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px]">
            <tr>
              <th className="py-2 px-3">#</th>
              <th className="py-2 px-3">Special Rate Income Category</th>
              <th className="py-2 px-3">IT Act 1961</th>
              <th className="py-2 px-3">IT Act 2025</th>
              <th className="py-2 px-3">Applicable Rate</th>
              <th className="py-2 px-3">Conditions &amp; Statutory Guards</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {SPECIAL_INCOME_RATES_TABLE.map((row) => (
              <tr key={row.sl}>
                <td className="py-2 px-3 font-mono">{row.sl}</td>
                <td className="py-2 px-3 font-semibold">{row.incomeCategory}</td>
                <td className="py-2 px-3 font-mono">{row.sec1961}</td>
                <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-300">{row.sec2025}</td>
                <td className="py-2 px-3 font-mono font-bold text-[#0b3266] dark:text-sky-300">{row.ratePct}</td>
                <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{row.keyConditions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  /* -------------------- SHEET 9: QUICK REFERENCE, METHODS & FORMULA REGISTER -------------------- */
  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="bg-[#0b3266] text-white px-4 py-2 font-bold uppercase tracking-wide">
          Quick Reference — Dual-Act 1961 ↔ 2025 Statutory Mapping
        </div>
        <table className="w-full text-left border-collapse">
          <thead className="bg-[#e7f1fb] dark:bg-slate-800 text-[11px]">
            <tr>
              <th className="py-2 px-3">Compliance Topic</th>
              <th className="py-2 px-3">IT Act, 1961</th>
              <th className="py-2 px-3">IT Act, 2025</th>
              <th className="py-2 px-3">Statutory Limit &amp; Rule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {DUAL_ACT_SECTION_MAPPINGS.map((m, idx) => (
              <tr key={idx}>
                <td className="py-2 px-3 font-semibold">{m.topic}</td>
                <td className="py-2 px-3 font-mono">{m.act1961}</td>
                <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-300">{m.act2025}</td>
                <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{m.statutoryLimitOrRule}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="bg-slate-900 text-white px-4 py-2 font-bold uppercase tracking-wide">
          Audited Formula Register (9-Sheet Reference Workbook Corrections)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-[11px]">
              <tr>
                <th className="py-2 px-3">ID</th>
                <th className="py-2 px-3">Sheet · Cell</th>
                <th className="py-2 px-3">Particular</th>
                <th className="py-2 px-3">Excel Formula</th>
                <th className="py-2 px-3">Audit Status</th>
                <th className="py-2 px-3">Verification / Correction Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {REFERENCE_FORMULA_REGISTER.map((fr) => (
                <tr key={fr.id}>
                  <td className="py-2 px-3 font-mono font-bold">{fr.id}</td>
                  <td className="py-2 px-3 font-mono whitespace-nowrap">{fr.sheet} · {fr.cellRef}</td>
                  <td className="py-2 px-3 font-semibold">{fr.particular}</td>
                  <td className="py-2 px-3 font-mono text-[11px] text-teal-800 dark:text-teal-300">{fr.excelFormula}</td>
                  <td className="py-2 px-3 font-bold text-emerald-700 dark:text-emerald-400">{fr.auditStatus}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{fr.auditNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {REFERENCE_WORKBOOK_SHEETS.map((s) => (
          <div key={s.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
            <div className="font-bold text-[#0b3266] dark:text-sky-300">{s.sheetNo}. {s.tabName}</div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{s.purpose}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
