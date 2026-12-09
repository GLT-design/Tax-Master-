import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FirmAssetBlockInput,
  FirmMsmeVendorInput,
  computePartnershipFirmAuditCalculators,
} from '../../utils/statutoryCalculators';
import { getAuraCardProps } from '../../utils/aura3d';
import { CheckCircle2, Download, Plus, Printer, ShieldCheck, Trash2 } from 'lucide-react';

interface PartnershipFirmTaxAuditSuiteProps {
  clientCode: string;
  clientName: string;
  pan?: string;
  fy: string;
  governingAct: string;
}

type ChecklistStatus = 'Verified' | 'Exception' | 'Pending' | 'N/A';

interface AuditAreaChecklistItem {
  id: string;
  areaNo: number;
  areaTitle: string;
  item: string;
  status: ChecklistStatus;
  remarks: string;
}

const DEFAULT_CHECKLIST_ITEMS: AuditAreaChecklistItem[] = [
  { id: 'c1', areaNo: 1, areaTitle: 'Engagement & Partnership Deed', item: 'Verify registered Partnership Deed, Addendum & Working Partner clause for 40(b)', status: 'Verified', remarks: 'Deed clauses 7 & 8 inspected' },
  { id: 'c2', areaNo: 2, areaTitle: 'Partner Capital & Current Accounts', item: 'Reconcile opening capital, drawings, capital introduced & interest <= 12% p.a.', status: 'Pending', remarks: '' },
  { id: 'c3', areaNo: 3, areaTitle: 'Revenue, GST & AIS Cross-Match', item: 'Reconcile Sales turnover per P&L with GSTR-1 / GSTR-3B / AIS / 26AS', status: 'Verified', remarks: 'No variance > ₹1,000' },
  { id: 'c4', areaNo: 4, areaTitle: 'TDS Compliance & Sec 40(a)(ia)', item: 'Verify 30% disallowance on resident payments & new Sec 194T (10% > ₹20k) on partner payouts', status: 'Pending', remarks: '' },
  { id: 'c5', areaNo: 5, areaTitle: 'Cash Payments Sec 40A(3) & 269SS/269T', item: 'Verify zero single cash expense > ₹10,000 (₹35k transporter) & loan modes', status: 'Verified', remarks: '' },
  { id: 'c6', areaNo: 6, areaTitle: 'MSME Creditors Sec 43B(h)', item: 'Check Micro/Small Udyam tags & overdue > 15/45 days as of 31st March', status: 'Pending', remarks: '' },
  { id: 'c7', areaNo: 7, areaTitle: 'Fixed Assets & Sec 32 Depreciation', item: 'Verify additions put-to-use <180d half rate & 20% Addl Dep u/s 32(1)(iia)', status: 'Verified', remarks: '' },
  { id: 'c8', areaNo: 8, areaTitle: 'Statutory Dues Sec 43B & 36(1)(va)', item: 'Confirm PF/ESI employee share paid on/before statutory due dates', status: 'Verified', remarks: '' },
  { id: 'c9', areaNo: 9, areaTitle: 'Inventory Valuation & ICDS-II', item: 'Verify lower of Cost/NRV exclusive of GST ITC & ICDS disclosure', status: 'Verified', remarks: '' },
  { id: 'c10', areaNo: 10, areaTitle: 'Form 3CB-3CD & UDIN Readiness', item: 'Cross-check Clauses 1-44 & generate ICAI UDIN within 60 days', status: 'Pending', remarks: '' },
];

const DEFAULT_ASSETS: FirmAssetBlockInput[] = [
  { id: 'a1', blockName: 'Plant & Machinery (15%)', ratePct: 15, eligibleForAddlDep32iia: true, openingWdv: 4500000, additionsGt180Days: 800000, additionsLt180Days: 350000, deletions: 0 },
  { id: 'a2', blockName: 'Computers & Software (40%)', ratePct: 40, eligibleForAddlDep32iia: false, openingWdv: 420000, additionsGt180Days: 120000, additionsLt180Days: 60000, deletions: 0 },
  { id: 'a3', blockName: 'Furniture & Fixtures (10%)', ratePct: 10, eligibleForAddlDep32iia: false, openingWdv: 680000, additionsGt180Days: 0, additionsLt180Days: 95000, deletions: 0 },
];

const DEFAULT_MSME: FirmMsmeVendorInput[] = [
  { id: 'm1', vendorName: 'Apex Precision Components (Micro)', msmeCategory: 'Micro', writtenAgreement: false, invoiceDate: '2026-02-10', dueDate: '2026-02-25', paymentDate: '', amount: 245000 },
  { id: 'm2', vendorName: 'Kaveri Packaging Works (Small)', msmeCategory: 'Small', writtenAgreement: true, invoiceDate: '2026-03-05', dueDate: '2026-04-19', paymentDate: '2026-04-12', amount: 180000 },
];

export const PartnershipFirmTaxAuditSuite: React.FC<PartnershipFirmTaxAuditSuiteProps> = ({
  clientCode,
  clientName,
  pan,
  fy,
  governingAct,
}) => {
  const storageKey = `tmpro_firm_audit_v1_${clientCode}_${fy}`;
  const [subTab, setSubTab] = useState<'checklist' | 'remuneration' | 'depreciation' | 'msme' | 'summary' | 'applicability'>('checklist');

  const [checklist, setChecklist] = useState<AuditAreaChecklistItem[]>(DEFAULT_CHECKLIST_ITEMS);
  const [netProfitPerPnl, setNetProfitPerPnl] = useState(3850000);
  const [addBackRemunerationDebited, setAddBackRemunerationDebited] = useState(2400000);
  const [addBackInterestAbove12OrUnauth, setAddBackInterestAbove12OrUnauth] = useState(0);
  const [addBackTaxProvisionOrDisallowed, setAddBackTaxProvisionOrDisallowed] = useState(145000);
  const [lessIncomeTaxableOtherHeads, setLessIncomeTaxableOtherHeads] = useState(80000);
  const [lessBroughtForwardDep, setLessBroughtForwardDep] = useState(0);
  const [totalInterestPaidToPartners, setTotalInterestPaidToPartners] = useState(720000);
  const [eligibleCapitalBaseFor12Pct, setEligibleCapitalBaseFor12Pct] = useState(6500000);
  const [authorizedByDeed, setAuthorizedByDeed] = useState(true);
  const [actualRemunerationDebited, setActualRemunerationDebited] = useState(2400000);
  const [turnover, setTurnover] = useState(42500000);
  const [digitalReceiptsPct, setDigitalReceiptsPct] = useState(97);
  const [cashPaymentsPct, setCashPaymentsPct] = useState(2.8);
  const [optedOut44AdWithin5Yrs, setOptedOut44AdWithin5Yrs] = useState(false);
  const [assetBlocks, setAssetBlocks] = useState<FirmAssetBlockInput[]>(DEFAULT_ASSETS);
  const [msmeVendors, setMsmeVendors] = useState<FirmMsmeVendorInput[]>(DEFAULT_MSME);

  // Restore persisted session per client/FY
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.checklist)) setChecklist(parsed.checklist);
      if (typeof parsed.netProfitPerPnl === 'number') setNetProfitPerPnl(parsed.netProfitPerPnl);
      if (typeof parsed.addBackRemunerationDebited === 'number') setAddBackRemunerationDebited(parsed.addBackRemunerationDebited);
      if (typeof parsed.turnover === 'number') setTurnover(parsed.turnover);
      if (Array.isArray(parsed.assetBlocks)) setAssetBlocks(parsed.assetBlocks);
      if (Array.isArray(parsed.msmeVendors)) setMsmeVendors(parsed.msmeVendors);
    } catch {
      // Ignore corrupt local draft
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          checklist,
          netProfitPerPnl,
          addBackRemunerationDebited,
          turnover,
          assetBlocks,
          msmeVendors,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [storageKey, checklist, netProfitPerPnl, addBackRemunerationDebited, turnover, assetBlocks, msmeVendors]);

  const calc = useMemo(
    () =>
      computePartnershipFirmAuditCalculators({
        netProfitPerPnl,
        addBackRemunerationDebited,
        addBackInterestAbove12OrUnauth,
        addBackTaxProvisionOrDisallowed,
        lessIncomeTaxableOtherHeads,
        lessBroughtForwardDep,
        totalInterestPaidToPartners,
        eligibleCapitalBaseFor12Pct,
        authorizedByDeed,
        actualRemunerationDebited,
        turnover,
        digitalReceiptsPct,
        cashPaymentsPct,
        optedOut44AdWithin5Yrs,
        assetBlocks,
        msmeVendors,
      }),
    [
      netProfitPerPnl,
      addBackRemunerationDebited,
      addBackInterestAbove12OrUnauth,
      addBackTaxProvisionOrDisallowed,
      lessIncomeTaxableOtherHeads,
      lessBroughtForwardDep,
      totalInterestPaidToPartners,
      eligibleCapitalBaseFor12Pct,
      authorizedByDeed,
      actualRemunerationDebited,
      turnover,
      digitalReceiptsPct,
      cashPaymentsPct,
      optedOut44AdWithin5Yrs,
      assetBlocks,
      msmeVendors,
    ]
  );

  const handleExportWorkbook = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        checklist.map((c) => ({
          Area: `${c.areaNo}. ${c.areaTitle}`,
          Verification_Point: c.item,
          Status: c.status,
          Remarks: c.remarks,
        }))
      ),
      'Checklist_Areas_1_10'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { Metric: 'Book Profit (Expl. 3 to Sec 40(b))', Amount: calc.bookProfit },
        { Metric: 'Slab I Limit (Max ₹3L or 90% of first ₹6L)', Amount: calc.slab1Limit },
        { Metric: 'Slab II Limit (60% above ₹6L)', Amount: calc.slab2Limit },
        { Metric: 'Max Allowable Remuneration', Amount: calc.maxAllowableRemuneration },
        { Metric: 'Disallowed Remuneration', Amount: calc.disallowedRemuneration },
        { Metric: 'Total Sec 32 Depreciation', Amount: calc.totalSec32Depreciation },
        { Metric: 'Sec 43B(h) MSME Disallowance', Amount: calc.total43bhDisallowance },
        { Metric: 'Firm Taxable Income', Amount: calc.taxableFirmIncome },
        { Metric: 'Total Firm Tax (30% + SC + 4% Cess)', Amount: calc.firmTotalTax },
      ]),
      'Sec40b_&_Tax_Summary'
    );
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(calc.assetSchedule), 'Sec32_Depreciation');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(calc.msmeAnalyzed), 'Sec43Bh_MSME');
    XLSX.writeFile(wb, `${clientCode}_Partnership_Tax_Audit_FY_${fy}.xlsx`);
  };

  return (
    <div className="aura-stage space-y-4">
      {/* Header */}
      <div
        {...getAuraCardProps(2.5, -2)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#881337] p-5 shadow-xs space-y-3"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
              Partnership Firm Tax Audit Suite (Form 3CB-3CD &amp; Sec 40(b) / 32 / 43B(h))
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {clientName} ({clientCode}) {pan ? `· PAN: ${pan}` : ''} · FY {fy} · {governingAct}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportWorkbook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#1a3366] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Export Audit Workbook (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        <div className="aura-card-content flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'checklist', label: 'Areas 1–10 Checklist' },
              { id: 'remuneration', label: 'Sec 40(b) Remuneration & 12% Int.' },
              { id: 'depreciation', label: 'Sec 32 Dep & 20% Addl.' },
              { id: 'msme', label: 'Sec 43B(h) MSME Tracker' },
              { id: 'summary', label: 'Tax Summary (30%/12%/4%)' },
              { id: 'applicability', label: 'Sec 44AB / 44AD Test' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                subTab === t.id
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Checklist Areas 1-10 */}
      {subTab === 'checklist' && (
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Audit Area</th>
                  <th className="py-2.5 px-3">Statutory Verification Point</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Auditor Remarks (3CD Reference)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {checklist.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                    <td className="py-2 px-3 font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">
                      {row.areaNo}. {row.areaTitle}
                    </td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-200">{row.item}</td>
                    <td className="py-2 px-3">
                      <select
                        value={row.status}
                        onChange={(e) =>
                          setChecklist((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, status: e.target.value as ChecklistStatus } : x))
                          )
                        }
                        className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 font-bold text-xs"
                      >
                        <option value="Verified">Verified</option>
                        <option value="Pending">Pending</option>
                        <option value="Exception">Exception</option>
                        <option value="N/A">N/A</option>
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        value={row.remarks}
                        onChange={(e) =>
                          setChecklist((prev) =>
                            prev.map((x) => (x.id === row.id ? { ...x, remarks: e.target.value } : x))
                          )
                        }
                        placeholder="Enter 3CD clause observation..."
                        className="w-full border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sec 40(b) Remuneration */}
      {subTab === 'remuneration' && (
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs"
        >
          <div className="space-y-3">
            <h4 className="font-black text-[#0f2145] dark:text-[#f5d061] text-sm">
              Sec 40(b) Book Profit &amp; Partner Interest Inputs
            </h4>
            {(
              [
                ['Net Profit as per P&L Account', netProfitPerPnl, setNetProfitPerPnl],
                ['Add: Working Partner Remuneration Debited', addBackRemunerationDebited, setAddBackRemunerationDebited],
                ['Add: Inadmissible Provisions / Tax / Disallowances', addBackTaxProvisionOrDisallowed, setAddBackTaxProvisionOrDisallowed],
                ['Less: Income Taxable Under Other Heads (HP/CG/OS)', lessIncomeTaxableOtherHeads, setLessIncomeTaxableOtherHeads],
                ['Less: Brought Forward Depreciation (Sec 32(2))', lessBroughtForwardDep, setLessBroughtForwardDep],
                ['Actual Remuneration Debited to P&L', actualRemunerationDebited, setActualRemunerationDebited],
                ['Interest Paid to Partners', totalInterestPaidToPartners, setTotalInterestPaidToPartners],
                ['Eligible Partner Capital Base (12% cap)', eligibleCapitalBaseFor12Pct, setEligibleCapitalBaseFor12Pct],
              ] as const
            ).map(([label, val, setter]) => (
              <label key={label} className="flex items-center justify-between gap-3">
                <span className="font-semibold text-slate-700 dark:text-slate-300">{label}</span>
                <input
                  type="number"
                  value={val}
                  onChange={(e) => setter(Number(e.target.value) || 0)}
                  className="w-40 text-right font-mono tabular-nums font-bold border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1.5 bg-white dark:bg-slate-900"
                />
              </label>
            ))}
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer pt-1">
              <input type="checkbox" checked={authorizedByDeed} onChange={(e) => setAuthorizedByDeed(e.target.checked)} />
              <span>Authorized by Partnership Deed (Sec 40(b)(i)-(ii))</span>
            </label>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <h4 className="font-black text-[#881337] dark:text-[#f5d061] text-sm">
              Statutory Sec 40(b) Limit (Finance Act 2024 Updated Slabs)
            </h4>
            <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
              <span>Book Profit (Explanation 3 to Sec 40(b))</span>
              <span className="font-mono font-black tabular-nums">₹ {calc.bookProfit.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
              <span>Slab I: First ₹6,00,000 (Higher of ₹3,00,000 or 90%)</span>
              <span className="font-mono font-bold tabular-nums">₹ {calc.slab1Limit.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
              <span>Slab II: Balance above ₹6,00,000 @ 60%</span>
              <span className="font-mono font-bold tabular-nums">₹ {calc.slab2Limit.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
              <span>Maximum Permissible Remuneration</span>
              <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                ₹ {calc.maxAllowableRemuneration.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
              <span>Allowable Deduction</span>
              <span className="font-mono font-black tabular-nums">₹ {calc.allowableRemuneration.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
              <span>Excess Disallowed u/s 40(b)(v)</span>
              <span className="font-mono font-black text-rose-700 dark:text-rose-400 tabular-nums">
                ₹ {calc.disallowedRemuneration.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span>Excess Partner Interest (&gt; 12% p.a.) Disallowed</span>
              <span className="font-mono font-black text-rose-700 dark:text-rose-400 tabular-nums">
                ₹ {calc.disallowedPartnerInterest.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Sec 32 Depreciation */}
      {subTab === 'depreciation' && (
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs text-xs"
        >
          <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="font-black text-[#0f2145] dark:text-[#f5d061]">
              Sec 32 / Rule 5 Block Depreciation &amp; 20% Additional Depreciation u/s 32(1)(iia)
            </span>
            <button
              type="button"
              onClick={() =>
                setAssetBlocks((p) => [
                  ...p,
                  { id: `blk-${Date.now().toString(36)}`, blockName: 'New Asset Block', ratePct: 15, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
                ])
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Block
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-3">Asset Block</th>
                  <th className="py-2 px-2 text-right">Rate %</th>
                  <th className="py-2 px-2 text-center">32(1)(iia)</th>
                  <th className="py-2 px-2 text-right">Opening WDV</th>
                  <th className="py-2 px-2 text-right">Add ≥180d</th>
                  <th className="py-2 px-2 text-right">Add &lt;180d</th>
                  <th className="py-2 px-2 text-right">Total Dep.</th>
                  <th className="py-2 px-2 text-right">Closing WDV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {calc.assetSchedule.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 px-3 font-bold">{b.blockName}</td>
                    <td className="py-2 px-2 text-right font-mono">{b.ratePct}%</td>
                    <td className="py-2 px-2 text-center">{b.eligibleForAddlDep32iia ? '20%' : '—'}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {b.openingWdv.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {b.additionsGt180Days.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {b.additionsLt180Days.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono font-black text-[#881337] dark:text-[#f5d061] tabular-nums">
                      ₹ {b.totalDepreciation.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-bold tabular-nums">₹ {b.closingWdv.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 font-bold flex justify-end gap-4 font-mono tabular-nums">
            <span>Total Allowable Sec 32 Depreciation:</span>
            <span className="text-[#0f2145] dark:text-[#f5d061]">₹ {calc.totalSec32Depreciation.toLocaleString('en-IN')}</span>
          </div>
        </div>
      )}

      {/* MSME Sec 43B(h) */}
      {subTab === 'msme' && (
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs text-xs"
        >
          <div className="aura-card-content px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <div className="font-black text-[#0f2145] dark:text-[#f5d061]">
                Sec 43B(h) MSME Creditor Overdue Tracker (15-Day / 45-Day Written Agreement Test)
              </div>
              <div className="text-[11px] text-slate-500">Applies strictly to Micro &amp; Small suppliers (not Medium or Traders).</div>
            </div>
            <button
              type="button"
              onClick={() =>
                setMsmeVendors((p) => [
                  ...p,
                  { id: `m-${Date.now().toString(36)}`, vendorName: 'New MSME Supplier', msmeCategory: 'Micro', writtenAgreement: false, invoiceDate: '2026-02-15', dueDate: '2026-03-02', paymentDate: '', amount: 100000 },
                ])
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add MSME Bill
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-3">Vendor Name</th>
                  <th className="py-2 px-2">Category</th>
                  <th className="py-2 px-2">Max Days</th>
                  <th className="py-2 px-2">Statutory Due</th>
                  <th className="py-2 px-2">Paid Date</th>
                  <th className="py-2 px-2 text-right">Amount (₹)</th>
                  <th className="py-2 px-2 text-right">43B(h) Disallowed</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {calc.msmeAnalyzed.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2 px-3 font-semibold">{v.vendorName}</td>
                    <td className="py-2 px-2">{v.msmeCategory}</td>
                    <td className="py-2 px-2 font-mono">{v.maxDays}d</td>
                    <td className="py-2 px-2 font-mono">{v.statutoryDue}</td>
                    <td className="py-2 px-2 font-mono">{v.paymentDate || 'Unpaid on 31-Mar'}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {v.amount.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono font-black text-rose-700 dark:text-rose-400 tabular-nums">
                      ₹ {v.disallowedAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => setMsmeVendors((p) => p.filter((x) => x.id !== v.id))}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 font-bold flex justify-end gap-4 font-mono tabular-nums">
            <span>Total Sec 43B(h) Disallowance (Clause 22 / 26):</span>
            <span className="text-rose-700 dark:text-rose-400">₹ {calc.total43bhDisallowance.toLocaleString('en-IN')}</span>
          </div>
        </div>
      )}

      {/* Tax Summary */}
      {subTab === 'summary' && (
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs"
        >
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Taxable Firm Income</div>
            <div className="text-xl font-black text-[#0f2145] dark:text-white font-mono tabular-nums mt-1">
              ₹ {calc.taxableFirmIncome.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Flat Income Tax (30%)</div>
            <div className="text-xl font-black font-mono tabular-nums mt-1">₹ {calc.firmBasicTax30.toLocaleString('en-IN')}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Surcharge (12% &gt; ₹1Cr) + 4% Cess</div>
            <div className="text-xl font-black font-mono tabular-nums mt-1">
              ₹ {(calc.firmSurcharge12 + calc.firmCess4).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-[#0f2145] text-white">
            <div className="text-[#f5d061]">Total Firm Tax Liability</div>
            <div className="text-xl font-black font-mono tabular-nums mt-1">₹ {calc.firmTotalTax.toLocaleString('en-IN')}</div>
          </div>
        </div>
      )}

      {/* Applicability 44AB / 44AD */}
      {subTab === 'applicability' && (
        <div
          {...getAuraCardProps(2, -2)}
          className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1">
              <span className="font-bold">Gross Turnover / Receipts (₹)</span>
              <input
                type="number"
                value={turnover}
                onChange={(e) => setTurnover(Math.max(0, Number(e.target.value) || 0))}
                className="border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono tabular-nums font-bold bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Digital / Banking Receipts Share (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={digitalReceiptsPct}
                onChange={(e) => setDigitalReceiptsPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                className="border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono tabular-nums font-bold bg-white dark:bg-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Cash Payments Share (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={cashPaymentsPct}
                onChange={(e) => setCashPaymentsPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                className="border border-slate-300 dark:border-slate-700 rounded px-3 py-2 font-mono tabular-nums font-bold bg-white dark:bg-slate-900"
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={optedOut44AdWithin5Yrs}
              onChange={(e) => setOptedOut44AdWithin5Yrs(e.target.checked)}
            />
            <span>Firm opted out of Sec 44AD presumptive tax within 5 preceding years (Sec 44AD(4) lock-in)</span>
          </label>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-black text-sm flex items-center gap-1.5 text-[#0f2145] dark:text-[#f5d061]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {calc.sec44abRequired
                  ? 'TAX AUDIT REQUIRED (Form 3CB-3CD Applicable)'
                  : 'TAX AUDIT NOT REQUIRED (Below Applicable Threshold)'}
              </div>
              <div className="text-slate-600 dark:text-slate-400">
                44AB Limit: ₹{(calc.auditLimit44AB / 1_00_00_000).toFixed(0)} Cr ({calc.qualifies10CrProviso ? '5% Cash Proviso Met' : 'Standard ₹1 Cr Limit'}) · 44AD Presumptive Profit (6%/8%): ₹ {calc.presumptiveProfit44AD.toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
