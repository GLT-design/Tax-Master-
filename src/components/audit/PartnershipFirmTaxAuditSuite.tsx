import React, { useEffect, useMemo, useState } from 'react';
import {
  FirmAssetBlockInput,
  computePartnershipFirmAuditCalculators,
} from '../../utils/statutoryCalculators';
import {
  FIRM_AUDIT_FORMULA_REGISTER,
  FIRM_AUDIT_WORKSHEET_INDEX,
  FirmAdditionalDepRowInput,
  FirmAuditChecklistRow,
  FirmChecklistSheetId,
  FirmDisclosureRow,
  FirmMsmeSheetRowInput,
  FirmPartnerRowInput,
  FirmPdfStatus,
  createDefaultDisclosureRows,
  createDefaultFirmChecklistRows,
  createEmptyAdditionalDepRows,
  createEmptyFirmAssetBlocks,
  createEmptyFirmPartners,
  createEmptyMsmeSheetRows,
  exportFirmTaxAuditExcelJS,
} from '../../utils/firmTaxAuditReferenceCatalog';
import { Msme43bhItem } from '../../types';
import { getAuraCardProps } from '../../utils/aura3d';
import {
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

interface PartnershipFirmTaxAuditSuiteProps {
  clientCode: string;
  clientName: string;
  pan?: string;
  fy: string;
  governingAct: string;
  auditorName?: string;
  liveTurnover?: number;
  liveNetProfit?: number;
  clientMsmeEntries?: Msme43bhItem[];
}

type AuditSuiteViewId =
  | 'index'
  | 'checklists'
  | 'remuneration'
  | 'depreciation'
  | 'msme'
  | 'disclosures'
  | 'applicability'
  | 'formulas';

export const PartnershipFirmTaxAuditSuite: React.FC<PartnershipFirmTaxAuditSuiteProps> = ({
  clientCode,
  clientName,
  pan,
  fy,
  governingAct,
  auditorName = '',
  liveTurnover = 0,
  liveNetProfit = 0,
  clientMsmeEntries = [],
}) => {
  const storageKey = `tmpro_firm_audit_v2_${clientCode}_${fy}`;
  const ay = useMemo(() => {
    const start = Number(fy.slice(0, 4)) || 2025;
    return `${start + 1}-${String((start + 2) % 100).padStart(2, '0')}`;
  }, [fy]);
  const fyEndIso = useMemo(() => `${(Number(fy.slice(0, 4)) || 2025) + 1}-03-31`, [fy]);

  const [subTab, setSubTab] = useState<AuditSuiteViewId>('index');
  const [activeChecklistSheet, setActiveChecklistSheet] = useState<FirmChecklistSheetId>('sheet1_partnership');
  const [auditDate, setAuditDate] = useState<string>('');
  const [auditorInput, setAuditorInput] = useState<string>(auditorName);

  const [checklistRows, setChecklistRows] = useState<FirmAuditChecklistRow[]>(() => createDefaultFirmChecklistRows());
  const [partners, setPartners] = useState<FirmPartnerRowInput[]>(() => createEmptyFirmPartners());
  const [netProfitPerPnl, setNetProfitPerPnl] = useState<number>(0);
  const [addBackRemunerationDebited, setAddBackRemunerationDebited] = useState<number>(0);
  const [addBackInterestAbove12OrUnauth, setAddBackInterestAbove12OrUnauth] = useState<number>(0);
  const [addBackTaxProvisionOrDisallowed, setAddBackTaxProvisionOrDisallowed] = useState<number>(0);
  const [lessIncomeTaxableOtherHeads, setLessIncomeTaxableOtherHeads] = useState<number>(0);
  const [lessBroughtForwardDep, setLessBroughtForwardDep] = useState<number>(0);
  const [authorizedByDeed, setAuthorizedByDeed] = useState<boolean>(true);

  const [assetBlocks, setAssetBlocks] = useState<FirmAssetBlockInput[]>(() => createEmptyFirmAssetBlocks());
  const [addlDepRows, setAddlDepRows] = useState<FirmAdditionalDepRowInput[]>(() => createEmptyAdditionalDepRows());
  const [msmeRows, setMsmeRows] = useState<FirmMsmeSheetRowInput[]>(() => createEmptyMsmeSheetRows());
  const [disclosures, setDisclosures] = useState<FirmDisclosureRow[]>(() => createDefaultDisclosureRows());

  const [turnover, setTurnover] = useState<number>(0);
  const [digitalReceiptsPct, setDigitalReceiptsPct] = useState<number>(100);
  const [cashPaymentsPct, setCashPaymentsPct] = useState<number>(0);
  const [optedOut44AdWithin5Yrs, setOptedOut44AdWithin5Yrs] = useState<boolean>(false);

  // Restore saved client/FY audit workbook session
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.checklistRows)) setChecklistRows(parsed.checklistRows);
      if (Array.isArray(parsed.partners)) setPartners(parsed.partners);
      if (typeof parsed.netProfitPerPnl === 'number') setNetProfitPerPnl(parsed.netProfitPerPnl);
      if (typeof parsed.addBackRemunerationDebited === 'number') setAddBackRemunerationDebited(parsed.addBackRemunerationDebited);
      if (typeof parsed.addBackInterestAbove12OrUnauth === 'number') setAddBackInterestAbove12OrUnauth(parsed.addBackInterestAbove12OrUnauth);
      if (typeof parsed.addBackTaxProvisionOrDisallowed === 'number') setAddBackTaxProvisionOrDisallowed(parsed.addBackTaxProvisionOrDisallowed);
      if (typeof parsed.lessIncomeTaxableOtherHeads === 'number') setLessIncomeTaxableOtherHeads(parsed.lessIncomeTaxableOtherHeads);
      if (typeof parsed.lessBroughtForwardDep === 'number') setLessBroughtForwardDep(parsed.lessBroughtForwardDep);
      if (typeof parsed.authorizedByDeed === 'boolean') setAuthorizedByDeed(parsed.authorizedByDeed);
      if (Array.isArray(parsed.assetBlocks)) setAssetBlocks(parsed.assetBlocks);
      if (Array.isArray(parsed.addlDepRows)) setAddlDepRows(parsed.addlDepRows);
      if (Array.isArray(parsed.msmeRows)) setMsmeRows(parsed.msmeRows);
      if (Array.isArray(parsed.disclosures)) setDisclosures(parsed.disclosures);
      if (typeof parsed.turnover === 'number') setTurnover(parsed.turnover);
      if (typeof parsed.digitalReceiptsPct === 'number') setDigitalReceiptsPct(parsed.digitalReceiptsPct);
      if (typeof parsed.cashPaymentsPct === 'number') setCashPaymentsPct(parsed.cashPaymentsPct);
      if (typeof parsed.optedOut44AdWithin5Yrs === 'boolean') setOptedOut44AdWithin5Yrs(parsed.optedOut44AdWithin5Yrs);
      if (typeof parsed.auditDate === 'string') setAuditDate(parsed.auditDate);
      if (typeof parsed.auditorInput === 'string') setAuditorInput(parsed.auditorInput);
    } catch {
      // Ignore corrupt local draft
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          checklistRows,
          partners,
          netProfitPerPnl,
          addBackRemunerationDebited,
          addBackInterestAbove12OrUnauth,
          addBackTaxProvisionOrDisallowed,
          lessIncomeTaxableOtherHeads,
          lessBroughtForwardDep,
          authorizedByDeed,
          assetBlocks,
          addlDepRows,
          msmeRows,
          disclosures,
          turnover,
          digitalReceiptsPct,
          cashPaymentsPct,
          optedOut44AdWithin5Yrs,
          auditDate,
          auditorInput,
        })
      );
    } catch {
      // Ignore quota limits
    }
  }, [
    storageKey,
    checklistRows,
    partners,
    netProfitPerPnl,
    addBackRemunerationDebited,
    addBackInterestAbove12OrUnauth,
    addBackTaxProvisionOrDisallowed,
    lessIncomeTaxableOtherHeads,
    lessBroughtForwardDep,
    authorizedByDeed,
    assetBlocks,
    addlDepRows,
    msmeRows,
    disclosures,
    turnover,
    digitalReceiptsPct,
    cashPaymentsPct,
    optedOut44AdWithin5Yrs,
    auditDate,
    auditorInput,
  ]);

  // Partner aggregate calculations (Sheet 11 Sec C & D)
  const partnerTotals = useMemo(() => {
    const rows = partners.map((p) => {
      const allowableInt = p.workingPartner === 'Yes' || p.eligibleCapitalBase > 0 ? Math.round(Math.max(0, p.eligibleCapitalBase) * 0.12) : 0;
      const disallowedInt = authorizedByDeed ? Math.max(0, Math.max(0, p.actualInterestPaid) - allowableInt) : Math.max(0, p.actualInterestPaid);
      return {
        ...p,
        allowableInterest: allowableInt,
        disallowedInterest: disallowedInt,
      };
    });
    const totalCapitalBase = rows.reduce((s, r) => s + Math.max(0, r.eligibleCapitalBase), 0);
    const totalInterestPaid = rows.reduce((s, r) => s + Math.max(0, r.actualInterestPaid), 0);
    const totalInterestDisallowed = rows.reduce((s, r) => s + r.disallowedInterest, 0);
    const totalRemunerationPaid = rows.reduce((s, r) => s + Math.max(0, r.actualRemunerationPaid), 0);
    return {
      rows,
      totalCapitalBase,
      totalInterestPaid,
      totalInterestDisallowed,
      totalRemunerationPaid,
    };
  }, [partners, authorizedByDeed]);

  // Addl Dep 32(1)(iia) 3-row table
  const addlDepTotal = useMemo(
    () =>
      addlDepRows.reduce((s, r) => {
        if (r.eligible32iia !== 'Yes') return s;
        const rate = r.putToUseLt180Days === 'Yes' ? 0.1 : 0.2;
        return s + Math.round(Math.max(0, r.actualCostAdded) * rate);
      }, 0),
    [addlDepRows]
  );

  // Sync core statutory engine
  const activeMsmeForEngine = useMemo(
    () => msmeRows.filter((m) => m.vendorName.trim() || m.amount > 0 || m.invoiceDate),
    [msmeRows]
  );

  const calc = useMemo(
    () =>
      computePartnershipFirmAuditCalculators({
        netProfitPerPnl,
        addBackRemunerationDebited: addBackRemunerationDebited || partnerTotals.totalRemunerationPaid,
        addBackInterestAbove12OrUnauth: addBackInterestAbove12OrUnauth || partnerTotals.totalInterestDisallowed,
        addBackTaxProvisionOrDisallowed,
        lessIncomeTaxableOtherHeads,
        lessBroughtForwardDep,
        totalInterestPaidToPartners: partnerTotals.totalInterestPaid,
        eligibleCapitalBaseFor12Pct: partnerTotals.totalCapitalBase,
        authorizedByDeed,
        actualRemunerationDebited: partnerTotals.totalRemunerationPaid || addBackRemunerationDebited,
        turnover,
        digitalReceiptsPct,
        cashPaymentsPct,
        optedOut44AdWithin5Yrs,
        assetBlocks,
        msmeVendors: activeMsmeForEngine,
        auditYearEndDate: fyEndIso,
      }),
    [
      netProfitPerPnl,
      addBackRemunerationDebited,
      addBackInterestAbove12OrUnauth,
      addBackTaxProvisionOrDisallowed,
      lessIncomeTaxableOtherHeads,
      lessBroughtForwardDep,
      partnerTotals,
      authorizedByDeed,
      turnover,
      digitalReceiptsPct,
      cashPaymentsPct,
      optedOut44AdWithin5Yrs,
      assetBlocks,
      activeMsmeForEngine,
      fyEndIso,
    ]
  );

  const checklistProgressBySheet = useMemo(() => {
    const map: Record<string, { total: number; complied: number; issues: number }> = {};
    checklistRows.forEach((r) => {
      if (!map[r.sheetId]) map[r.sheetId] = { total: 0, complied: 0, issues: 0 };
      map[r.sheetId].total += 1;
      if (r.status === '☑ Complied' || r.status === 'N/A') map[r.sheetId].complied += 1;
      if (r.status === '✘ Non-Complied' || r.status === 'P Partially Complied') map[r.sheetId].issues += 1;
    });
    return map;
  }, [checklistRows]);

  const handleSyncPracticeBooks = () => {
    if (liveTurnover > 0) setTurnover(Math.round(liveTurnover));
    if (liveNetProfit !== 0) setNetProfitPerPnl(Math.round(liveNetProfit));
    if (clientMsmeEntries.length > 0) {
      const mapped: FirmMsmeSheetRowInput[] = clientMsmeEntries.slice(0, 10).map((m, idx) => ({
        id: m.id || `msme_${idx + 1}`,
        vendorName: m.vendorName,
        msmeCategory: m.enterpriseType === 'Small' ? 'Small' : 'Micro',
        writtenAgreement: m.writtenAgreement,
        invoiceDate: m.invoiceDate,
        dueDate: m.dueDate,
        paymentDate: m.paymentDate,
        amount: m.amount,
        agreedCreditDays: m.writtenAgreement ? 45 : 15,
      }));
      while (mapped.length < 10) {
        mapped.push({
          id: `msme_${mapped.length + 1}`,
          vendorName: '',
          msmeCategory: 'Micro',
          writtenAgreement: false,
          invoiceDate: '',
          dueDate: '',
          paymentDate: '',
          amount: 0,
          agreedCreditDays: 15,
        });
      }
      setMsmeRows(mapped);
    }
  };

  const handleResetCleanTemplate = () => {
    localStorage.removeItem(storageKey);
    setChecklistRows(createDefaultFirmChecklistRows());
    setPartners(createEmptyFirmPartners());
    setNetProfitPerPnl(0);
    setAddBackRemunerationDebited(0);
    setAddBackInterestAbove12OrUnauth(0);
    setAddBackTaxProvisionOrDisallowed(0);
    setLessIncomeTaxableOtherHeads(0);
    setLessBroughtForwardDep(0);
    setAssetBlocks(createEmptyFirmAssetBlocks());
    setAddlDepRows(createEmptyAdditionalDepRows());
    setMsmeRows(createEmptyMsmeSheetRows());
    setDisclosures(createDefaultDisclosureRows());
    setTurnover(0);
    setDigitalReceiptsPct(100);
    setCashPaymentsPct(0);
    setOptedOut44AdWithin5Yrs(false);
  };

  const handleExportWorkbook = async () => {
    await exportFirmTaxAuditExcelJS({
      firmName: clientName,
      clientCode,
      pan: pan || '',
      fy,
      ay,
      auditorName: auditorInput,
      auditDate,
      checklistRows,
      partners,
      bookProfitInputs: {
        netProfitPerPnl,
        addBackRemunerationDebited: addBackRemunerationDebited || partnerTotals.totalRemunerationPaid,
        addBackInterestAbove12OrUnauth: addBackInterestAbove12OrUnauth || partnerTotals.totalInterestDisallowed,
        addBackTaxProvisionOrDisallowed,
        lessIncomeTaxableOtherHeads,
        lessBroughtForwardDep,
        authorizedByDeed,
      },
      assetBlocks,
      addlDepRows,
      msmeRows,
      disclosures,
      taxSummary: {
        taxableFirmIncome: calc.taxableFirmIncome,
        firmBasicTax30: calc.firmBasicTax30,
        firmSurcharge12: calc.firmSurcharge12,
        firmCess4: calc.firmCess4,
        firmTotalTax: calc.firmTotalTax,
      },
      applicability: {
        turnover,
        digitalReceiptsPct,
        cashPaymentsPct,
        optedOut44AdWithin5Yrs,
        qualifies10CrProviso: calc.qualifies10CrProviso,
        auditLimit44AB: calc.auditLimit44AB,
        sec44abRequired: calc.sec44abRequired,
        presumptiveProfit44AD: calc.presumptiveProfit44AD,
      },
    });
  };

  const visibleChecklistRows = useMemo(
    () => checklistRows.filter((r) => r.sheetId === activeChecklistSheet),
    [checklistRows, activeChecklistSheet]
  );

  return (
    <div className="aura-stage space-y-4">
      {/* Header & Source-Based Color Highlighting Legend */}
      <div
        {...getAuraCardProps(2, -1.5)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#881337] p-5 shadow-xs space-y-3"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#881337] dark:text-[#f5d061]" />
              Partnership Firm Tax Audit Checklist &amp; Calculator Workbook (15 Sheets · FY {fy} / AY {ay})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {clientName} ({clientCode}) {pan ? `· PAN: ${pan}` : ''} · {governingAct} · Clean Statutory Template (Zero Sample Values)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(liveTurnover > 0 || liveNetProfit !== 0 || clientMsmeEntries.length > 0) && (
              <button
                type="button"
                onClick={handleSyncPracticeBooks}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 font-bold hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Books &amp; MSME Ledger
              </button>
            )}
            <button
              type="button"
              onClick={handleResetCleanTemplate}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear Template
            </button>
            <button
              type="button"
              onClick={handleExportWorkbook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold hover:bg-[#1a3366] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Formula Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        {/* Source-Based Color Highlighting Legend */}
        <div className="aura-card-content flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-[11px]">
          <span className="font-bold uppercase tracking-wider text-slate-500">Workbook Color Legend:</span>
          <span className="inline-flex items-center gap-1.5 font-bold text-[#174EA6] bg-amber-50 border border-amber-300 px-2 py-0.5 rounded">
            Blue Text / Soft Yellow = User Input (Editable)
          </span>
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2 py-0.5 rounded">
            Black / Teal Text = Auto-Calculated Formula
          </span>
          <span className="inline-flex items-center gap-1.5 font-bold text-amber-950 bg-amber-200/80 border border-amber-400 px-2 py-0.5 rounded">
            Amber Banner = Key Statutory Output / Verdict
          </span>
        </div>

        {/* Single-Row Balanced Navigation Grid */}
        <div className="aura-card-content grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'index', label: '0. Index & Meta' },
              { id: 'checklists', label: '1–10. Checklists' },
              { id: 'remuneration', label: '11. 40(b) & 12% Int.' },
              { id: 'depreciation', label: '12. Sec 32 Dep.' },
              { id: 'msme', label: '13. MSME 43B(h)' },
              { id: 'disclosures', label: '14. Disclosures & Tax' },
              { id: 'applicability', label: '15. 44AB / 44AD' },
              { id: 'formulas', label: 'Formula Register' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap truncate transition-colors ${
                subTab === t.id
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
              title={t.label}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* SHEET 0: INDEX & ENGAGEMENT METADATA */}
      {subTab === 'index' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Firm Name &amp; PAN</div>
              <div className="font-bold text-slate-900 dark:text-white mt-1">{clientName} {pan ? `(${pan})` : ''}</div>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Previous Year / Assessment Year</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white mt-1">PY {fy} · AY {ay} · ITR-5</div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-bold uppercase text-slate-500">Tax Auditor Name (Form 3CB-3CD)</span>
              <input
                type="text"
                value={auditorInput}
                onChange={(e) => setAuditorInput(e.target.value)}
                placeholder="CA / Firm Name..."
                className="border border-amber-300 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2.5 py-1"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-bold uppercase text-slate-500">Date of Audit Report</span>
              <input
                type="date"
                value={auditDate}
                onChange={(e) => setAuditDate(e.target.value)}
                className="border border-amber-300 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2.5 py-1 font-mono"
              />
            </label>
          </div>

          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Sheet #</th>
                    <th className="py-2.5 px-3">Worksheet Title</th>
                    <th className="py-2.5 px-3 text-center">Items</th>
                    <th className="py-2.5 px-3">Statutory Coverage</th>
                    <th className="py-2.5 px-3 text-center">Progress</th>
                    <th className="py-2.5 px-3 text-right">Open Sheet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {FIRM_AUDIT_WORKSHEET_INDEX.map((s) => {
                    const sheetKeyMap: Record<number, FirmChecklistSheetId> = {
                      1: 'sheet1_partnership',
                      2: 'sheet2_books',
                      3: 'sheet3_3cd',
                      4: 'sheet4_pnl',
                      5: 'sheet5_remuneration',
                      6: 'sheet6_tds',
                      7: 'sheet7_gst',
                      8: 'sheet8_disallowances',
                      9: 'sheet9_capital_bs',
                      10: 'sheet10_adv_tax',
                    };
                    const cKey = sheetKeyMap[s.no];
                    const prog = cKey ? checklistProgressBySheet[cKey] : null;
                    return (
                      <tr key={s.no} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                        <td className="py-2 px-3 font-mono font-bold">{s.no}</td>
                        <td className="py-2 px-3 font-bold text-[#0f2145] dark:text-[#f5d061]">{s.title}</td>
                        <td className="py-2 px-3 text-center font-mono tabular-nums">{s.itemCount}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{s.scope}</td>
                        <td className="py-2 px-3 text-center font-mono tabular-nums">
                          {prog ? `${prog.complied}/${prog.total}${prog.issues > 0 ? ` (${prog.issues} issue)` : ''}` : 'Calculator'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (cKey) {
                                setActiveChecklistSheet(cKey);
                                setSubTab('checklists');
                              } else if (s.no === 11) setSubTab('remuneration');
                              else if (s.no === 12) setSubTab('depreciation');
                              else if (s.no === 13) setSubTab('msme');
                              else if (s.no === 14) setSubTab('disclosures');
                              else if (s.no === 15) setSubTab('applicability');
                            }}
                            className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                          >
                            Open →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SHEETS 1–10: COMPLETE VERIFICATION CHECKLISTS */}
      {subTab === 'checklists' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
            {(
              [
                ['sheet1_partnership', '1. Partnership (12)'],
                ['sheet2_books', '2. Books (10)'],
                ['sheet3_3cd', '3. Form 3CD (44)'],
                ['sheet4_pnl', '4. P&L Heads (14)'],
                ['sheet5_remuneration', '5. Remun & Int (10)'],
                ['sheet6_tds', '6. TDS Compliance (18)'],
                ['sheet7_gst', '7. GST Recon (10)'],
                ['sheet8_disallowances', '8. Disallowances (16)'],
                ['sheet9_capital_bs', '9. Capital & BS (10)'],
                ['sheet10_adv_tax', '10. Advance Tax (8)'],
              ] as Array<[FirmChecklistSheetId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveChecklistSheet(id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap truncate ${
                  activeChecklistSheet === id
                    ? 'bg-[#881337] text-white'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeChecklistSheet === 'sheet3_3cd' && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                <strong>Reference PDF Audit Note:</strong> Sheet 3 contains 44 individual Form 3CD verification rows (PDF Index summary notes 48 items; Row 34 repeats Cl. 22 MSME alongside Cl. 22/26). All 44 statutory rows are preserved transparently.
              </span>
            </div>
          )}

          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Ref</th>
                    <th className="py-2.5 px-3">Statutory Verification Point</th>
                    <th className="py-2.5 px-3">Law / Clause</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Auditor Remarks (WP Ref)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {visibleChecklistRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="py-2 px-3 font-mono font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">{row.clauseRef}</td>
                      <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{row.particulars}</td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{row.statutoryRef}</td>
                      <td className="py-2 px-3">
                        <select
                          value={row.status}
                          onChange={(e) =>
                            setChecklistRows((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, status: e.target.value as FirmPdfStatus } : x))
                            )
                          }
                          className="border border-amber-300 bg-amber-50/70 text-[#174EA6] rounded px-2 py-1 font-bold text-xs"
                        >
                          <option value="">Select Status...</option>
                          <option value="☑ Complied">☑ Complied</option>
                          <option value="✘ Non-Complied">✘ Non-Complied</option>
                          <option value="P Partially Complied">P Partially Complied</option>
                          <option value="N/A">N/A</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          value={row.remarks}
                          onChange={(e) =>
                            setChecklistRows((prev) =>
                              prev.map((x) => (x.id === row.id ? { ...x, remarks: e.target.value } : x))
                            )
                          }
                          placeholder="WP ref / 3CD observation..."
                          className="w-full border border-amber-200 bg-amber-50/50 text-[#174EA6] font-semibold rounded px-2 py-1"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SHEET 11: 5-PARTNER SEC 40(b) REMUNERATION & 12% INTEREST */}
      {subTab === 'remuneration' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
              <h4 className="font-black text-[#0f2145] dark:text-[#f5d061] text-sm">
                Section A: Book Profit Computation (Expl. 3 to Sec 40(b))
              </h4>
              {(
                [
                  ['C6: Net Profit as per P&L Account', netProfitPerPnl, setNetProfitPerPnl],
                  ['C7: Add: Partner Remuneration Debited to P&L', addBackRemunerationDebited, setAddBackRemunerationDebited],
                  ['C8: Add: Excess Partner Interest (>12% / Unauth)', addBackInterestAbove12OrUnauth, setAddBackInterestAbove12OrUnauth],
                  ['C9: Add: Tax Provisions / Inadmissible Items', addBackTaxProvisionOrDisallowed, setAddBackTaxProvisionOrDisallowed],
                  ['C10a: Less: Income Taxable Under Other Heads (HP/CG/OS)', lessIncomeTaxableOtherHeads, setLessIncomeTaxableOtherHeads],
                  ['C10b: Less: Brought Forward Unabsorbed Depreciation', lessBroughtForwardDep, setLessBroughtForwardDep],
                ] as const
              ).map(([label, val, setter]) => (
                <label key={label} className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{label}</span>
                  <input
                    type="number"
                    value={val}
                    onChange={(e) => setter(Number(e.target.value) || 0)}
                    className="w-40 text-right font-mono tabular-nums font-bold border border-amber-300 bg-amber-50/70 text-[#174EA6] rounded px-2.5 py-1.5"
                  />
                </label>
              ))}
              <label className="inline-flex items-center gap-2 font-bold cursor-pointer pt-1">
                <input type="checkbox" checked={authorizedByDeed} onChange={(e) => setAuthorizedByDeed(e.target.checked)} />
                <span>Authorized by Partnership Deed (Sec 40(b)(i)–(ii))</span>
              </label>
              <div className="p-3 rounded-lg bg-amber-100/80 border border-amber-400 flex justify-between font-black text-amber-950 font-mono tabular-nums">
                <span className="font-sans">C11: Computed Book Profit (=C6+C7+C8+C9-C10)</span>
                <span>₹ {calc.bookProfit.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
              <h4 className="font-black text-[#881337] dark:text-[#f5d061] text-sm">
                Section B &amp; E: Finance Act 2024 Statutory Limits &amp; Disallowance Summary
              </h4>
              <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                <span>E15: Slab I — First ₹6,00,000 or Loss (MAX ₹3,00,000 or 90%)</span>
                <span className="font-mono font-bold tabular-nums">₹ {calc.slab1Limit.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                <span>E16: Slab II — Balance Book Profit &gt; ₹6,00,000 @ 60%</span>
                <span className="font-mono font-bold tabular-nums">₹ {calc.slab2Limit.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                <span>C17: Maximum Permissible Remuneration (=E15+E16)</span>
                <span className="font-mono font-black text-emerald-700 tabular-nums">₹ {calc.maxAllowableRemuneration.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                <span>C40 / C28: Excess Remuneration Disallowed (=MAX(0, D26-C17))</span>
                <span className="font-mono font-black text-rose-700 tabular-nums">₹ {calc.disallowedRemuneration.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                <span>C41 / H37: Excess Partner Interest Disallowed (&gt; 12% p.a.)</span>
                <span className="font-mono font-black text-rose-700 tabular-nums">₹ {calc.disallowedPartnerInterest.toLocaleString('en-IN')}</span>
              </div>
              <div className="p-3 rounded-lg bg-amber-100/80 border border-amber-400 flex justify-between font-black text-amber-950 font-mono tabular-nums">
                <span className="font-sans">C42: Total Sec 40(b) Disallowance (Clause 21(c))</span>
                <span>₹ {(calc.disallowedRemuneration + calc.disallowedPartnerInterest).toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          {/* Sections C & D: 5-Partner Remuneration & 12% Interest Table */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-black text-[#0f2145] dark:text-[#f5d061]">
              Sections C &amp; D: 5-Partner Remuneration &amp; 12% Capital Interest Register
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Partner Name</th>
                    <th className="py-2 px-2">Working?</th>
                    <th className="py-2 px-2 text-right">Eligible Capital Base (₹)</th>
                    <th className="py-2 px-2 text-right">Actual Interest Paid (₹)</th>
                    <th className="py-2 px-2 text-right">Allowable (12%)</th>
                    <th className="py-2 px-2 text-right">Excess Int. Disallowed</th>
                    <th className="py-2 px-2 text-right">Actual Remun. Paid (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {partnerTotals.rows.map((p, idx) => (
                    <tr key={p.id}>
                      <td className="py-1.5 px-3">
                        <input
                          value={p.partnerName}
                          onChange={(e) =>
                            setPartners((prev) => prev.map((x, i) => (i === idx ? { ...x, partnerName: e.target.value } : x)))
                          }
                          className="w-full border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={p.workingPartner}
                          onChange={(e) =>
                            setPartners((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, workingPartner: e.target.value as 'Yes' | 'No' } : x))
                            )
                          }
                          className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        >
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={p.eligibleCapitalBase}
                          onChange={(e) =>
                            setPartners((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, eligibleCapitalBase: Number(e.target.value) || 0 } : x))
                            )
                          }
                          className="w-28 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={p.actualInterestPaid}
                          onChange={(e) =>
                            setPartners((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, actualInterestPaid: Number(e.target.value) || 0 } : x))
                            )
                          }
                          className="w-28 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">₹ {p.allowableInterest.toLocaleString('en-IN')}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-rose-700 tabular-nums">
                        ₹ {p.disallowedInterest.toLocaleString('en-IN')}
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={p.actualRemunerationPaid}
                          onChange={(e) =>
                            setPartners((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, actualRemunerationPaid: Number(e.target.value) || 0 } : x))
                            )
                          }
                          className="w-28 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        />
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-amber-50 font-black">
                    <td colSpan={2} className="py-2 px-3">Total (5 Partners)</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {partnerTotals.totalCapitalBase.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {partnerTotals.totalInterestPaid.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">12% Cap</td>
                    <td className="py-2 px-2 text-right font-mono text-rose-700 tabular-nums">₹ {partnerTotals.totalInterestDisallowed.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">₹ {partnerTotals.totalRemunerationPaid.toLocaleString('en-IN')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SHEET 12: 9-ASSET-BLOCK SEC 32 + 3-ROW 32(1)(iia) */}
      {subTab === 'depreciation' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-black text-[#0f2145] dark:text-[#f5d061]">
                Sheet 12: 9-Block Sec 32 WDV Schedule (Put-to-Use &lt;180 Days Half-Rate Test)
              </span>
              <button
                type="button"
                onClick={() =>
                  setAssetBlocks((p) => [
                    ...p,
                    { id: `blk-${Date.now().toString(36)}`, blockName: 'Custom Asset Block', ratePct: 15, eligibleForAddlDep32iia: false, openingWdv: 0, additionsGt180Days: 0, additionsLt180Days: 0, deletions: 0 },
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
                    <th className="py-2 px-3">Asset Block (9 Reference Blocks)</th>
                    <th className="py-2 px-2 text-right">Rate %</th>
                    <th className="py-2 px-2 text-right">Opening WDV (₹)</th>
                    <th className="py-2 px-2 text-right">Add ≥180d (₹)</th>
                    <th className="py-2 px-2 text-right">Add &lt;180d (₹)</th>
                    <th className="py-2 px-2 text-right">Deletions (₹)</th>
                    <th className="py-2 px-2 text-right">Total Dep.</th>
                    <th className="py-2 px-2 text-right">Closing WDV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {calc.assetSchedule.map((b, idx) => (
                    <tr key={b.id}>
                      <td className="py-1.5 px-3 font-bold">{b.blockName}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{b.ratePct}%</td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={b.openingWdv}
                          onChange={(e) =>
                            setAssetBlocks((prev) => prev.map((x, i) => (i === idx ? { ...x, openingWdv: Number(e.target.value) || 0 } : x)))
                          }
                          className="w-24 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={b.additionsGt180Days}
                          onChange={(e) =>
                            setAssetBlocks((prev) => prev.map((x, i) => (i === idx ? { ...x, additionsGt180Days: Number(e.target.value) || 0 } : x)))
                          }
                          className="w-24 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={b.additionsLt180Days}
                          onChange={(e) =>
                            setAssetBlocks((prev) => prev.map((x, i) => (i === idx ? { ...x, additionsLt180Days: Number(e.target.value) || 0 } : x)))
                          }
                          className="w-24 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={b.deletions}
                          onChange={(e) =>
                            setAssetBlocks((prev) => prev.map((x, i) => (i === idx ? { ...x, deletions: Number(e.target.value) || 0 } : x)))
                          }
                          className="w-24 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-black text-[#881337] dark:text-[#f5d061] tabular-nums">
                        ₹ {b.totalDepreciation.toLocaleString('en-IN')}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold tabular-nums">₹ {b.closingWdv.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2.5 bg-amber-100/80 border-t border-amber-300 font-black flex justify-between font-mono tabular-nums text-amber-950">
              <span className="font-sans">Total Normal + Block Additional Depreciation (32(1)(iia) Row Table Total: ₹ {addlDepTotal.toLocaleString('en-IN')})</span>
              <span>₹ {(calc.totalSec32Depreciation + addlDepTotal).toLocaleString('en-IN')}</span>
            </div>
          </div>

          {/* 3-Row 20% Additional Depreciation Table */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 font-black text-[#0f2145] dark:text-[#f5d061]">
              Sec 32(1)(iia) Additional Depreciation (20% Mfg. Plant &amp; Machinery — 3-Row Schedule)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-900 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">New Plant &amp; Machinery Description</th>
                    <th className="py-2 px-2">32(1)(iia) Eligible?</th>
                    <th className="py-2 px-2 text-right">Actual Cost Added (₹)</th>
                    <th className="py-2 px-2">Put to Use &lt;180d?</th>
                    <th className="py-2 px-3 text-right">Additional Dep. (20% / 10%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {addlDepRows.map((r, idx) => {
                    const amt = r.eligible32iia === 'Yes' ? Math.round(r.actualCostAdded * (r.putToUseLt180Days === 'Yes' ? 0.1 : 0.2)) : 0;
                    return (
                      <tr key={r.id}>
                        <td className="py-1.5 px-3">
                          <input
                            value={r.assetDescription}
                            onChange={(e) =>
                              setAddlDepRows((prev) => prev.map((x, i) => (i === idx ? { ...x, assetDescription: e.target.value } : x)))
                            }
                            placeholder="Asset description..."
                            className="w-full border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={r.eligible32iia}
                            onChange={(e) =>
                              setAddlDepRows((prev) => prev.map((x, i) => (i === idx ? { ...x, eligible32iia: e.target.value as 'Yes' | 'No' } : x)))
                            }
                            className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                          >
                            <option value="No">No</option>
                            <option value="Yes">Yes</option>
                          </select>
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            value={r.actualCostAdded}
                            onChange={(e) =>
                              setAddlDepRows((prev) => prev.map((x, i) => (i === idx ? { ...x, actualCostAdded: Number(e.target.value) || 0 } : x)))
                            }
                            className="w-28 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={r.putToUseLt180Days}
                            onChange={(e) =>
                              setAddlDepRows((prev) => prev.map((x, i) => (i === idx ? { ...x, putToUseLt180Days: e.target.value as 'Yes' | 'No' } : x)))
                            }
                            className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                          >
                            <option value="No">No (20%)</option>
                            <option value="Yes">Yes (10%)</option>
                          </select>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold tabular-nums">₹ {amt.toLocaleString('en-IN')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SHEET 13: 10-ROW MSME SEC 43B(h) */}
      {subTab === 'msme' && (
        <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs text-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-black text-[#0f2145] dark:text-[#f5d061]">
                Sheet 13: Sec 43B(h) 10-Vendor MSME Overdue Tracker (15 / 45-Day Statutory Due Test)
              </div>
              <div className="text-[11px] text-slate-500">Applies strictly to Micro &amp; Small suppliers (Medium &amp; Non-MSME excluded).</div>
            </div>
            <button
              type="button"
              onClick={() =>
                setMsmeRows((p) => [
                  ...p,
                  { id: `msme_${Date.now().toString(36)}`, vendorName: '', msmeCategory: 'Micro', writtenAgreement: false, invoiceDate: '', dueDate: '', paymentDate: '', amount: 0, agreedCreditDays: 15 },
                ])
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-3">Vendor Name</th>
                  <th className="py-2 px-2">Category</th>
                  <th className="py-2 px-2">Invoice Date</th>
                  <th className="py-2 px-2">Agreed Days (≤45)</th>
                  <th className="py-2 px-2">Payment Date</th>
                  <th className="py-2 px-2 text-right">Amount (₹)</th>
                  <th className="py-2 px-2 text-right">43B(h) Disallowed</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {msmeRows.map((v, idx) => {
                  const analyzed = calc.msmeAnalyzed.find((a) => a.id === v.id);
                  return (
                    <tr key={v.id}>
                      <td className="py-1.5 px-3">
                        <input
                          value={v.vendorName}
                          onChange={(e) => setMsmeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, vendorName: e.target.value } : x)))}
                          placeholder={`Vendor ${idx + 1}...`}
                          className="w-40 border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={v.msmeCategory}
                          onChange={(e) =>
                            setMsmeRows((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, msmeCategory: e.target.value as FirmMsmeSheetRowInput['msmeCategory'] } : x))
                            )
                          }
                          className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        >
                          <option value="Micro">Micro</option>
                          <option value="Small">Small</option>
                          <option value="Medium">Medium</option>
                          <option value="Non-MSME">Non-MSME</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="date"
                          value={v.invoiceDate}
                          onChange={(e) => setMsmeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, invoiceDate: e.target.value } : x)))}
                          className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-mono font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          min={0}
                          max={45}
                          value={v.agreedCreditDays ?? 15}
                          onChange={(e) => {
                            const days = Math.max(0, Math.min(45, Number(e.target.value) || 0));
                            setMsmeRows((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, agreedCreditDays: days, writtenAgreement: days > 15 } : x))
                            );
                          }}
                          className="w-16 text-right font-mono border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="date"
                          value={v.paymentDate}
                          onChange={(e) => setMsmeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, paymentDate: e.target.value } : x)))}
                          className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-mono font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          value={v.amount}
                          onChange={(e) => setMsmeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) || 0 } : x)))}
                          className="w-24 text-right font-mono tabular-nums border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-1.5 py-1"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-black text-rose-700 dark:text-rose-400 tabular-nums">
                        ₹ {(analyzed?.disallowedAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {msmeRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setMsmeRows((p) => p.filter((x) => x.id !== v.id))}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-amber-100/80 border-t border-amber-300 font-black flex justify-between font-mono tabular-nums text-amber-950">
            <span className="font-sans">Total Sec 43B(h) Disallowance (Clause 22 / 26):</span>
            <span>₹ {calc.total43bhDisallowance.toLocaleString('en-IN')}</span>
          </div>
        </div>
      )}

      {/* SHEET 14: DISCLOSURES (SEC A–E) + TAX SUMMARY (SEC F) */}
      {subTab === 'disclosures' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-white dark:bg-[#0c182e] border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Taxable Firm Income</div>
              <div className="text-xl font-black text-[#0f2145] dark:text-white font-mono tabular-nums mt-1">
                ₹ {calc.taxableFirmIncome.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#0c182e] border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Flat Income Tax (30%)</div>
              <div className="text-xl font-black font-mono tabular-nums mt-1">₹ {calc.firmBasicTax30.toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#0c182e] border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Surcharge (12% &gt; ₹1Cr) + 4% Cess</div>
              <div className="text-xl font-black font-mono tabular-nums mt-1">
                ₹ {(calc.firmSurcharge12 + calc.firmCess4).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-amber-100 border-2 border-amber-400 text-amber-950">
              <div className="font-bold">Sec F: Total Firm Tax Payable</div>
              <div className="text-xl font-black font-mono tabular-nums mt-1">₹ {calc.firmTotalTax.toLocaleString('en-IN')}</div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Section (A–E)</th>
                    <th className="py-2 px-3">Statutory Audit Disclosure Particular</th>
                    <th className="py-2 px-2">Confirmed</th>
                    <th className="py-2 px-3">Amount / Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {disclosures.map((d, idx) => (
                    <tr key={d.id}>
                      <td className="py-1.5 px-3 font-bold text-[#0f2145] dark:text-[#f5d061] whitespace-nowrap">{d.section}</td>
                      <td className="py-1.5 px-3">{d.particular}</td>
                      <td className="py-1.5 px-2">
                        <select
                          value={d.status}
                          onChange={(e) =>
                            setDisclosures((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, status: e.target.value as FirmDisclosureRow['status'] } : x))
                            )
                          }
                          className="border border-amber-200 bg-amber-50/70 text-[#174EA6] font-bold rounded px-2 py-1"
                        >
                          <option value="">Select...</option>
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                          <option value="N/A">N/A</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          value={d.amountOrDetail}
                          onChange={(e) =>
                            setDisclosures((prev) => prev.map((x, i) => (i === idx ? { ...x, amountOrDetail: e.target.value } : x)))
                          }
                          placeholder="Enter detail / UDIN / remark..."
                          className="w-full border border-amber-200 bg-amber-50/70 text-[#174EA6] font-semibold rounded px-2 py-1"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SHEET 15: SEC 44AB & 44AD APPLICABILITY */}
      {subTab === 'applicability' && (
        <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1">
              <span className="font-bold">Gross Turnover / Receipts (₹)</span>
              <input
                type="number"
                value={turnover}
                onChange={(e) => setTurnover(Math.max(0, Number(e.target.value) || 0))}
                className="border border-amber-300 bg-amber-50/70 text-[#174EA6] rounded px-3 py-2 font-mono tabular-nums font-bold"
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
                className="border border-amber-300 bg-amber-50/70 text-[#174EA6] rounded px-3 py-2 font-mono tabular-nums font-bold"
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
                className="border border-amber-300 bg-amber-50/70 text-[#174EA6] rounded px-3 py-2 font-mono tabular-nums font-bold"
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
          <div className="p-4 rounded-xl border-2 border-amber-400 bg-amber-100/70 flex flex-wrap items-center justify-between gap-4 text-amber-950">
            <div className="space-y-1">
              <div className="font-black text-sm flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                {calc.sec44abRequired
                  ? 'TAX AUDIT MANDATORY (Form 3CB-3CD Applicable)'
                  : 'TAX AUDIT NOT REQUIRED (Below Applicable Threshold)'}
              </div>
              <div>
                44AB Limit: ₹{(calc.auditLimit44AB / 1_00_00_000).toFixed(0)} Cr ({calc.qualifies10CrProviso ? '5% Cash Proviso Met' : 'Standard ₹1 Cr Limit'}) · 44AD Presumptive Profit (6%/8%): ₹ {calc.presumptiveProfit44AD.toLocaleString('en-IN')} · Effective Tax Rate:{' '}
                <strong className="font-mono">{calc.taxableFirmIncome > 0 ? ((calc.firmTotalTax / calc.taxableFirmIncome) * 100).toFixed(2) : '0.00'}%</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FORMULA REGISTER */}
      {subTab === 'formulas' && (
        <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs text-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-black text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
            <Calculator className="w-4 h-4" />
            <span>Formula Register &amp; Reference PDF Verification Notes (Pages 23–31)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-900 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-3">Worksheet</th>
                  <th className="py-2 px-2">Cell</th>
                  <th className="py-2 px-3">Metric</th>
                  <th className="py-2 px-3">Exact Excel Formula</th>
                  <th className="py-2 px-3">Methodology &amp; Audit Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {FIRM_AUDIT_FORMULA_REGISTER.map((f, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 font-bold whitespace-nowrap">{f.sheet}</td>
                    <td className="py-2 px-2 font-mono">{f.cellRef}</td>
                    <td className="py-2 px-3 font-semibold">{f.description}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#0f2145] dark:text-[#f5d061]">{f.formula}</td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{f.methodNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
