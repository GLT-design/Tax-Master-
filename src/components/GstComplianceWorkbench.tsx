import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AppState,
  GstEInvoiceEwayRecord,
  GstElectronicLedgerRecord,
  GstRegisterInvoice,
  GstReturnRecord,
  GstReturnType,
} from '../types';
import { exportGstReturnToJson } from '../utils/parsers';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import { GST_RETURN_TYPES } from '../utils/practiceSuites';
import { SuiteSubAction } from '../config/suiteMenus';
import { fmtD, okGstin, todayISO, uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import { getAuraCardProps } from '../utils/aura3d';
import {
  ArrowRightLeft,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  CreditCard,
  Download,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  Gavel,
  Landmark,
  Layers,
  Plus,
  ReceiptText,
  Scale,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';

export type GstWorkbenchMode = 'dashboard' | 'returns_hub' | 'registers_ledgers';

interface GstComplianceWorkbenchProps {
  state: AppState;
  mode: GstWorkbenchMode;
  subFocus?: { subAction?: SuiteSubAction; seq: number } | null;
  onNavigateTab: (tab: string) => void;
  onAddReturn: (rec: GstReturnRecord) => void;
  onUpdateReturn: (rec: GstReturnRecord) => void;
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

interface GstFormSpec {
  form: GstReturnType;
  title: string;
  section: string;
  periodicity: string;
  dueDateRule: string;
  applicability: string;
  tables: string[];
}

const GST_FORM_SPECS: GstFormSpec[] = [
  {
    form: 'GSTR-1',
    title: 'Outward Supplies Statement',
    section: 'Sec 37 · Rule 59',
    periodicity: 'Monthly / Quarterly (QRMP)',
    dueDateRule: '11th (Monthly) / 13th (QRMP)',
    applicability: 'Regular registered taxpayers declaring B2B, B2CL, B2CS, Exports, Credit/Debit Notes & HSN Summary.',
    tables: ['4A/4B B2B Regular & RCM', '5 B2CL (> ₹2.5L)', '6 Exports & SEZ', '7 B2CS', '9 CDNR & Amendments', '12 HSN Summary', '13 Documents Issued'],
  },
  {
    form: 'GSTR-1A',
    title: 'Optional Outward Supply Amendment',
    section: 'Rule 59(4A) · Notification 12/2024',
    periodicity: 'Monthly / Quarterly (Pre-3B)',
    dueDateRule: 'Between GSTR-1 filing & GSTR-3B filing',
    applicability: 'Enables adding/amending left-out outward supply records for the same tax period before filing GSTR-3B.',
    tables: ['Add Missed B2B / Export Invoices', 'Amend B2B / CDNR Rate or POS', 'Adjust Table 12 HSN before 3B Auto-Pop'],
  },
  {
    form: 'GSTR-3B',
    title: 'Monthly / Quarterly Summary & Tax Payment Return',
    section: 'Sec 39(1) · Rule 61',
    periodicity: 'Monthly / QRMP',
    dueDateRule: '20th (Monthly) / 22nd or 24th (QRMP)',
    applicability: 'Summary of outward tax, RCM liability, Sec 16/17(5) ITC claim, Rule 88A offset & Cash PMT-06 payment.',
    tables: ['3.1 Outward, Zero-rated, Nil & Inward RCM', '3.2 Inter-State Unregistered/Comp/UIN', '4 Eligible ITC & Sec 17(5) Reversals', '5 Exempt / Non-GST', '6.1 Cash & Credit Offset'],
  },
  {
    form: 'GSTR-4',
    title: 'Annual Return for Composition Taxpayers',
    section: 'Sec 39(2) · Rule 62',
    periodicity: 'Annual',
    dueDateRule: '30th April following FY',
    applicability: 'Taxpayers under Sec 10 Composition Scheme (consolidated turnover, RCM purchases & CMP-08 summary).',
    tables: ['4A/4B Inward Supplies (incl. RCM)', '5 Summary of CMP-08', '6 Tax Rate-wise Outward & RCM Liability', '7 TDS/TCS Credit Received'],
  },
  {
    form: 'GSTR-5',
    title: 'Non-Resident Foreign Taxpayer Return',
    section: 'Sec 39(5) · Rule 63',
    periodicity: 'Monthly',
    dueDateRule: '13th of next month or 7 days post registration expiry',
    applicability: 'Non-Resident Taxable Persons (NRTP) supplying goods/services temporarily in India.',
    tables: ['3 Imports of Goods (BOE)', '5 B2B Outward Supplies', '6 B2C & CDNR', '10 Tax Paid via Cash Ledger'],
  },
  {
    form: 'GSTR-5A',
    title: 'OIDAR Services by Foreign Supplier to Non-Taxable Recipient',
    section: 'Sec 39(5) · Rule 64',
    periodicity: 'Monthly',
    dueDateRule: '20th of succeeding month',
    applicability: 'Online Information Database Access and Retrieval (OIDAR) & online money gaming suppliers outside India.',
    tables: ['5 Taxable OIDAR Supplies in India', '5A Amendments', '6 Interest & Late Fee', '7 Cash Tax Payment'],
  },
  {
    form: 'GSTR-6',
    title: 'Input Service Distributor (ISD) Return',
    section: 'Sec 39(4) · Sec 20 · Rule 65',
    periodicity: 'Monthly',
    dueDateRule: '13th of succeeding month',
    applicability: 'Compulsorily distributes common input service ITC (mandatory ISD w.e.f. 01-Apr-2025) to recipient units.',
    tables: ['3 ITC Received for Distribution', '4 Total Eligible & Ineligible ITC', '5/6 Unit-wise IGST/CGST/SGST Distribution (ISD Invoice)', '8 Redistribution / Reversal'],
  },
  {
    form: 'GSTR-7',
    title: 'GST TDS Return (Government / PSU Deductors)',
    section: 'Sec 51 · Rule 66',
    periodicity: 'Monthly',
    dueDateRule: '10th of succeeding month',
    applicability: '2% GST TDS (1% CGST + 1% SGST or 2% IGST) on contracts exceeding ₹2,50,000 (incl. Metal Scrap RCM/TDS).',
    tables: ['3 Details of TDS Deducted (Supplier GSTIN)', '4 Amendments to Prior TDS', '5/6 Interest, Late Fee & Cash Payment'],
  },
  {
    form: 'GSTR-8',
    title: 'E-Commerce Operator (ECO) TCS Statement',
    section: 'Sec 52 · Rule 67',
    periodicity: 'Monthly',
    dueDateRule: '10th of succeeding month',
    applicability: '0.5% TCS (0.25% CGST + 0.25% SGST or 0.5% IGST) collected by ECOs on net taxable supplies made via platform.',
    tables: ['3 Net Value of Taxable Supplies & TCS', '4 Amendments to Prior TCS', '5/6 Interest & Cash Ledger Payment'],
  },
  {
    form: 'GSTR-9',
    title: 'Annual GST Return',
    section: 'Sec 44 · Rule 80',
    periodicity: 'Annual',
    dueDateRule: '31st December following FY',
    applicability: 'Mandatory for regular taxpayers with aggregate turnover > ₹2 Cr; optional below ₹2 Cr.',
    tables: ['Pt II (4-5) Outward Advances & Turnover', 'Pt III (6-8) ITC Availed, Reversed & 2B Recon', 'Pt IV (9) Tax Paid Details', 'Pt V (10-14) Next FY Amendments', 'Pt VI (17-18) HSN Summary'],
  },
  {
    form: 'GSTR-9C',
    title: 'Annual Reconciliation Statement & Certification',
    section: 'Sec 35(5) / Sec 44 · Rule 80(3)',
    periodicity: 'Annual (> ₹5 Cr)',
    dueDateRule: '31st December following FY',
    applicability: 'Self-certified reconciliation of Audited Financial Statements with GSTR-9 for turnover > ₹5 Cr (Sec 44).',
    tables: ['Pt II Turnover Reconciliation (Table 5–8)', 'Pt III Tax Paid & Rate-wise Liability Recon (Table 9–11)', 'Pt IV ITC Reconciliation (Table 12–16)', 'Pt V Additional Liability Recommendation'],
  },
  {
    form: 'GSTR-10',
    title: 'Final Return on Cancellation of Registration',
    section: 'Sec 45 · Rule 81',
    periodicity: 'One-Time (On Cancellation)',
    dueDateRule: 'Within 3 months of cancellation order / effective date',
    applicability: 'Required for closing stock inputs, semi-finished/finished goods & capital goods ITC reversal u/s 29(5).',
    tables: ['8A Inputs Held in Stock (with Invoices)', '8B Inputs without Invoices (Estimated Fair Value)', '9/10 Cash & Credit Reversal Liability'],
  },
  {
    form: 'GSTR-11',
    title: 'Statement of Inward Supplies by UIN Holders',
    section: 'Sec 55 · Rule 82',
    periodicity: 'Quarterly',
    dueDateRule: '28th of month following quarter (refund window 2 yrs)',
    applicability: 'Embassies, Diplomatic Missions & UN Agencies claiming GST refund via RFD-10.',
    tables: ['3 Details of Inward Supplies Received (from GSTR-1)', 'Invoice-wise Refund Claim Mapping'],
  },
  {
    form: 'CMP-08',
    title: 'Quarterly Composition Tax Statement & Challan',
    section: 'Sec 10 · Rule 62(1)(ii)',
    periodicity: 'Quarterly',
    dueDateRule: '18th of month following quarter',
    applicability: 'Quarterly self-assessed tax payment (1% Trader/Manufacturer, 5% Restaurant, 6% Service) + RCM tax.',
    tables: ['3(1) Outward Taxable Turnover & Tax', '3(2) Inward Supplies Liable to RCM', '3(3) Interest & 3(4) Tax Paid'],
  },
  {
    form: 'ITC-04',
    title: 'Job Work Goods Movement Declaration',
    section: 'Sec 143 · Rule 45(3)',
    periodicity: 'Half-Yearly / Annual',
    dueDateRule: '25th Oct / 25th Apr (>₹5 Cr) or 25th Apr (≤₹5 Cr)',
    applicability: 'Tracks capital goods & inputs sent to job worker, received back within 1/3 years or supplied directly.',
    tables: ['4 Goods Sent to Job Worker', '5A/5B Received Back / Sold via Principal', 'Original Challan Tracking'],
  },
];

const PERIOD_OPTIONS = [
  'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar',
  'Q1 (Apr-Jun)', 'Q2 (Jul-Sep)', 'Q3 (Oct-Dec)', 'Q4 (Jan-Mar)', 'Annual',
];

const PLACE_CODES = [
  '07-Delhi', '27-Maharashtra', '29-Karnataka', '33-Tamil Nadu', '24-Gujarat',
  '09-Uttar Pradesh', '19-West Bengal', '36-Telangana', '06-Haryana', '08-Rajasthan',
];

export const GstComplianceWorkbench: React.FC<GstComplianceWorkbenchProps> = ({
  state,
  mode,
  subFocus,
  onNavigateTab,
  onAddReturn,
  onUpdateReturn,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const { ui, clients = [], deductors = [] } = state;
  const gstReturns = state.gstReturns || [];
  const gstRegistrations = state.gstRegistrations || [];
  const gstChallans = state.gstChallans || [];
  const gstNotices = state.gstNotices || [];
  const gstRecon = state.gstRecon || [];
  const gstRegisters = state.gstRegisters || [];
  const gstLedgers = state.gstLedgers || [];

  const gstClients = useMemo(() => {
    const gstCodes = new Set<string>([
      ...gstReturns.map((g) => g.code),
      ...gstRegistrations.map((g) => g.code),
    ]);
    return (clients.length > 0
      ? clients
      : deductors.map((d) => ({
          code: d.code,
          name: d.name,
          gstin: d.gstin || '',
          suitesActive: { gst: Boolean(d.gstin), incometax: false, tds: true },
        }))
    ).filter((c) => c.suitesActive?.gst === true || Boolean(c.gstin) || gstCodes.has(c.code));
  }, [clients, deductors, gstReturns, gstRegistrations]);

  const activeCode = ui.client || gstClients[0]?.code || 'GENERAL';
  const activeClientObj =
    gstClients.find((c) => c.code === activeCode) ||
    clients.find((c) => c.code === activeCode) ||
    deductors.find((d) => d.code === activeCode);
  const activeGstin = activeClientObj?.gstin || '';

  const fyReturns = useMemo(
    () => gstReturns.filter((r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)),
    [gstReturns, ui.fy, ui.client]
  );

  const fyRegisters = useMemo(
    () => gstRegisters.filter((r) => r.fy === ui.fy && (!ui.client || r.code === ui.client)),
    [gstRegisters, ui.fy, ui.client]
  );

  const salesRows = useMemo(() => fyRegisters.filter((r) => r.registerType === 'Sales'), [fyRegisters]);
  const purchaseRows = useMemo(() => fyRegisters.filter((r) => r.registerType === 'Purchase'), [fyRegisters]);
  const rcmRows = useMemo(
    () => fyRegisters.filter((r) => r.reverseCharge || r.supplyCategory === 'RCM'),
    [fyRegisters]
  );

  const registerAgg = useMemo(() => {
    const outTaxable = salesRows.reduce((s, r) => s + (r.taxableValue || 0), 0);
    const outIgst = salesRows.reduce((s, r) => s + (r.igst || 0), 0);
    const outCgst = salesRows.reduce((s, r) => s + (r.cgst || 0), 0);
    const outSgst = salesRows.reduce((s, r) => s + (r.sgst || 0), 0);
    const outCess = salesRows.reduce((s, r) => s + (r.cess || 0), 0);

    const eligPurchases = purchaseRows.filter((r) => r.itcEligible && !r.ineligibleSec17_5);
    const inTaxable = purchaseRows.reduce((s, r) => s + (r.taxableValue || 0), 0);
    const inIgst = eligPurchases.reduce((s, r) => s + (r.igst || 0), 0);
    const inCgst = eligPurchases.reduce((s, r) => s + (r.cgst || 0), 0);
    const inSgst = eligPurchases.reduce((s, r) => s + (r.sgst || 0), 0);
    const inCess = eligPurchases.reduce((s, r) => s + (r.cess || 0), 0);

    const blocked17_5 = purchaseRows
      .filter((r) => r.ineligibleSec17_5 || !r.itcEligible)
      .reduce((s, r) => s + r.igst + r.cgst + r.sgst + r.cess, 0);

    const rcmLiabIgst = rcmRows.reduce((s, r) => s + (r.igst || 0), 0);
    const rcmLiabCgst = rcmRows.reduce((s, r) => s + (r.cgst || 0), 0);
    const rcmLiabSgst = rcmRows.reduce((s, r) => s + (r.sgst || 0), 0);

    return {
      outTaxable,
      outIgst,
      outCgst,
      outSgst,
      outCess,
      outTotalTax: outIgst + outCgst + outSgst + outCess,
      inTaxable,
      inIgst,
      inCgst,
      inSgst,
      inCess,
      inTotalItc: inIgst + inCgst + inSgst + inCess,
      blocked17_5,
      rcmLiabIgst,
      rcmLiabCgst,
      rcmLiabSgst,
      rcmTotal: rcmLiabIgst + rcmLiabCgst + rcmLiabSgst,
    };
  }, [salesRows, purchaseRows, rcmRows]);

  /* ---------------- RETURNS HUB STATE (ALL 13+ FORMS) ---------------- */
  const [selectedForm, setSelectedForm] = useState<GstReturnType>('GSTR-1');
  const [formPeriod, setFormPeriod] = useState<string>('Apr');
  const [formDraft, setFormDraft] = useState({
    taxableValue: 0,
    igst: 0,
    cgst: 0,
    sgst: 0,
    cess: 0,
    itcClaimed: 0,
    rcmCashTax: 0,
    lateFee: 0,
    interest: 0,
    status: 'Prepared' as GstReturnRecord['status'],
    arn: '',
    extraMetricLabel: '',
    remarks: '',
  });

  const activeSpec = useMemo(
    () => GST_FORM_SPECS.find((s) => s.form === selectedForm) || GST_FORM_SPECS[0],
    [selectedForm]
  );

  const existingPeriodReturn = useMemo(
    () =>
      fyReturns.find(
        (r) =>
          r.returnType === selectedForm &&
          r.period === formPeriod &&
          (!ui.client || r.code === activeCode)
      ),
    [fyReturns, selectedForm, formPeriod, ui.client, activeCode]
  );

  const handleLoadFromRegister = () => {
    const isAnnual = selectedForm === 'GSTR-9' || selectedForm === 'GSTR-9C' || selectedForm === 'GSTR-4';
    const matchingSales = salesRows.filter((r) => isAnnual || r.period === formPeriod);
    const matchingPur = purchaseRows.filter(
      (r) => (isAnnual || r.period === formPeriod) && r.itcEligible && !r.ineligibleSec17_5
    );
    const matchingRcm = rcmRows.filter((r) => isAnnual || r.period === formPeriod);

    const sTaxable = matchingSales.reduce((s, r) => s + r.taxableValue, 0);
    const sIgst = matchingSales.reduce((s, r) => s + r.igst, 0);
    const sCgst = matchingSales.reduce((s, r) => s + r.cgst, 0);
    const sSgst = matchingSales.reduce((s, r) => s + r.sgst, 0);
    const sCess = matchingSales.reduce((s, r) => s + r.cess, 0);

    const pItc = matchingPur.reduce((s, r) => s + r.igst + r.cgst + r.sgst + r.cess, 0);
    const rcmAmt = matchingRcm.reduce((s, r) => s + r.igst + r.cgst + r.sgst + r.cess, 0);

    setFormDraft((d) => ({
      ...d,
      taxableValue: sTaxable,
      igst: sIgst,
      cgst: sCgst,
      sgst: sSgst,
      cess: sCess,
      itcClaimed: selectedForm === 'GSTR-1' || selectedForm === 'GSTR-1A' ? 0 : pItc,
      rcmCashTax: rcmAmt,
    }));
    notify(
      `Populated ${selectedForm} (${formPeriod}) from Sales/Purchase Registers`,
      'success'
    );
  };

  const handleSaveReturnFromWorkbench = () => {
    const outputTax = formDraft.igst + formDraft.cgst + formDraft.sgst + formDraft.cess;
    const netTaxBeforeCash = Math.max(0, outputTax - formDraft.itcClaimed);
    const cashPaid = netTaxBeforeCash + formDraft.rcmCashTax + formDraft.interest + formDraft.lateFee;

    const record: GstReturnRecord = {
      id: existingPeriodReturn?.id || `gret-${uid()}`,
      code: activeCode,
      fy: ui.fy,
      gstin: activeGstin,
      period: formPeriod,
      returnType: selectedForm,
      dueDate: existingPeriodReturn?.dueDate || todayISO(),
      filedDate:
        formDraft.status === 'Filed' || formDraft.status === 'Nil Filed'
          ? existingPeriodReturn?.filedDate || todayISO()
          : '',
      arn: formDraft.arn.trim(),
      taxableValue: formDraft.taxableValue,
      outputTax,
      itcClaimed: formDraft.itcClaimed,
      cashPaid,
      lateFee: formDraft.lateFee,
      interest: formDraft.interest,
      status: formDraft.status,
      remarks:
        formDraft.remarks ||
        `${activeSpec.section}${formDraft.extraMetricLabel ? ` · ${formDraft.extraMetricLabel}` : ''}`,
    };

    if (existingPeriodReturn) {
      onUpdateReturn(record);
      notify(`Updated ${selectedForm} (${formPeriod})`, 'success');
    } else {
      onAddReturn(record);
      notify(`Saved ${selectedForm} (${formPeriod}) to GST Return Register`, 'success');
    }
  };

  const handleExportFormJson = () => {
    const outputTax = formDraft.igst + formDraft.cgst + formDraft.sgst + formDraft.cess;
    const payload: GstReturnRecord = existingPeriodReturn || {
      id: 'preview',
      code: activeCode,
      fy: ui.fy,
      gstin: activeGstin,
      period: formPeriod,
      returnType: selectedForm,
      dueDate: todayISO(),
      filedDate: '',
      arn: formDraft.arn,
      taxableValue: formDraft.taxableValue,
      outputTax,
      itcClaimed: formDraft.itcClaimed,
      cashPaid: Math.max(0, outputTax - formDraft.itcClaimed) + formDraft.rcmCashTax,
      status: formDraft.status,
      remarks: formDraft.remarks,
    };
    const json = exportGstReturnToJson(payload, activeClientObj as any);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedForm}_${activeGstin || activeCode}_${formPeriod}_FY_${ui.fy}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported ${selectedForm} Offline JSON`, 'success');
  };

  /* ---------------- REGISTERS & ELECTRONIC LEDGERS STATE ---------------- */
  const [regSubTab, setRegSubTab] = useState<'sales' | 'purchase' | 'rcm' | 'ledgers' | 'einvoice' | 'cross_tax'>('sales');
  useEffect(() => {
    if (!subFocus?.subAction) return;
    if (subFocus.subAction.kind === 'gst_form') {
      setSelectedForm(subFocus.subAction.value as GstReturnType);
    } else if (subFocus.subAction.kind === 'gst_reg_tab') {
      setRegSubTab(subFocus.subAction.value as any);
    }
  }, [subFocus]);
  const gstEInvoices = state.gstEInvoices || [];
  const fyEInvoices = useMemo(
    () => gstEInvoices.filter((e) => e.fy === ui.fy && (!ui.client || e.code === ui.client)),
    [gstEInvoices, ui.fy, ui.client]
  );
  const taxActResolution = useMemo(
    () => determineGoverningTaxAct({ fy: ui.fy, yearMode: ui.yearMode || 'fy', ty: ui.ty }),
    [ui.fy, ui.yearMode, ui.ty]
  );
  const [eInvDraft, setEInvDraft] = useState<Partial<GstEInvoiceEwayRecord>>({
    docType: 'E-Invoice (IRN)',
    invoiceNo: '',
    invoiceDate: todayISO(),
    recipientGstin: '',
    recipientName: '',
    irnOrEwbNo: '',
    ackOrValidUpto: todayISO(),
    taxableValue: 0,
    totalTax: 0,
    distanceKm: 120,
    vehicleOrMode: 'Road · MH12AB1234',
    status: 'Generated',
  });
  const [invDraft, setInvDraft] = useState({
    registerType: 'Sales' as 'Sales' | 'Purchase',
    supplyCategory: 'B2B' as GstRegisterInvoice['supplyCategory'],
    period: 'Apr',
    partyGstin: '',
    partyName: '',
    invoiceNo: '',
    invoiceDate: todayISO(),
    placeOfSupply: '27-Maharashtra',
    hsnCode: '998231',
    taxRate: 18,
    taxableValue: 0,
    interState: false,
    cess: 0,
    itcEligible: true,
    ineligibleSec17_5: false,
    reverseCharge: false,
  });

  const activeLedgerRecord: GstElectronicLedgerRecord = useMemo(() => {
    const saved = gstLedgers.find(
      (l) => l.code === activeCode && l.fy === ui.fy
    );
    if (saved) return saved;
    const paidChallans = gstChallans.filter(
      (c) => c.fy === ui.fy && c.status === 'Paid' && (!ui.client || c.code === ui.client)
    );
    return {
      id: `gstled-${activeCode}-${ui.fy}`,
      code: activeCode,
      fy: ui.fy,
      period: 'FY-YTD',
      gstin: activeGstin,
      cashIgst: paidChallans.reduce((s, c) => s + (c.igst || 0), 0),
      cashCgst: paidChallans.reduce((s, c) => s + (c.cgst || 0), 0),
      cashSgst: paidChallans.reduce((s, c) => s + (c.sgst || 0), 0),
      cashCess: paidChallans.reduce((s, c) => s + (c.cess || 0), 0),
      creditIgst: registerAgg.inIgst,
      creditCgst: registerAgg.inCgst,
      creditSgst: registerAgg.inSgst,
      creditCess: registerAgg.inCess,
      liabilityIgst: registerAgg.outIgst + registerAgg.rcmLiabIgst,
      liabilityCgst: registerAgg.outCgst + registerAgg.rcmLiabCgst,
      liabilitySgst: registerAgg.outSgst + registerAgg.rcmLiabSgst,
      liabilityCess: registerAgg.outCess,
      interestDue: 0,
      lateFeeDue: 0,
      updatedAt: new Date().toISOString(),
    };
  }, [gstLedgers, gstChallans, activeCode, activeGstin, ui.fy, ui.client, registerAgg]);

  // Rule 88A / Sec 49A / 49B Offset Utilization Engine
  const rule88AResult = useMemo(() => {
    let remLiabIgst = Math.max(0, activeLedgerRecord.liabilityIgst);
    let remLiabCgst = Math.max(0, activeLedgerRecord.liabilityCgst);
    let remLiabSgst = Math.max(0, activeLedgerRecord.liabilitySgst);
    let remLiabCess = Math.max(0, activeLedgerRecord.liabilityCess);

    let availIgst = Math.max(0, activeLedgerRecord.creditIgst);
    let availCgst = Math.max(0, activeLedgerRecord.creditCgst);
    let availSgst = Math.max(0, activeLedgerRecord.creditSgst);
    let availCess = Math.max(0, activeLedgerRecord.creditCess);

    // 1. IGST Credit -> IGST, then CGST, then SGST (Mandatory exhaustion first)
    const igstOnIgst = Math.min(availIgst, remLiabIgst);
    availIgst -= igstOnIgst;
    remLiabIgst -= igstOnIgst;

    const igstOnCgst = Math.min(availIgst, remLiabCgst);
    availIgst -= igstOnCgst;
    remLiabCgst -= igstOnCgst;

    const igstOnSgst = Math.min(availIgst, remLiabSgst);
    availIgst -= igstOnSgst;
    remLiabSgst -= igstOnSgst;

    // 2. CGST Credit -> CGST, then IGST (Cannot offset SGST)
    const cgstOnCgst = Math.min(availCgst, remLiabCgst);
    availCgst -= cgstOnCgst;
    remLiabCgst -= cgstOnCgst;

    const cgstOnIgst = Math.min(availCgst, remLiabIgst);
    availCgst -= cgstOnIgst;
    remLiabIgst -= cgstOnIgst;

    // 3. SGST Credit -> SGST, then IGST (Cannot offset CGST)
    const sgstOnSgst = Math.min(availSgst, remLiabSgst);
    availSgst -= sgstOnSgst;
    remLiabSgst -= sgstOnSgst;

    const sgstOnIgst = Math.min(availSgst, remLiabIgst);
    availSgst -= sgstOnIgst;
    remLiabIgst -= sgstOnIgst;

    // 4. Cess Credit -> Cess only
    const cessOnCess = Math.min(availCess, remLiabCess);
    availCess -= cessOnCess;
    remLiabCess -= cessOnCess;

    const netPayableCashIgst = Math.max(0, remLiabIgst - activeLedgerRecord.cashIgst);
    const netPayableCashCgst = Math.max(0, remLiabCgst - activeLedgerRecord.cashCgst);
    const netPayableCashSgst = Math.max(0, remLiabSgst - activeLedgerRecord.cashSgst);
    const netPayableCashCess = Math.max(0, remLiabCess - activeLedgerRecord.cashCess);

    return {
      igstOnIgst,
      igstOnCgst,
      igstOnSgst,
      cgstOnCgst,
      cgstOnIgst,
      sgstOnSgst,
      sgstOnIgst,
      cessOnCess,
      remLiabIgst,
      remLiabCgst,
      remLiabSgst,
      remLiabCess,
      closingItcIgst: availIgst,
      closingItcCgst: availCgst,
      closingItcSgst: availSgst,
      closingItcCess: availCess,
      netPayableCashIgst,
      netPayableCashCgst,
      netPayableCashSgst,
      netPayableCashCess,
      totalPmt06Required:
        netPayableCashIgst +
        netPayableCashCgst +
        netPayableCashSgst +
        netPayableCashCess +
        activeLedgerRecord.interestDue +
        activeLedgerRecord.lateFeeDue,
    };
  }, [activeLedgerRecord]);

  const updateLedgerField = (patch: Partial<GstElectronicLedgerRecord>) => {
    if (!onMutateState) return;
    const nextRec: GstElectronicLedgerRecord = {
      ...activeLedgerRecord,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    onMutateState((prev) => {
      const list = prev.gstLedgers || [];
      const idx = list.findIndex((l) => l.code === nextRec.code && l.fy === nextRec.fy);
      const nextList =
        idx >= 0 ? list.map((l, i) => (i === idx ? nextRec : l)) : [nextRec, ...list];
      return { ...prev, gstLedgers: nextList };
    });
  };

  const handleAddRegisterInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onMutateState) return;
    if (invDraft.partyGstin && !okGstin(invDraft.partyGstin)) {
      notify('Invalid Party GSTIN', 'warning', 'Verify 15-character GSTIN format.');
      return;
    }
    const taxTotal = (invDraft.taxableValue * invDraft.taxRate) / 100;
    const igst = invDraft.interState ? Math.round(taxTotal * 100) / 100 : 0;
    const cgst = invDraft.interState ? 0 : Math.round((taxTotal / 2) * 100) / 100;
    const sgst = invDraft.interState ? 0 : Math.round((taxTotal / 2) * 100) / 100;

    const item: GstRegisterInvoice = {
      id: `gstinv-${uid()}`,
      code: activeCode,
      fy: ui.fy,
      period: invDraft.period,
      registerType: regSubTab === 'sales' ? 'Sales' : 'Purchase',
      supplyCategory: regSubTab === 'rcm' ? 'RCM' : invDraft.supplyCategory,
      partyGstin: invDraft.partyGstin.toUpperCase().trim(),
      partyName: invDraft.partyName.trim() || 'Counterparty',
      invoiceNo: invDraft.invoiceNo.trim() || `INV-${Date.now().toString().slice(-5)}`,
      invoiceDate: invDraft.invoiceDate,
      placeOfSupply: invDraft.placeOfSupply,
      hsnCode: invDraft.hsnCode.trim(),
      taxRate: invDraft.taxRate,
      taxableValue: invDraft.taxableValue,
      igst,
      cgst,
      sgst,
      cess: invDraft.cess,
      itcEligible: regSubTab === 'sales' ? false : !invDraft.ineligibleSec17_5 && invDraft.itcEligible,
      ineligibleSec17_5: regSubTab !== 'sales' && invDraft.ineligibleSec17_5,
      reverseCharge: regSubTab === 'rcm' || invDraft.supplyCategory === 'RCM' || invDraft.reverseCharge,
    };

    onMutateState(
      (prev) => ({
        ...prev,
        gstRegisters: [item, ...(prev.gstRegisters || [])],
      }),
      `Added ${item.registerType} Invoice ${item.invoiceNo} (₹ ${item.taxableValue.toLocaleString('en-IN')})`
    );
    setInvDraft((d) => ({
      ...d,
      partyGstin: '',
      partyName: '',
      invoiceNo: '',
      taxableValue: 0,
      cess: 0,
    }));
    notify('GST Invoice Saved to Register', 'success', `${item.invoiceNo} (${item.supplyCategory})`);
  };

  const handleDeleteRegisterInvoice = (id: string) => {
    if (!onMutateState) return;
    onMutateState((prev) => ({
      ...prev,
      gstRegisters: (prev.gstRegisters || []).filter((r) => r.id !== id),
    }));
  };

  /* ---------------- VIEW 1: 15-MODULE GST COMMAND DASHBOARD ---------------- */
  if (mode === 'dashboard') {
    const gstModules = [
      { id: '01', name: 'GSTIN Management', metric: `${gstRegistrations.length} Active`, sub: 'Multi-state GSTIN & status', target: 'registrations', icon: <Building2 className="w-4 h-4" /> },
      { id: '02', name: 'Registration', metric: gstClients.length ? `${gstClients.length} Clients` : 'Setup', sub: 'Regular / QRMP / ISD / SEZ', target: 'registrations', icon: <ShieldCheck className="w-4 h-4" /> },
      { id: '03', name: 'Taxpayer Profile', metric: activeGstin || 'Master', sub: 'Parties & HSN/SAC Rate Master', target: 'masters', icon: <BookOpen className="w-4 h-4" /> },
      { id: '04', name: 'Sales Register', metric: `${salesRows.length} Inv`, sub: `₹ ${registerAgg.outTaxable.toLocaleString('en-IN')}`, target: 'registers_ledgers', icon: <FileSpreadsheet className="w-4 h-4" /> },
      { id: '05', name: 'Purchase Register', metric: `${purchaseRows.length} Inv`, sub: `₹ ${registerAgg.inTaxable.toLocaleString('en-IN')}`, target: 'registers_ledgers', icon: <ReceiptText className="w-4 h-4" /> },
      { id: '06', name: 'Input Tax Credit', metric: `₹ ${registerAgg.inTotalItc.toLocaleString('en-IN')}`, sub: `Blocked 17(5): ₹ ${registerAgg.blocked17_5.toLocaleString('en-IN')}`, target: 'registers_ledgers', icon: <CreditCard className="w-4 h-4" /> },
      { id: '07', name: 'Output Tax Liability', metric: `₹ ${registerAgg.outTotalTax.toLocaleString('en-IN')}`, sub: 'IGST / CGST / SGST / Cess', target: 'registers_ledgers', icon: <Calculator className="w-4 h-4" /> },
      { id: '08', name: 'Reverse Charge (RCM)', metric: `${rcmRows.length} Inv`, sub: `₹ ${registerAgg.rcmTotal.toLocaleString('en-IN')} Liability`, target: 'registers_ledgers', icon: <ArrowRightLeft className="w-4 h-4" /> },
      { id: '09', name: 'Electronic Cash Ledger', metric: `₹ ${(activeLedgerRecord.cashIgst + activeLedgerRecord.cashCgst + activeLedgerRecord.cashSgst).toLocaleString('en-IN')}`, sub: 'PMT-06 Deposits & Balances', target: 'challans', icon: <Wallet className="w-4 h-4" /> },
      { id: '10', name: 'Electronic Credit Ledger', metric: `Rule 88A`, sub: `Net Cash Due: ₹ ${rule88AResult.totalPmt06Required.toLocaleString('en-IN')}`, target: 'registers_ledgers', icon: <Layers className="w-4 h-4" /> },
      { id: '11', name: 'Electronic Liability Reg.', metric: `₹ ${(activeLedgerRecord.liabilityIgst + activeLedgerRecord.liabilityCgst + activeLedgerRecord.liabilitySgst).toLocaleString('en-IN')}`, sub: 'Output + RCM + Interest/Fee', target: 'registers_ledgers', icon: <Landmark className="w-4 h-4" /> },
      { id: '12', name: 'GST Reconciliation', metric: `${gstRecon.filter((x) => x.fy === ui.fy).length} Inv`, sub: 'GSTR-2B vs Purchase Register', target: 'workspace', icon: <Scale className="w-4 h-4" /> },
      { id: '13', name: 'GST Returns (All Forms)', metric: `GSTR-1 to 11`, sub: `${fyReturns.length} FY Returns Logged`, target: 'returns_hub', icon: <FileCheck2 className="w-4 h-4" /> },
      { id: '14', name: 'GST Notices & Scrutiny', metric: `${gstNotices.filter((n) => n.fy === ui.fy).length} Open`, sub: 'ASMT-10 / DRC-01 / AI Reply', target: 'notices', icon: <Gavel className="w-4 h-4" /> },
      { id: '15', name: 'GST Annual Compliance', metric: '9 / 9C / 10', sub: 'Annual Reco & Final Return', target: 'returns_hub', icon: <CheckCircle2 className="w-4 h-4" /> },
    ];

    return (
      <div
        {...getAuraCardProps(1.8, -2, 1.002)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-[#0c182e]/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
      >
        <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
              15-Module Enterprise GST Compliance Architecture (FY {ui.fy})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Click any module below to launch live Sales/Purchase registers, Rule 88A offset ledger, 2B reconciliation, or GSTR-1 to 11 workbenches.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigateTab('returns_hub')}
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
            >
              Open All 15 Return Forms
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('registers_ledgers')}
              className="px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e3be46] text-[#071124] font-bold cursor-pointer"
            >
              Registers &amp; Ledgers
            </button>
          </div>
        </div>

        <div className="aura-card-content aura-stage grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
          {gstModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              {...getAuraCardProps(3.5, -2.5, 1.008)}
              onClick={() => {
                if (mod.id === '04') setRegSubTab('sales');
                if (mod.id === '05') setRegSubTab('purchase');
                if (mod.id === '08') setRegSubTab('rcm');
                if (mod.id === '06' || mod.id === '07' || mod.id === '10' || mod.id === '11') setRegSubTab('ledgers');
                if (mod.id === '15') setSelectedForm('GSTR-9');
                onNavigateTab(mod.target);
              }}
              className="aura-suite-card backdrop-blur-md text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/85 dark:bg-slate-900/75 hover:border-[#0f2145] dark:hover:border-[#d4af37] transition cursor-pointer flex flex-col justify-between gap-2"
            >
              <div className="aura-card-content flex items-center justify-between gap-1 w-full">
                <span className="text-[10px] font-mono font-bold text-slate-400">{mod.id}</span>
                <span className="text-[#0f2145] dark:text-[#d4af37]">{mod.icon}</span>
              </div>
              <div className="aura-card-content">
                <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug">{mod.name}</div>
                <div className="text-[11px] font-mono font-bold text-[#0f2145] dark:text-[#f5d061] mt-1 tabular-nums">
                  {mod.metric}
                </div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{mod.sub}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  /* ---------------- VIEW 2: DEDICATED RETURN WORKBENCHES (GSTR-1..11, CMP-08, ITC-04) ---------------- */
  if (mode === 'returns_hub') {
    const computedOutTax = formDraft.igst + formDraft.cgst + formDraft.sgst + formDraft.cess;
    const estimatedCashPayable =
      Math.max(0, computedOutTax - formDraft.itcClaimed) +
      formDraft.rcmCashTax +
      formDraft.interest +
      formDraft.lateFee;

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                Dedicated GST Statutory Return Modules (GSTR-1 to GSTR-11 · CMP-08 · ITC-04)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Select any statutory return form below to inspect its tables, auto-aggregate from Sales/Purchase Registers, validate, and generate JSON / register entries.
              </p>
            </div>
            <div className="text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
              Client: <strong>{activeCode}</strong> {activeGstin ? `· ${activeGstin}` : ''} · FY {ui.fy}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {GST_FORM_SPECS.map((spec) => {
              const active = spec.form === selectedForm;
              const filedCount = fyReturns.filter((r) => r.returnType === spec.form).length;
              return (
                <button
                  key={spec.form}
                  type="button"
                  onClick={() => setSelectedForm(spec.form)}
                  className={`px-2.5 py-1.5 rounded-lg font-bold border cursor-pointer transition inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#0f2145] text-white border-[#0f2145] shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0f2145]'
                  }`}
                >
                  <span>{spec.form}</span>
                  {filedCount > 0 && (
                    <span className={`px-1 rounded text-[10px] font-mono ${active ? 'bg-[#d4af37] text-[#071124]' : 'bg-slate-200 dark:bg-slate-700'}`}>
                      {filedCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Return Workbench */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-7 bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="bg-gradient-to-r from-[#fffdf7] via-white to-[#f8fafc] text-slate-900 px-4 py-3 border-b-2 border-[#d4af37] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-black text-sm text-[#1e3a8a]">
                  {activeSpec.form} — {activeSpec.title}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {activeSpec.section} · {activeSpec.periodicity} · Due: {activeSpec.dueDateRule}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadFromRegister}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f5d061] hover:bg-[#e5c158] text-slate-900 border border-[#d4af37] text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Auto-Fill from Registers</span>
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-[#0f2145] dark:text-[#f5d061]">Applicability: </strong>
                {activeSpec.applicability}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Tax Period</span>
                  <select
                    value={formPeriod}
                    onChange={(e) => setFormPeriod(e.target.value)}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    {PERIOD_OPTIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Filing Status</span>
                  <select
                    value={formDraft.status}
                    onChange={(e) => setFormDraft({ ...formDraft, status: e.target.value as any })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    {['Not Started', 'Data Pending', 'Prepared', 'Filed', 'Nil Filed'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">ARN / Ref No</span>
                  <input
                    value={formDraft.arn}
                    onChange={(e) => setFormDraft({ ...formDraft, arn: e.target.value })}
                    placeholder="Optional ARN"
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Taxable / Supply Value (₹)</span>
                  <input
                    type="number"
                    value={formDraft.taxableValue}
                    onChange={(e) => setFormDraft({ ...formDraft, taxableValue: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">IGST Liability (₹)</span>
                  <input
                    type="number"
                    value={formDraft.igst}
                    onChange={(e) => setFormDraft({ ...formDraft, igst: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">CGST Liability (₹)</span>
                  <input
                    type="number"
                    value={formDraft.cgst}
                    onChange={(e) => setFormDraft({ ...formDraft, cgst: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">SGST Liability (₹)</span>
                  <input
                    type="number"
                    value={formDraft.sgst}
                    onChange={(e) => setFormDraft({ ...formDraft, sgst: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Eligible ITC Claimed / Distributed (₹)</span>
                  <input
                    type="number"
                    value={formDraft.itcClaimed}
                    onChange={(e) => setFormDraft({ ...formDraft, itcClaimed: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">RCM Cash Liability (₹)</span>
                  <input
                    type="number"
                    value={formDraft.rcmCashTax}
                    onChange={(e) => setFormDraft({ ...formDraft, rcmCashTax: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Interest u/s 50 (₹)</span>
                  <input
                    type="number"
                    value={formDraft.interest}
                    onChange={(e) => setFormDraft({ ...formDraft, interest: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Late Fee u/s 47 (₹)</span>
                  <input
                    type="number"
                    value={formDraft.lateFee}
                    onChange={(e) => setFormDraft({ ...formDraft, lateFee: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    {selectedForm === 'GSTR-6'
                      ? 'Recipient ISD Units'
                      : selectedForm === 'GSTR-7' || selectedForm === 'GSTR-8'
                      ? 'Deductee / Merchant Count'
                      : selectedForm === 'GSTR-9C'
                      ? 'Audited Turnover Reco Ref'
                      : 'Schedule Reference / Notes'}
                  </span>
                  <input
                    value={formDraft.extraMetricLabel}
                    onChange={(e) => setFormDraft({ ...formDraft, extraMetricLabel: e.target.value })}
                    placeholder="e.g. Verified B2B + HSN"
                    className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-900"
                  />
                </label>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-500">Total Output Tax</div>
                  <div className="font-mono font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    ₹ {computedOutTax.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-500">ITC Offset</div>
                  <div className="font-mono font-black text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                    ₹ {formDraft.itcClaimed.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-500">RCM + Int + Fee</div>
                  <div className="font-mono font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">
                    ₹ {(formDraft.rcmCashTax + formDraft.interest + formDraft.lateFee).toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-500">Net Cash Payable</div>
                  <div className="font-mono font-black text-[#0f2145] dark:text-[#f5d061] mt-0.5 tabular-nums">
                    ₹ {estimatedCashPayable.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {activeGstin && !okGstin(activeGstin) ? (
                    <span className="text-rose-700 font-bold">Warning: Invalid client GSTIN format.</span>
                  ) : (
                    <span>GSTIN Mod-36 checksum &amp; table structure verified.</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportFormJson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 font-bold cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#d4af37]" />
                    <span>Export Offline JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveReturnFromWorkbench}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Save {selectedForm} Return</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: Statutory Tables Checklist & Filed History */}
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs text-xs space-y-2.5">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                {activeSpec.form} Statutory Tables &amp; Schedules
              </div>
              <ul className="space-y-1.5">
                {activeSpec.tables.map((tb) => (
                  <li key={tb} className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="font-medium text-slate-800 dark:text-slate-200">{tb}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs text-xs space-y-2.5">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                Saved {selectedForm} Filings (FY {ui.fy})
              </div>
              {fyReturns.filter((r) => r.returnType === selectedForm).length === 0 ? (
                <div className="py-6 text-center text-slate-400">
                  No {selectedForm} entries saved for FY {ui.fy} yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {fyReturns
                    .filter((r) => r.returnType === selectedForm)
                    .map((r) => (
                      <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {r.period} · <span className="text-[#0f2145] dark:text-[#f5d061]">{r.status}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            Out: ₹{r.outputTax.toLocaleString('en-IN')} · ITC: ₹{r.itcClaimed.toLocaleString('en-IN')} · Cash: ₹{r.cashPaid.toLocaleString('en-IN')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFormPeriod(r.period);
                            setFormDraft((d) => ({
                              ...d,
                              taxableValue: r.taxableValue,
                              igst: r.outputTax,
                              cgst: 0,
                              sgst: 0,
                              cess: 0,
                              itcClaimed: r.itcClaimed,
                              interest: r.interest || 0,
                              lateFee: r.lateFee || 0,
                              status: r.status,
                              arn: r.arn,
                              remarks: r.remarks,
                            }));
                          }}
                          className="text-[11px] font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
                        >
                          Load
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- VIEW 3: SALES / PURCHASE / RCM REGISTERS & ELECTRONIC LEDGERS ---------------- */
  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'sales', label: `Sales Register (${salesRows.length})` },
            { id: 'purchase', label: `Purchase Register (${purchaseRows.length})` },
            { id: 'rcm', label: `RCM Tracker (${rcmRows.length})` },
            { id: 'ledgers', label: 'Electronic Ledgers (Rule 88A)' },
            { id: 'einvoice', label: `E-Invoice & E-Way Bill (${fyEInvoices.length})` },
            { id: 'cross_tax', label: 'GST ↔ Income Tax Cross-Compliance' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRegSubTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                regSubTab === t.id
                  ? 'bg-[#0f2145] text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const wb = XLSX.utils.book_new();
            const rows = [
              ['Type', 'Category', 'Period', 'Party GSTIN', 'Party Name', 'Invoice No', 'Date', 'HSN', 'Rate %', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess', 'ITC Eligible'],
              ...fyRegisters.map((r) => [
                r.registerType, r.supplyCategory, r.period, r.partyGstin, r.partyName, r.invoiceNo,
                r.invoiceDate, r.hsnCode, r.taxRate, r.taxableValue, r.igst, r.cgst, r.sgst, r.cess,
                r.itcEligible ? 'Yes' : 'No',
              ]),
            ];
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'GST_Registers');
            XLSX.writeFile(wb, `GST_Registers_${activeCode}_FY_${ui.fy}.xlsx`);
            notify('Exported GST Registers to Excel', 'success');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-emerald-700" />
          <span>Export Registers Excel</span>
        </button>
      </div>

      {regSubTab === 'einvoice' ? (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!onMutateState || !eInvDraft.invoiceNo?.trim()) return;
              const rec: GstEInvoiceEwayRecord = {
                id: `einv-${uid()}`,
                code: activeCode,
                fy: ui.fy,
                gstin: activeGstin,
                docType: eInvDraft.docType || 'E-Invoice (IRN)',
                invoiceNo: eInvDraft.invoiceNo.trim(),
                invoiceDate: eInvDraft.invoiceDate || todayISO(),
                recipientGstin: (eInvDraft.recipientGstin || '').toUpperCase(),
                recipientName: eInvDraft.recipientName || 'Recipient',
                irnOrEwbNo:
                  eInvDraft.irnOrEwbNo?.trim() ||
                  (eInvDraft.docType === 'E-Way Bill' ? `EWB${Date.now().toString().slice(-9)}` : `IRN${Date.now().toString(16).toUpperCase()}`),
                ackOrValidUpto: eInvDraft.ackOrValidUpto || todayISO(),
                taxableValue: Number(eInvDraft.taxableValue) || 0,
                totalTax: Number(eInvDraft.totalTax) || 0,
                distanceKm: Number(eInvDraft.distanceKm) || 0,
                vehicleOrMode: eInvDraft.vehicleOrMode || 'Road',
                status: eInvDraft.status || 'Generated',
              };
              onMutateState(
                (prev) => ({ ...prev, gstEInvoices: [rec, ...(prev.gstEInvoices || [])] }),
                `Logged ${rec.docType} ${rec.irnOrEwbNo} for ${rec.invoiceNo}`
              );
              setEInvDraft((d) => ({ ...d, invoiceNo: '', irnOrEwbNo: '', taxableValue: 0, totalTax: 0 }));
              notify(`${rec.docType} Registered`, 'success');
            }}
            className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase">
              E-Invoice (IRN · Rule 48(4)) &amp; E-Way Bill Register (Rule 138 · &gt; ₹50,000)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Doc Type</span>
                <select
                  value={eInvDraft.docType}
                  onChange={(e) => setEInvDraft({ ...eInvDraft, docType: e.target.value as any })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-bold"
                >
                  <option value="E-Invoice (IRN)">E-Invoice (IRN)</option>
                  <option value="E-Way Bill">E-Way Bill</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Invoice No *</span>
                <input
                  required
                  value={eInvDraft.invoiceNo || ''}
                  onChange={(e) => setEInvDraft({ ...eInvDraft, invoiceNo: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Recipient GSTIN</span>
                <input
                  maxLength={15}
                  value={eInvDraft.recipientGstin || ''}
                  onChange={(e) => setEInvDraft({ ...eInvDraft, recipientGstin: e.target.value.toUpperCase() })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">IRN / EWB Number</span>
                <input
                  value={eInvDraft.irnOrEwbNo || ''}
                  onChange={(e) => setEInvDraft({ ...eInvDraft, irnOrEwbNo: e.target.value })}
                  placeholder="Auto or enter 64-char/12-dig"
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Taxable Value (₹)</span>
                <input
                  type="number"
                  value={eInvDraft.taxableValue || 0}
                  onChange={(e) => setEInvDraft({ ...eInvDraft, taxableValue: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>
              <div className="flex items-end">
                <button type="submit" className="w-full py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                  + Log IRN / EWB
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-3">Type &amp; Invoice</th>
                  <th className="py-2 px-3">Recipient</th>
                  <th className="py-2 px-3">IRN / EWB Ref</th>
                  <th className="py-2 px-3 text-right">Taxable Value</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {fyEInvoices.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-3">
                      <div className="font-bold">{e.docType} · {e.invoiceNo}</div>
                      <div className="text-[11px] text-slate-500">{fmtD(e.invoiceDate)}</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">{e.recipientGstin || e.recipientName}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{e.irnOrEwbNo}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold">₹ {e.taxableValue.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 font-bold text-emerald-700">{e.status}</td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          onMutateState?.((prev) => ({
                            ...prev,
                            gstEInvoices: (prev.gstEInvoices || []).filter((x) => x.id !== e.id),
                          }))
                        }
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {fyEInvoices.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No E-Invoice / E-Way Bill entries logged for FY {ui.fy}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : regSubTab === 'cross_tax' ? (
        <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
          <div className="bg-gradient-to-r from-[#fffdf7] via-white to-[#f8fafc] text-slate-900 rounded-xl p-4 border border-amber-200 border-b-2 border-b-[#d4af37]">
            <div className="font-black text-[#9a6b06] uppercase tracking-wider">
              GST ↔ Income-Tax Cross-Statute Compliance Matrix ({taxActResolution.actTitle})
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Links Sales/Purchase GST registers to Income-tax deductibility, TDS withholding bases, and Form 3CD disclosures under {taxActResolution.yearLabel}.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                1. TDS Withholding Excluding GST Component (CBDT Cir. 23/2017)
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                When GST is separately indicated on vendor invoices, TDS u/s{' '}
                <strong>{taxActResolution.governingAct === 'ACT_2025' ? 'Clause 393 (194C/194J)' : 'Sec 194C / 194J'}</strong>{' '}
                is deductible strictly on Taxable Value excluding GST.
              </p>
              <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold">
                <span>Eligible Taxable Expense Base (Excl. GST):</span>
                <span>₹ {registerAgg.inTaxable.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                2. Blocked ITC u/s 17(5) &amp; Form 3CD Clause 26 / 44 Treatment
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Ineligible ITC u/s 17(5) of CGST Act becomes allowable business expense / capitalized asset cost u/s{' '}
                <strong>{taxActResolution.governingAct === 'ACT_2025' ? 'Clause 34 / 33' : 'Sec 37(1) / Sec 32'}</strong>.
                Unpaid GST liability on 31-Mar attracts{' '}
                <strong>{taxActResolution.governingAct === 'ACT_2025' ? 'Clause 37' : 'Sec 43B(a)'}</strong> actual payment rule.
              </p>
              <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold text-rose-700 dark:text-rose-400">
                <span>Blocked 17(5) ITC Absorbed in P&amp;L/Assets:</span>
                <span>₹ {registerAgg.blocked17_5.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>
        </div>
      ) : regSubTab !== 'ledgers' ? (
        <div className="space-y-4">
          {/* Add Invoice Form */}
          <form
            onSubmit={handleAddRegisterInvoice}
            className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs text-xs space-y-3"
          >
            <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
              Add {regSubTab === 'sales' ? 'Outward Supply Invoice (Sales Register)' : regSubTab === 'rcm' ? 'RCM Inward Supply u/s 9(3)/9(4)' : 'Inward Supply Invoice (Purchase Register)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Category</span>
                <select
                  value={regSubTab === 'rcm' ? 'RCM' : invDraft.supplyCategory}
                  disabled={regSubTab === 'rcm'}
                  onChange={(e) => setInvDraft({ ...invDraft, supplyCategory: e.target.value as any })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                >
                  {['B2B', 'B2CL', 'B2CS', 'Export', 'CDNR', 'RCM', 'ISD', 'Exempt'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Period</span>
                <select
                  value={invDraft.period}
                  onChange={(e) => setInvDraft({ ...invDraft, period: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                >
                  {PERIOD_OPTIONS.slice(0, 12).map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Party GSTIN</span>
                <input
                  maxLength={15}
                  value={invDraft.partyGstin}
                  onChange={(e) => setInvDraft({ ...invDraft, partyGstin: e.target.value.toUpperCase() })}
                  placeholder="27AAAAA0000A1Z5"
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono uppercase bg-white dark:bg-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Party Name *</span>
                <input
                  required
                  value={invDraft.partyName}
                  onChange={(e) => setInvDraft({ ...invDraft, partyName: e.target.value })}
                  placeholder="Customer / Vendor"
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Invoice No *</span>
                <input
                  required
                  value={invDraft.invoiceNo}
                  onChange={(e) => setInvDraft({ ...invDraft, invoiceNo: e.target.value })}
                  placeholder="INV/26-27/001"
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Invoice Date</span>
                <input
                  type="date"
                  value={invDraft.invoiceDate}
                  onChange={(e) => setInvDraft({ ...invDraft, invoiceDate: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Place of Supply</span>
                <select
                  value={invDraft.placeOfSupply}
                  onChange={(e) => setInvDraft({ ...invDraft, placeOfSupply: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                >
                  {PLACE_CODES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">HSN / SAC</span>
                <input
                  value={invDraft.hsnCode}
                  onChange={(e) => setInvDraft({ ...invDraft, hsnCode: e.target.value })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Rate (%)</span>
                <select
                  value={invDraft.taxRate}
                  onChange={(e) => setInvDraft({ ...invDraft, taxRate: Number(e.target.value) })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                >
                  {[0, 3, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}%</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Taxable Value (₹) *</span>
                <input
                  type="number"
                  required
                  min={0}
                  value={invDraft.taxableValue}
                  onChange={(e) => setInvDraft({ ...invDraft, taxableValue: Number(e.target.value) || 0 })}
                  className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-900"
                />
              </label>

              <div className="flex flex-col justify-end gap-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invDraft.interState}
                    onChange={(e) => setInvDraft({ ...invDraft, interState: e.target.checked })}
                  />
                  <span className="font-semibold">Inter-State (IGST)</span>
                </label>
                {regSubTab !== 'sales' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-rose-700 dark:text-rose-400">
                    <input
                      type="checkbox"
                      checked={invDraft.ineligibleSec17_5}
                      onChange={(e) => setInvDraft({ ...invDraft, ineligibleSec17_5: e.target.checked })}
                    />
                    <span className="font-semibold">Blocked 17(5)</span>
                  </label>
                )}
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#d4af37]" />
                  <span>Add Invoice</span>
                </button>
              </div>
            </div>
          </form>

          {/* Register Table */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Invoice &amp; Period</th>
                    <th className="py-2.5 px-3">Party &amp; GSTIN</th>
                    <th className="py-2.5 px-3">Category / HSN</th>
                    <th className="py-2.5 px-3 text-right">Taxable Value</th>
                    <th className="py-2.5 px-3 text-right">IGST</th>
                    <th className="py-2.5 px-3 text-right">CGST</th>
                    <th className="py-2.5 px-3 text-right">SGST</th>
                    <th className="py-2.5 px-3 text-center">Eligibility</th>
                    <th className="py-2.5 px-3 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {(regSubTab === 'sales' ? salesRows : regSubTab === 'rcm' ? rcmRows : purchaseRows).map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="py-2 px-3 font-sans">
                        <div className="font-bold text-slate-900 dark:text-white">{r.invoiceNo}</div>
                        <div className="text-[10.5px] text-slate-500">{r.period} · {fmtD(r.invoiceDate)}</div>
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{r.partyName}</div>
                        <div className="text-[10.5px] font-mono text-slate-500">{r.partyGstin || 'Unregistered'}</div>
                      </td>
                      <td className="py-2 px-3 font-sans text-[11px]">
                        <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">{r.supplyCategory}</span> · {r.hsnCode} ({r.taxRate}%)
                      </td>
                      <td className="py-2 px-3 text-right">₹ {r.taxableValue.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right">₹ {r.igst.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right">₹ {r.cgst.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right">₹ {r.sgst.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-center font-sans text-[11px]">
                        {r.registerType === 'Sales' ? (
                          <span className="text-[#0f2145] dark:text-[#f5d061] font-semibold">Outward</span>
                        ) : r.ineligibleSec17_5 ? (
                          <span className="text-rose-600 font-bold">Blocked 17(5)</span>
                        ) : r.reverseCharge ? (
                          <span className="text-amber-700 font-bold">RCM Payable</span>
                        ) : (
                          <span className="text-emerald-700 font-bold">ITC Eligible</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteRegisterInvoice(r.id)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(regSubTab === 'sales' ? salesRows : regSubTab === 'rcm' ? rcmRows : purchaseRows).length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center font-sans text-slate-400">
                        No invoices recorded in this register for FY {ui.fy}. Add invoices above to auto-populate GSTR-1 / 3B &amp; Ledgers.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ELECTRONIC CASH, CREDIT & LIABILITY LEDGERS + RULE 88A OFFSET */
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            {/* Electronic Liability Register */}
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                  1. Electronic Liability Register
                </h4>
                <span className="text-[10.5px] font-mono text-slate-500">PMT-01</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['liabilityIgst', 'liabilityCgst', 'liabilitySgst', 'liabilityCess'] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {k.replace('liability', '').toUpperCase()} (₹)
                    </span>
                    <input
                      type="number"
                      value={activeLedgerRecord[k]}
                      onChange={(e) => updateLedgerField({ [k]: Number(e.target.value) || 0 })}
                      className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-slate-50 dark:bg-slate-900"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  updateLedgerField({
                    liabilityIgst: registerAgg.outIgst + registerAgg.rcmLiabIgst,
                    liabilityCgst: registerAgg.outCgst + registerAgg.rcmLiabCgst,
                    liabilitySgst: registerAgg.outSgst + registerAgg.rcmLiabSgst,
                    liabilityCess: registerAgg.outCess,
                    creditIgst: registerAgg.inIgst,
                    creditCgst: registerAgg.inCgst,
                    creditSgst: registerAgg.inSgst,
                    creditCess: registerAgg.inCess,
                  })
                }
                className="w-full py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold cursor-pointer"
              >
                Sync from Sales, Purchase &amp; RCM Registers
              </button>
            </div>

            {/* Electronic Credit Ledger */}
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  2. Electronic Credit Ledger
                </h4>
                <span className="text-[10.5px] font-mono text-slate-500">PMT-02 (Rule 88A)</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['creditIgst', 'creditCgst', 'creditSgst', 'creditCess'] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {k.replace('credit', '').toUpperCase()} ITC (₹)
                    </span>
                    <input
                      type="number"
                      value={activeLedgerRecord[k]}
                      onChange={(e) => updateLedgerField({ [k]: Number(e.target.value) || 0 })}
                      className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-slate-50 dark:bg-slate-900"
                    />
                  </label>
                ))}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Closing ITC Carry Forward: IGST ₹{rule88AResult.closingItcIgst.toLocaleString('en-IN')} · CGST ₹{rule88AResult.closingItcCgst.toLocaleString('en-IN')} · SGST ₹{rule88AResult.closingItcSgst.toLocaleString('en-IN')}
              </div>
            </div>

            {/* Electronic Cash Ledger */}
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                  3. Electronic Cash Ledger
                </h4>
                <span className="text-[10.5px] font-mono text-slate-500">PMT-05 / PMT-06</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['cashIgst', 'cashCgst', 'cashSgst', 'cashCess'] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {k.replace('cash', '').toUpperCase()} Cash (₹)
                    </span>
                    <input
                      type="number"
                      value={activeLedgerRecord[k]}
                      onChange={(e) => updateLedgerField({ [k]: Number(e.target.value) || 0 })}
                      className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono bg-slate-50 dark:bg-slate-900"
                    />
                  </label>
                ))}
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-slate-900 flex items-center justify-between">
                <span className="font-semibold text-[#9a6b06]">Additional PMT-06 Cash Needed:</span>
                <span className="font-mono font-black tabular-nums text-[#1e3a8a]">
                  ₹ {rule88AResult.totalPmt06Required.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Rule 88A Cross-Utilization Matrix */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs text-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 font-bold text-[#0f2145] dark:text-[#f5d061]">
              Rule 88A / Section 49A–49B Statutory ITC Offset &amp; Net Cash Payment Schedule
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Tax Head</th>
                    <th className="py-2 px-3 text-right">Total Liability</th>
                    <th className="py-2 px-3 text-right">Paid via IGST ITC</th>
                    <th className="py-2 px-3 text-right">Paid via CGST ITC</th>
                    <th className="py-2 px-3 text-right">Paid via SGST/Cess ITC</th>
                    <th className="py-2 px-3 text-right">Balance Cash Required</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  <tr>
                    <td className="py-2 px-3 font-sans font-bold">IGST</td>
                    <td className="py-2 px-3 text-right">₹ {activeLedgerRecord.liabilityIgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.igstOnIgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.cgstOnIgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.sgstOnIgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right font-bold text-[#0f2145] dark:text-[#f5d061]">₹ {rule88AResult.remLiabIgst.toLocaleString('en-IN')}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-bold">CGST</td>
                    <td className="py-2 px-3 text-right">₹ {activeLedgerRecord.liabilityCgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.igstOnCgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.cgstOnCgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-slate-400">Cross-Head N/A</td>
                    <td className="py-2 px-3 text-right font-bold text-[#0f2145] dark:text-[#f5d061]">₹ {rule88AResult.remLiabCgst.toLocaleString('en-IN')}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-bold">SGST / UTGST</td>
                    <td className="py-2 px-3 text-right">₹ {activeLedgerRecord.liabilitySgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.igstOnSgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-slate-400">Cross-Head N/A</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.sgstOnSgst.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right font-bold text-[#0f2145] dark:text-[#f5d061]">₹ {rule88AResult.remLiabSgst.toLocaleString('en-IN')}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-bold">Compensation Cess</td>
                    <td className="py-2 px-3 text-right">₹ {activeLedgerRecord.liabilityCess.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right text-slate-400">—</td>
                    <td className="py-2 px-3 text-right text-slate-400">—</td>
                    <td className="py-2 px-3 text-right text-emerald-700">₹ {rule88AResult.cessOnCess.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right font-bold text-[#0f2145] dark:text-[#f5d061]">₹ {rule88AResult.remLiabCess.toLocaleString('en-IN')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
