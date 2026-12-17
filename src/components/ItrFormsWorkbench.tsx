import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AppState,
  HeadOfIncomeSchedules,
  ItrFilingRecord,
  ItrFormType,
  ItrFormWorkbenchState,
} from '../types';
import {
  computeHeadOfIncomeTotals,
  computeSec140BAdditionalTax,
  createDefaultHeadSchedules,
  ITR_FORM_TYPES,
} from '../utils/practiceSuites';
import {
  computeEntityStatutoryTax,
  determineGoverningTaxAct,
  TaxpayerEntityType,
} from '../utils/statutoryTaxEngine';
import {
  buildDetailedPartBTiRows,
  buildItrFormPayload,
  downloadItrFormAsPdf,
  downloadItrFormAsWord,
  ITR_FORM_METADATA,
} from '../utils/itrFormExport';
import { ayOf, fmtD, todayISO, uid } from '../utils/tds';
import { decodeUploadedTextBuffer } from '../utils/xmlFinancialEngine';
import { useUiFeedback } from './UiFeedback';
import {
  archiveSuiteFileToVault,
  decodeTextBufferSmart,
  unpackSuiteFiles,
} from '../utils/suiteUploadKit';
import { registerRecognizedUploadIntoState } from '../utils/documentRepositoryEngine';
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Landmark,
  Printer,
  RefreshCw,
  Save,
  Scale,
  ShieldCheck,
  Upload,
} from 'lucide-react';

interface ItrFormsWorkbenchProps {
  state: AppState;
  activeClientCode: string;
  initialForm?: ItrFormType;
  onSaveWorkbench: (wb: ItrFormWorkbenchState, syncItr?: ItrFilingRecord) => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
}

const DEFAULT_FILING_SECTION_BY_FORM: Record<ItrFormType, string> = {
  'ITR-1': '139(1) On or Before Due Date',
  'ITR-2': '139(1) On or Before Due Date',
  'ITR-3': '139(1) On or Before Due Date',
  'ITR-4': '139(1) On or Before Due Date',
  'ITR-5': '139(1) On or Before Due Date',
  'ITR-6': '139(1) On or Before Due Date',
  'ITR-7': '139(4A) Charitable / Religious Trust',
  'ITR-U': '139(8A) Updated Return',
};

function defaultEntityForForm(form: ItrFormType, companySubType?: ItrFormWorkbenchState['companySubType']): TaxpayerEntityType {
  switch (form) {
    case 'ITR-5':
      return 'Partnership Firm';
    case 'ITR-6':
      if (companySubType === 'Foreign Company (35%)') return 'Foreign Company (35%)';
      if (companySubType === 'Domestic Regular') return 'Domestic Company (Regular)';
      return 'Domestic Company (115BAA / 22%)';
    case 'ITR-7':
      return 'Trust / Institution (Sec 11/12AB)';
    default:
      return 'Individual (<60)';
  }
}

export const ItrFormsWorkbench: React.FC<ItrFormsWorkbenchProps> = ({
  state,
  activeClientCode,
  initialForm = 'ITR-1',
  onSaveWorkbench,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const [selectedForm, setSelectedForm] = useState<ItrFormType>(initialForm);
  const [proceedingNature, setProceedingNature] = useState<'Original Return / Regular Computation' | 'Updated Return (ITR-U)'>('Original Return / Regular Computation');
  const [validationRan, setValidationRan] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const clientObj = useMemo(
    () =>
      (state.clients || []).find((c) => c.code === activeClientCode) ||
      (state.clients || [])[0] ||
      state.deductors[0],
    [state.clients, state.deductors, activeClientCode]
  );

  const resolvedCode = activeClientCode || clientObj?.code || 'CL001';
  const fy = state.ui.fy;
  const governingAct = useMemo(
    () =>
      determineGoverningTaxAct({
        fy,
        yearMode: state.ui.yearMode,
        ty: state.ui.ty,
        proceedingNature: selectedForm === 'ITR-U' ? 'Updated Return (ITR-U)' : proceedingNature,
      }),
    [fy, state.ui.yearMode, state.ui.ty, selectedForm, proceedingNature]
  );

  const wbKey = `${resolvedCode}|${fy}|${selectedForm}`;

  const createDefaultWorkbench = (form: ItrFormType): ItrFormWorkbenchState => {
    const existing = state.itrWorkbenches?.[`${resolvedCode}|${fy}|${form}`];
    if (existing) {
      return {
        ...existing,
        headSchedules: createDefaultHeadSchedules(existing.headSchedules),
      };
    }

    const linkedComp = (state.taxComputations || []).find(
      (c) => c.code === resolvedCode && c.fy === fy
    );
    const linkedFiling = (state.itrFilings || []).find(
      (i) => i.code === resolvedCode && i.fy === fy && i.itrForm === form
    );
    const linkedImport = (state.itImports || []).find(
      (im) => im.code === resolvedCode && im.fy === fy
    );

    const schedules = createDefaultHeadSchedules(
      linkedFiling?.headSchedules || linkedComp?.headSchedules
    );

    // Seed from summary numbers if schedules were empty
    if (linkedComp && !linkedComp.headSchedules) {
      if (schedules.salary) schedules.salary.basicAndAllowances = linkedComp.salaryIncome || 0;
      if (schedules.houseProperty && linkedComp.housePropertyIncome) {
        schedules.houseProperty.propertyType = 'Let-Out';
        schedules.houseProperty.grossRentReceived = Math.round(linkedComp.housePropertyIncome / 0.7);
      }
      if (schedules.pgbp) schedules.pgbp.netProfitAsPerBooks = linkedComp.businessIncome || 0;
      if (schedules.capitalGains) schedules.capitalGains.ltcgOthers = linkedComp.capitalGains || 0;
      if (schedules.otherSources) schedules.otherSources.fdAndBondsInterest = linkedComp.otherSources || 0;
      if (schedules.chapVIA) {
        schedules.chapVIA.sec80C = linkedComp.deductions80C || 0;
        schedules.chapVIA.sec80D = linkedComp.deductions80D || 0;
        schedules.chapVIA.otherVia = linkedComp.deductionsOther || 0;
      }
    }

    const tdsSum =
      linkedComp?.tdsAndAdvanceTax ||
      (linkedImport?.parsedDetails?.tdsSchedule || []).reduce((s, r) => s + (r.tdsAmount || 0), 0) ||
      0;

    return {
      key: `${resolvedCode}|${fy}|${form}`,
      code: resolvedCode,
      fy,
      itrForm: form,
      actRegime: governingAct.governingAct,
      taxRegime: form === 'ITR-5' || form === 'ITR-6' || form === 'ITR-7' ? 'New' : 'New',
      filingSection: linkedFiling?.filingSection || DEFAULT_FILING_SECTION_BY_FORM[form],
      residentialStatus: 'ROR',
      employerCategory: 'Private',
      bankIfsc: '',
      bankAccountMasked: '',
      bankName: '',
      form10IeaAck: '',
      auditFlag44AB: linkedFiling?.auditRequired || false,
      auditFormType: form === 'ITR-7' ? '10B' : form === 'ITR-6' ? '3CA-3CD' : form === 'ITR-3' || form === 'ITR-5' ? '3CB-3CD' : 'None',
      auditUdin: '',
      housePropertiesCount: 1,
      scheduleFaForeignAssetsValue: 0,
      scheduleFaForeignIncome: 0,
      scheduleAlImmovableValue: 0,
      scheduleAlMovableValue: 0,
      scheduleAlLiabilities: 0,
      proprietorBalanceSheetCapital: 0,
      proprietorBalanceSheetTotal: 0,
      pgbpTurnover: schedules.pgbp?.grossTurnoverOrReceipts || 0,
      pgbpDigitalReceipts: schedules.pgbp?.digitalReceipts || 0,
      pgbpCashReceipts: schedules.pgbp?.cashReceipts || 0,
      pgbp44adRate: 6,
      pgbp44aeHeavyVehicles: 0,
      pgbp44aeLightVehicles: 0,
      pgbp44aeMonths: 12,
      depreciation32Allowable: schedules.pgbp?.depreciationSec32 || 0,
      partnerDetailsSummary: 'Partner A (50%) · Partner B (50%)',
      partnerRemuneration40b: schedules.pgbp?.partnerRemun40b || 0,
      partnerInterest40b: 0,
      amt115JcTax: 0,
      companyCin: (clientObj as any)?.cin || '',
      companySubType: 'Domestic 115BAA (22%)',
      mat115JbBookProfit: 0,
      relatedPartyTxnAmount: 0,
      trust12AbUrn: '',
      trustReceiptsVoluntary: 0,
      trustCorpus11_1_d: 0,
      trustApplication85Pct: 0,
      trustForm10Accumulation: 0,
      trustAnonymous115Bbc: 0,
      itrUOriginalAck: '',
      itrUReason: 'Income previously not reported / Head misclassification',
      itrUWindow: '0-12m (25%)',
      prevYearIncome: 0,
      prevYearTax: 0,
      headSchedules: schedules,
      tdsCreditClaimed: tdsSum,
      tcsCreditClaimed: 0,
      advanceTaxPaid: linkedComp?.advanceTaxPaid || 0,
      selfAssessmentPaid: linkedComp?.selfAssessmentTax || 0,
      updatedAt: new Date().toISOString(),
    };
  };

  const [drafts, setDrafts] = useState<Record<string, ItrFormWorkbenchState>>({});

  const wb = useMemo(
    () => drafts[wbKey] || createDefaultWorkbench(selectedForm),
    [drafts, wbKey, selectedForm, resolvedCode, fy, state.itrWorkbenches]
  );

  const patchWb = (patch: Partial<ItrFormWorkbenchState>) => {
    setValidationRan(false);
    setDrafts((prev) => ({
      ...prev,
      [wbKey]: {
        ...wb,
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    }));
  };

  const patchSchedule = <K extends keyof HeadOfIncomeSchedules>(
    head: K,
    fields: Partial<NonNullable<HeadOfIncomeSchedules[K]>>
  ) => {
    setValidationRan(false);
    const currentHead = wb.headSchedules[head] || {};
    patchWb({
      headSchedules: {
        ...wb.headSchedules,
        [head]: {
          ...currentHead,
          ...fields,
        },
      },
    });
  };

  // Compute live statutory tax using our Entity Engine + Head Computation Breakdown
  const entityType = useMemo(() => {
    if (wb.residentialStatus === 'NR' && (selectedForm === 'ITR-2' || selectedForm === 'ITR-3')) {
      return 'Non-Resident';
    }
    return defaultEntityForForm(selectedForm, wb.companySubType);
  }, [selectedForm, wb.companySubType, wb.residentialStatus]);

  // Synchronize special ITR-4 44AD/44ADA/44AE & ITR-5/6 values into Head Schedules cleanly for computation
  const syncedHeadSchedules = useMemo((): HeadOfIncomeSchedules => {
    const base = createDefaultHeadSchedules(wb.headSchedules);
    if (selectedForm === 'ITR-4') {
      const dig = Math.max(0, wb.pgbpDigitalReceipts || 0);
      const cash = Math.max(0, wb.pgbpCashReceipts || 0);
      const totTurnover = Math.max(wb.pgbpTurnover || 0, dig + cash);
      const goods44ae =
        (wb.pgbp44aeHeavyVehicles || 0) * 12000 * (wb.pgbp44aeMonths || 12) +
        (wb.pgbp44aeLightVehicles || 0) * 7500 * (wb.pgbp44aeMonths || 12);

      if (base.pgbp?.mode === 'Presumptive 44AD (6%/8%)') {
        base.pgbp.grossTurnoverOrReceipts = totTurnover;
        base.pgbp.digitalReceipts = dig;
        base.pgbp.cashReceipts = cash;
      } else if (base.pgbp?.mode === 'Presumptive 44ADA (50%)') {
        base.pgbp.grossTurnoverOrReceipts = totTurnover;
      } else if (base.pgbp?.mode === 'Presumptive 44AE (Goods Carriage)') {
        base.pgbp.sec44aePresumptive = goods44ae;
      }
    }
    if (selectedForm === 'ITR-3' || selectedForm === 'ITR-5' || selectedForm === 'ITR-6') {
      if (base.pgbp) {
        base.pgbp.depreciationSec32 = wb.depreciation32Allowable ?? base.pgbp.depreciationSec32;
        base.pgbp.partnerRemun40b = wb.partnerRemuneration40b ?? base.pgbp.partnerRemun40b;
      }
    }
    return base;
  }, [wb, selectedForm]);

  const taxResult = useMemo(() => {
    return computeEntityStatutoryTax({
      entityType,
      act: governingAct.governingAct,
      preferredRegime: wb.taxRegime,
      headSchedules: syncedHeadSchedules,
      matBookProfit: wb.mat115JbBookProfit,
      amtAdjustedIncome: wb.amt115JcTax ? Math.round(wb.amt115JcTax / 0.185) : 0,
      trustVoluntaryReceipts: wb.trustReceiptsVoluntary,
      trustApplicationAmount: wb.trustApplication85Pct,
      trustForm10Accumulation: wb.trustForm10Accumulation,
      trustAnonymous115Bbc: wb.trustAnonymous115Bbc,
      fy,
    });
  }, [entityType, governingAct.governingAct, wb, syncedHeadSchedules, fy]);

  const grossTotalIncome =
    selectedForm === 'ITR-7'
      ? wb.trustReceiptsVoluntary || 0
      : taxResult.comparison.grossTotalIncome;

  const activeTaxableIncome =
    wb.taxRegime === 'Old'
      ? taxResult.comparison.oldTaxableIncome
      : taxResult.comparison.newTaxableIncome;

  const additionalTax140B =
    selectedForm === 'ITR-U'
      ? computeSec140BAdditionalTax(taxResult.activeRegimeTax, wb.itrUWindow).additionalTax
      : 0;

  const totalTaxLiability = taxResult.activeRegimeTax + additionalTax140B;
  const totalCreditsPaid =
    (wb.tdsCreditClaimed || 0) +
    (wb.tcsCreditClaimed || 0) +
    (wb.advanceTaxPaid || 0) +
    (wb.selfAssessmentPaid || 0);
  const netPayableOrRefund = totalTaxLiability - totalCreditsPaid;

  const livePartBTiRows = useMemo(() => {
    const matchedImport = (state.itImports || []).find(
      (im) => im.code === resolvedCode && im.fy === fy
    );
    const livePayload = buildItrFormPayload({
      formType: selectedForm,
      fy,
      yearMode: state.ui.yearMode,
      ty: state.ui.ty,
      firmName: state.firm?.name,
      client: clientObj as any,
      importLog: matchedImport,
      workbench: {
        ...wb,
        headSchedules: syncedHeadSchedules,
      },
      itr: {
        id: wb.key,
        code: resolvedCode,
        fy,
        pan: clientObj?.pan || '',
        itrForm: selectedForm,
        regime: wb.taxRegime === 'Old' ? 'Old Regime' : 'New Regime (115BAC)',
        auditRequired: Boolean(wb.auditFlag44AB),
        totalIncome: activeTaxableIncome,
        taxPayable: totalTaxLiability,
        tdsAdvancePaid: totalCreditsPaid,
        refundOrPayable: netPayableOrRefund,
        dueDate: '',
        filedDate: '',
        ackNo: '',
        eVerifyStatus: 'Pending',
        status: 'Computation Ready',
        filingSection: wb.filingSection,
        itrUWindow: selectedForm === 'ITR-U' ? wb.itrUWindow : undefined,
        additionalTax140B: selectedForm === 'ITR-U' ? additionalTax140B : undefined,
        remarks: wb.filingSection ? `Filed u/s ${wb.filingSection}` : '',
        headSchedules: syncedHeadSchedules,
      },
    });
    return buildDetailedPartBTiRows(livePayload);
  }, [
    state.itImports,
    state.ui.yearMode,
    state.ui.ty,
    state.firm?.name,
    resolvedCode,
    fy,
    selectedForm,
    clientObj,
    wb,
    syncedHeadSchedules,
    activeTaxableIncome,
    totalTaxLiability,
    totalCreditsPaid,
    netPayableOrRefund,
    additionalTax140B,
  ]);

  // Dedicated Statutory Eligibility & Missing-Schedule Validator per ITR Form
  const validationIssues = useMemo(() => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const missingSchedules: string[] = [];

    const pan = (clientObj?.pan || '').toUpperCase();
    if (!pan || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      errors.push('Valid 10-character PAN is mandatory in Part A – General Information.');
    }

    if (selectedForm === 'ITR-1') {
      if (grossTotalIncome > 5000000) {
        errors.push('ITR-1 Eligibility Breach: Total Income exceeds Rs. 50,00,000. Shift to ITR-2.');
      }
      if ((wb.housePropertiesCount || 1) > 1) {
        errors.push('ITR-1 permits maximum 1 House Property. Multiple properties require ITR-2.');
      }
      if (taxResult.breakdown.ltcg112AGross > 125000) {
        errors.push('ITR-1 permits LTCG u/s 112A only up to Rs. 1,25,000. Exceeds Sahaj limit -> Use ITR-2.');
      }
      if (taxResult.breakdown.stcg111ATaxable > 0 || taxResult.breakdown.pgbpComputedNet > 0) {
        errors.push('STCG u/s 111A or Business Income is not eligible in ITR-1 (Sahaj).');
      }
      if (wb.residentialStatus !== 'ROR') {
        errors.push('ITR-1 is strictly restricted to Resident & Ordinarily Resident (ROR) Individuals.');
      }
    }

    if (selectedForm === 'ITR-2') {
      if (taxResult.breakdown.pgbpComputedNet > 0) {
        errors.push('ITR-2 cannot be filed if Taxpayer has Business or Professional Income (PGBP). Use ITR-3 / ITR-4.');
      }
      if (activeTaxableIncome > 10000000 && (wb.scheduleAlImmovableValue || 0) + (wb.scheduleAlMovableValue || 0) === 0) {
        missingSchedules.push('Schedule AL (Assets & Liabilities) is mandatory since Total Income > Rs. 1 Crore.');
      }
      if (wb.residentialStatus === 'ROR' && (wb.scheduleFaForeignAssetsValue || 0) === 0 && (wb.scheduleFaForeignIncome || 0) > 0) {
        missingSchedules.push('Schedule FA: Foreign income entered without foreign asset valuation.');
      }
    }

    if (selectedForm === 'ITR-3') {
      if ((wb.proprietorBalanceSheetTotal || 0) === 0) {
        missingSchedules.push('Part A – Balance Sheet & P&L totals not filled.');
      }
      if (wb.taxRegime === 'Old' && !wb.form10IeaAck) {
        errors.push('Form 10-IEA Acknowledgement No. & Filing Date required for Business assessee opting into Old Regime.');
      }
      if (wb.auditFlag44AB && (!wb.auditUdin || wb.auditUdin.length < 15)) {
        errors.push('Mandatory 18-digit ICAI UDIN required for Sec 44AB Tax Audit (Form 3CB-3CD).');
      }
    }

    if (selectedForm === 'ITR-4') {
      const cashPct = (wb.pgbpTurnover || 0) > 0 ? ((wb.pgbpCashReceipts || 0) / (wb.pgbpTurnover || 1)) * 100 : 0;
      const mode = wb.headSchedules.pgbp?.mode || 'Presumptive 44AD (6%/8%)';
      if (mode === 'Presumptive 44AD (6%/8%)') {
        if ((wb.pgbpTurnover || 0) > 30000000) {
          errors.push('Sec 44AD turnover ceiling is Rs. 3 Crore (even with <=5% cash receipts). Shift to ITR-3.');
        } else if ((wb.pgbpTurnover || 0) > 20000000 && cashPct > 5) {
          errors.push(`Turnover > Rs. 2 Cr requires cash receipts <= 5% (currently ${cashPct.toFixed(1)}%). Shift to ITR-3.`);
        }
      }
      if (mode === 'Presumptive 44ADA (50%)' && (wb.pgbpTurnover || 0) > 7500000) {
        errors.push('Sec 44ADA gross receipts ceiling is Rs. 75 Lakh. Shift to ITR-3.');
      }
      if (grossTotalIncome > 5000000) {
        errors.push('ITR-4 (Sugam) Total Income ceiling is Rs. 50 Lakh.');
      }
      if (!wb.bankIfsc || !wb.bankAccountMasked) {
        missingSchedules.push('Primary Refund Bank Account & IFSC Code missing.');
      }
    }

    if (selectedForm === 'ITR-5') {
      if (!wb.partnerDetailsSummary?.trim()) {
        missingSchedules.push('Partner / Member Profit-Sharing Ratio schedule incomplete.');
      }
      if ((wb.partnerRemuneration40b || 0) > 20000) {
        warnings.push('Verify Sec 194T 10% TDS compliance on Partner Remuneration / Interest > Rs. 20,000.');
      }
    }

    if (selectedForm === 'ITR-6') {
      if (!wb.companyCin?.trim()) {
        missingSchedules.push('21-digit Corporate Identification Number (CIN) required in Part A – General.');
      }
      if (wb.auditFlag44AB && !wb.auditUdin) {
        warnings.push('Form 3CA-3CD ICAI UDIN should be linked before ITR-6 upload.');
      }
    }

    if (selectedForm === 'ITR-7') {
      if (!wb.trust12AbUrn?.trim()) {
        errors.push('16-digit Sec 12AB / 10(23C) Registration URN is mandatory for ITR-7.');
      }
      if (taxResult.trustTaxableShortfall > 0) {
        warnings.push(`85% Application Shortfall detected: Rs. ${taxResult.trustTaxableShortfall.toLocaleString('en-IN')}. File Form 10 / 9A before due date.`);
      }
      if (!wb.auditUdin) {
        missingSchedules.push(`Form ${wb.auditFormType || '10B'} Audit Report UDIN not entered (due 1 month before ITR-7).`);
      }
    }

    if (selectedForm === 'ITR-U') {
      if (!wb.itrUOriginalAck?.trim()) {
        warnings.push('Enter Original Return Ack No. (or specify non-filer reason) in Part A – 139(8A).');
      }
      if (netPayableOrRefund < 0) {
        errors.push('Statutory Block: ITR-U u/s 139(8A) CANNOT be filed for a Refund or Loss Return.');
      }
    }

    return { errors, warnings, missingSchedules };
  }, [clientObj, selectedForm, grossTotalIncome, wb, taxResult, activeTaxableIncome, netPayableOrRefund]);

  const handleAutoPopulate = () => {
    const populated = createDefaultWorkbench(selectedForm);
    setDrafts((prev) => ({
      ...prev,
      [wbKey]: {
        ...populated,
        companyCin: (clientObj as any)?.cin || populated.companyCin,
        updatedAt: new Date().toISOString(),
      },
    }));
    notify(`Auto-populated ${selectedForm} from Client Master, AIS/26AS Imports & Computation Engine.`, 'success');
  };

  const handleImportJsonOrExcel = async (rawFile: File) => {
    try {
      const { items, skipped } = await unpackSuiteFiles([rawFile], {
        allowedExtensions: ['json', 'xlsx', 'xls', 'csv'],
        unpackZip: true,
      });
      for (const s of skipped) notify(`Skipped ${s.fileName}`, 'warning', s.reason);
      const item = items[0];
      if (!item) return;

      const vaultRes = await archiveSuiteFileToVault({
        item,
        suite: 'Income Tax',
        clientCode: resolvedCode,
        fy,
        remarks: `${selectedForm} Workbench Import`,
      });

      const lower = item.originalFileName.toLowerCase();
      if (lower.endsWith('.json')) {
        const txt = decodeTextBufferSmart(item.bytes);
        const raw = JSON.parse(txt);
        const sched = raw?.schedules || raw?.headSchedules || {};
        patchWb({
          headSchedules: createDefaultHeadSchedules({
            ...wb.headSchedules,
            ...sched,
          }),
          tdsCreditClaimed: Number(raw?.taxCredits?.tds ?? raw?.tdsCreditClaimed ?? wb.tdsCreditClaimed) || 0,
          advanceTaxPaid: Number(raw?.taxCredits?.advanceTax ?? raw?.advanceTaxPaid ?? wb.advanceTaxPaid) || 0,
        });
        notify(`Imported ${selectedForm} schedules from JSON (${item.originalFileName}).`, 'success');
      } else {
        const book = lower.endsWith('.csv')
          ? XLSX.read(decodeTextBufferSmart(item.bytes), { type: 'string' })
          : XLSX.read(item.bytes, { type: 'array' });
        const sheet = book.Sheets[book.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet);
        let salaryVal = wb.headSchedules.salary?.basicAndAllowances || 0;
        let bizVal = wb.headSchedules.pgbp?.netProfitAsPerBooks || 0;
        let cgVal = wb.headSchedules.capitalGains?.ltcgOthers || 0;
        let osVal = wb.headSchedules.otherSources?.fdAndBondsInterest || 0;
        let tdsVal = wb.tdsCreditClaimed || 0;
        rows.forEach((row) => {
          const key = String(row.Head || row.Field || row.Particulars || Object.values(row)[0] || '').toLowerCase();
          const val = Number(row.Amount ?? row.Value ?? Object.values(row)[1] ?? 0) || 0;
          if (key.includes('salary')) salaryVal = val;
          else if (key.includes('business') || key.includes('pgbp') || key.includes('profit')) bizVal = val;
          else if (key.includes('capital')) cgVal = val;
          else if (key.includes('other') || key.includes('interest')) osVal = val;
          else if (key.includes('tds')) tdsVal = val;
        });
        patchWb({
          headSchedules: createDefaultHeadSchedules({
            ...wb.headSchedules,
            salary: { ...createDefaultHeadSchedules().salary!, basicAndAllowances: salaryVal },
            pgbp: { ...createDefaultHeadSchedules().pgbp!, netProfitAsPerBooks: bizVal },
            capitalGains: { ...createDefaultHeadSchedules().capitalGains!, ltcgOthers: cgVal },
            otherSources: { ...createDefaultHeadSchedules().otherSources!, fdAndBondsInterest: osVal },
          }),
          tdsCreditClaimed: tdsVal,
        });
        notify(`Mapped ${rows.length} Excel row(s) into ${selectedForm} (${item.originalFileName}).`, 'success');
      }
      onMutateState?.((prev) =>
        registerRecognizedUploadIntoState(prev, {
          fileName: item.originalFileName,
          mimeType: item.mimeType || 'application/octet-stream',
          bytes: item.bytes,
          sha256Hash: item.sha256Hash,
          serverFileId: vaultRes.meta?.fileId,
          originSuiteId: 'incometax',
          sourceUploader: `${selectedForm} Forms Workbench`,
          clientCodeHint: resolvedCode !== 'CL001' ? resolvedCode : undefined,
          fyHint: fy,
          hints: {
            pan: clientObj?.pan || undefined,
            entityName: clientObj?.name || undefined,
          },
        }).nextState
      );
    } catch (err: any) {
      notify(`Import failed: ${err?.message || 'Invalid file'}`, 'error');
    }
  };

  const handleSaveAndSync = () => {
    const validatedOk = validationIssues.errors.length === 0;
    const savedWb: ItrFormWorkbenchState = {
      ...wb,
      actRegime: governingAct.governingAct,
      headSchedules: syncedHeadSchedules,
      validatedOk,
      updatedAt: new Date().toISOString(),
    };
    const existingFiling = (state.itrFilings || []).find(
      (i) => i.code === resolvedCode && i.fy === fy && i.itrForm === selectedForm
    );
    const filingSync: ItrFilingRecord = {
      id: existingFiling?.id || uid(),
      code: resolvedCode,
      fy,
      pan: clientObj?.pan || '',
      itrForm: selectedForm,
      regime: wb.taxRegime === 'Old' ? 'Old Regime' : 'New Regime (115BAC)',
      auditRequired: Boolean(wb.auditFlag44AB),
      totalIncome: activeTaxableIncome,
      taxPayable: totalTaxLiability,
      tdsAdvancePaid: totalCreditsPaid,
      refundOrPayable: netPayableOrRefund,
      dueDate: existingFiling?.dueDate || `${parseInt(fy.slice(0, 4), 10) + 1}-07-31`,
      filedDate: existingFiling?.filedDate || '',
      ackNo: existingFiling?.ackNo || '',
      eVerifyStatus: existingFiling?.eVerifyStatus || 'Pending',
      status: validatedOk ? 'Computation Ready' : existingFiling?.status || 'Not Started',
      remarks: `${governingAct.actTitle} · ${ITR_FORM_METADATA[selectedForm].statutorySection}`,
      filingSection: wb.filingSection,
      itrUWindow: selectedForm === 'ITR-U' ? wb.itrUWindow : undefined,
      additionalTax140B: selectedForm === 'ITR-U' ? additionalTax140B : undefined,
      headSchedules: syncedHeadSchedules,
    };
    onSaveWorkbench(savedWb, filingSync);
    notify(`${selectedForm} schedules saved & synced to ITR Tracker (${governingAct.actTitle}).`, 'success');
  };

  const handleDownloadJson = () => {
    setValidationRan(true);
    if (validationIssues.errors.length > 0) {
      notify(`Resolve ${validationIssues.errors.length} validation error(s) before generating notified JSON.`, 'warning');
      return;
    }
    const schema = {
      Form_ITR: selectedForm,
      AssessmentYear: governingAct.governingAct === 'ACT_2025' ? undefined : ayOf(fy),
      TaxYear: governingAct.governingAct === 'ACT_2025' ? fy : undefined,
      GoverningLegislation: governingAct.actTitle,
      SchemaVersion: governingAct.governingAct === 'ACT_2025' ? 'IT_RULES_2026_v1.0' : `AY_${ayOf(fy)}_CBDT_JSON`,
      GeneratedOn: todayISO(),
      PartA_GEN1: {
        AssesseeName: clientObj?.name || resolvedCode,
        PAN: clientObj?.pan || '',
        ResidentialStatus: wb.residentialStatus,
        FilingSection: wb.filingSection,
        RegimeOpted: wb.taxRegime === 'Old' ? 'OLD_REGIME_10IEA' : 'NEW_REGIME_115BAC_CL202',
        Form10IEAAck: wb.form10IeaAck || undefined,
        CIN: wb.companyCin || undefined,
        Trust12ABURN: wb.trust12AbUrn || undefined,
        Audit44AB: wb.auditFlag44AB ? { Form: wb.auditFormType, UDIN: wb.auditUdin } : undefined,
      },
      Schedules: {
        HeadBreakdown: taxResult.breakdown,
        FormSpecificSchedules:
          selectedForm === 'ITR-1'
            ? { HousePropertiesCount: 1, LTCG112A: taxResult.breakdown.ltcg112AGross }
            : selectedForm === 'ITR-2'
            ? {
                HousePropertiesCount: wb.housePropertiesCount,
                ScheduleFA: { ForeignAssets: wb.scheduleFaForeignAssetsValue, ForeignIncome: wb.scheduleFaForeignIncome },
                ScheduleAL: { Immovable: wb.scheduleAlImmovableValue, Movable: wb.scheduleAlMovableValue, Liabilities: wb.scheduleAlLiabilities },
              }
            : selectedForm === 'ITR-3'
            ? { BalanceSheetTotal: wb.proprietorBalanceSheetTotal, Capital: wb.proprietorBalanceSheetCapital, Depreciation32: wb.depreciation32Allowable }
            : selectedForm === 'ITR-4'
            ? { Turnover44AD: wb.pgbpTurnover, DigitalReceipts: wb.pgbpDigitalReceipts, CashReceipts: wb.pgbpCashReceipts, Vehicles44AE: { Heavy: wb.pgbp44aeHeavyVehicles, Light: wb.pgbp44aeLightVehicles } }
            : selectedForm === 'ITR-5'
            ? { Partners: wb.partnerDetailsSummary, Remuneration40b: wb.partnerRemuneration40b, AMT115JC: wb.amt115JcTax }
            : selectedForm === 'ITR-6'
            ? { CompanyType: wb.companySubType, MAT115JBBookProfit: wb.mat115JbBookProfit, RelatedPartyTxn: wb.relatedPartyTxnAmount }
            : selectedForm === 'ITR-7'
            ? { VoluntaryReceipts: wb.trustReceiptsVoluntary, Corpus11_1_d: wb.trustCorpus11_1_d, Applied85Pct: wb.trustApplication85Pct, Form10Accum: wb.trustForm10Accumulation, Anonymous115BBC: wb.trustAnonymous115Bbc }
            : { OriginalAck: wb.itrUOriginalAck, Window: wb.itrUWindow, AdditionalTax140B: additionalTax140B },
      },
      PartB_TI_TTI: {
        GrossTotalIncome: grossTotalIncome,
        TaxableIncome: activeTaxableIncome,
        TotalTaxLiability: totalTaxLiability,
        CreditsClaimed: {
          TDS: wb.tdsCreditClaimed,
          TCS: wb.tcsCreditClaimed,
          AdvanceTax: wb.advanceTaxPaid,
          SelfAssessmentTax: wb.selfAssessmentPaid,
        },
        NetTaxPayable: Math.max(0, netPayableOrRefund),
        RefundDue: Math.max(0, -netPayableOrRefund),
      },
      Verification: {
        Place: state.signer.place || 'India',
        Date: todayISO(),
        VerifiedBy: clientObj?.name || state.signer.name,
      },
    };
    const blob = new Blob([JSON.stringify(schema, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedForm}_${resolvedCode}_${fy}_${governingAct.governingAct}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Generated government-prescribed ${selectedForm} JSON (${governingAct.actTitle}).`, 'success');
  };

  const handlePrintWordOrPdf = (kind: 'word' | 'pdf') => {
    const filingSync: ItrFilingRecord = {
      id: wb.key,
      code: resolvedCode,
      fy,
      pan: clientObj?.pan || '',
      itrForm: selectedForm,
      regime: wb.taxRegime === 'Old' ? 'Old Regime' : 'New Regime (115BAC)',
      auditRequired: Boolean(wb.auditFlag44AB),
      totalIncome: activeTaxableIncome,
      taxPayable: totalTaxLiability,
      tdsAdvancePaid: totalCreditsPaid,
      refundOrPayable: netPayableOrRefund,
      dueDate: `${parseInt(fy.slice(0, 4), 10) + 1}-07-31`,
      filedDate: '',
      ackNo: '',
      eVerifyStatus: 'Pending',
      status: 'Computation Ready',
      remarks: governingAct.actTitle,
      filingSection: wb.filingSection,
      headSchedules: syncedHeadSchedules,
    };
    const matchedImport = (state.itImports || []).find(
      (im) => im.code === resolvedCode && im.fy === fy
    );
    const payload = buildItrFormPayload({
      formType: selectedForm,
      fy,
      yearMode: state.ui.yearMode,
      ty: state.ui.ty,
      firmName: state.firm?.name,
      client: clientObj as any,
      itr: filingSync,
      importLog: matchedImport,
      workbench: {
        ...wb,
        headSchedules: syncedHeadSchedules,
      },
    });
    if (kind === 'word') downloadItrFormAsWord(payload);
    else downloadItrFormAsPdf(payload);
    notify(`Downloaded ${selectedForm} draft computation (${kind.toUpperCase()}).`, 'success');
  };

  const meta = ITR_FORM_METADATA[selectedForm];

  return (
    <div className="space-y-5">
      {/* Top Form Selector Tabs (Separate Dedicated Module Per Form) */}
      <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Dedicated ITR-1 to ITR-7 &amp; ITR-U Return Modules · {governingAct.actTitle}
            </div>
            <h3 className="text-base font-extrabold text-[#0f2145] dark:text-white mt-0.5">
              {meta.officialTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{meta.eligibility}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.xlsx,.xls,.csv,.zip"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  void handleImportJsonOrExcel(e.target.files[0]);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleAutoPopulate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#d4af37]" />
              <span>Auto-Populate Client / AIS</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel / JSON</span>
            </button>
            <button
              type="button"
              onClick={handleSaveAndSync}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white text-xs font-bold border-b-2 border-[#d4af37] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#d4af37]" />
              <span>Save &amp; Sync Return</span>
            </button>
          </div>
        </div>

        {/* Dedicated 8 Form Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {ITR_FORM_TYPES.map((f) => {
            const active = selectedForm === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setSelectedForm(f);
                  setValidationRan(false);
                }}
                className={`px-3 py-2 rounded-lg border text-left transition cursor-pointer ${
                  active
                    ? 'bg-[#0f2145] text-white border-[#d4af37] shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                }`}
              >
                <div className="text-xs font-extrabold">{f}</div>
                <div className={`text-[10px] truncate ${active ? 'text-[#f5d061]' : 'text-slate-500'}`}>
                  {f === 'ITR-1'
                    ? 'Sahaj (Sal)'
                    : f === 'ITR-2'
                    ? 'Cap Gains / FA'
                    : f === 'ITR-3'
                    ? 'Business / P&L'
                    : f === 'ITR-4'
                    ? 'Sugam 44AD/ADA'
                    : f === 'ITR-5'
                    ? 'Firm / LLP'
                    : f === 'ITR-6'
                    ? 'Companies'
                    : f === 'ITR-7'
                    ? 'Trusts 12AB'
                    : 'Updated 139(8A)'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Legal Transition & Regime Bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] font-bold uppercase text-slate-500">Governing Statute</div>
            <div className="font-bold text-[#0f2145] dark:text-[#f5d061] mt-0.5">{governingAct.actTitle}</div>
            <div className="text-[10.5px] text-slate-500">{governingAct.yearLabel}</div>
          </div>
          <label className="block">
            <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Tax Regime Selection</span>
            <select
              value={wb.taxRegime}
              onChange={(e) => patchWb({ taxRegime: e.target.value as 'New' | 'Old' })}
              disabled={selectedForm === 'ITR-5' || selectedForm === 'ITR-7'}
              className="mt-1 w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-semibold"
            >
              <option value="New">New Regime (115BAC / Cl. 202 Default)</option>
              <option value="Old">Old Regime (With Ch. VI-A / 10-IEA)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Residential Status</span>
            <select
              value={wb.residentialStatus}
              onChange={(e) => patchWb({ residentialStatus: e.target.value as 'ROR' | 'RNOR' | 'NR' })}
              className="mt-1 w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-semibold"
            >
              <option value="ROR">Resident &amp; Ordinarily Resident (ROR)</option>
              <option value="RNOR">Resident Not Ordinarily Resident (RNOR)</option>
              <option value="NR">Non-Resident (NR — No 87A Rebate)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">Proceeding / Filing Sec</span>
            <select
              value={proceedingNature}
              onChange={(e) => setProceedingNature(e.target.value as any)}
              className="mt-1 w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-semibold"
            >
              <option value="Original Return / Regular Computation">Original Return / Sec 139(1)</option>
              <option value="Updated Return (ITR-U)">Updated Return / Sec 139(8A)</option>
            </select>
          </label>
        </div>
      </div>

      {/* Form-Specific Dedicated Schedules Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-4">
          {/* FORM-SPECIFIC HEADER & UNIQUE SCHEDULES */}
          {selectedForm === 'ITR-1' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-1 (SAHAJ) Dedicated Schedules — Salary, 1 House Property, Eligible LTCG 112A (&lt;= ₹1.25L) &amp; OS
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Employer Category</span>
                  <select
                    value={wb.employerCategory || 'Private'}
                    onChange={(e) => patchWb({ employerCategory: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5"
                  >
                    <option value="Private">Private Sector</option>
                    <option value="Govt">Central / State Govt</option>
                    <option value="PSU">Public Sector Undertaking</option>
                    <option value="Pensioner">Pensioner</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Gross Salary &amp; Pension (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.salary?.basicAndAllowances || 0}
                    onChange={(e) => patchSchedule('salary', { basicAndAllowances: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 10 Exempt Allowances (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.salary?.exemptAllowancesSec10 || 0}
                    onChange={(e) => patchSchedule('salary', { exemptAllowancesSec10: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">One House Property Type</span>
                  <select
                    value={wb.headSchedules.houseProperty?.propertyType || 'Self-Occupied'}
                    onChange={(e) => patchSchedule('houseProperty', { propertyType: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5"
                  >
                    <option value="Self-Occupied">Self-Occupied (1 Property)</option>
                    <option value="Let-Out">Let-Out (1 Property)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">HP Gross Rent / 24(b) Interest (₹)</span>
                  <input
                    type="number"
                    value={
                      wb.headSchedules.houseProperty?.propertyType === 'Let-Out'
                        ? wb.headSchedules.houseProperty?.grossRentReceived || 0
                        : wb.headSchedules.houseProperty?.interestBorrowedCapital24b || 0
                    }
                    onChange={(e) =>
                      wb.headSchedules.houseProperty?.propertyType === 'Let-Out'
                        ? patchSchedule('houseProperty', { grossRentReceived: Number(e.target.value) || 0 })
                        : patchSchedule('houseProperty', { interestBorrowedCapital24b: Number(e.target.value) || 0 })
                    }
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Eligible LTCG u/s 112A (&lt;= ₹1.25L)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.capitalGains?.ltcg112A || 0}
                    onChange={(e) => patchSchedule('capitalGains', { ltcg112A: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Savings / FD Interest (OS) (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.otherSources?.fdAndBondsInterest || 0}
                    onChange={(e) => patchSchedule('otherSources', { fdAndBondsInterest: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Employer NPS u/s 80CCD(2) (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.salary?.employerNps80CCD2 || 0}
                    onChange={(e) => patchSchedule('salary', { employerNps80CCD2: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 80C + 80D (Old Regime) (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.chapVIA?.sec80C || 0}
                    onChange={(e) => patchSchedule('chapVIA', { sec80C: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-2' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-2 Dedicated Schedules — Multiple HP, Full Schedule CG, Schedule FA (Foreign Assets) &amp; Schedule AL
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Salary Income (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.salary?.basicAndAllowances || 0}
                    onChange={(e) => patchSchedule('salary', { basicAndAllowances: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">No. of House Properties</span>
                  <input
                    type="number"
                    min={0}
                    value={wb.housePropertiesCount ?? 1}
                    onChange={(e) => patchWb({ housePropertiesCount: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Total Let-Out Rent (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.houseProperty?.grossRentReceived || 0}
                    onChange={(e) => patchSchedule('houseProperty', { propertyType: 'Let-Out', grossRentReceived: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">STCG u/s 111A @ 20% (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.capitalGains?.stcg111A || 0}
                    onChange={(e) => patchSchedule('capitalGains', { stcg111A: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">LTCG u/s 112A @ 12.5% (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.capitalGains?.ltcg112A || 0}
                    onChange={(e) => patchSchedule('capitalGains', { ltcg112A: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">LTCG Property / Other 112 (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.capitalGains?.ltcgOthers || 0}
                    onChange={(e) => patchSchedule('capitalGains', { ltcgOthers: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Schedule FA: Foreign Assets Value (₹)</span>
                  <input
                    type="number"
                    value={wb.scheduleFaForeignAssetsValue || 0}
                    onChange={(e) => patchWb({ scheduleFaForeignAssetsValue: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Schedule AL: Immovable + Movable (₹)</span>
                  <input
                    type="number"
                    value={wb.scheduleAlImmovableValue || 0}
                    onChange={(e) => patchWb({ scheduleAlImmovableValue: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">VDA Crypto 115BBH @ 30% (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.otherSources?.vdaCrypto115BBH || 0}
                    onChange={(e) => patchSchedule('otherSources', { vdaCrypto115BBH: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-3' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-3 Dedicated Schedules — Proprietorship BS &amp; P&amp;L, Schedule BP, Sec 32 Depreciation, Losses &amp; Tax Audit 44AB
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Gross Business Turnover (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.pgbp?.grossTurnoverOrReceipts || 0}
                    onChange={(e) => patchSchedule('pgbp', { mode: 'Regular Books', grossTurnoverOrReceipts: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Net Profit Per P&amp;L A/c (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.pgbp?.netProfitAsPerBooks || 0}
                    onChange={(e) => patchSchedule('pgbp', { mode: 'Regular Books', netProfitAsPerBooks: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">MSME 43B(h) + Disallowances (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.pgbp?.msme43BhDisallowance || 0}
                    onChange={(e) => patchSchedule('pgbp', { msme43BhDisallowance: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 32 Block Depreciation (₹)</span>
                  <input
                    type="number"
                    value={wb.depreciation32Allowable || 0}
                    onChange={(e) => patchWb({ depreciation32Allowable: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Proprietor Balance Sheet Total (₹)</span>
                  <input
                    type="number"
                    value={wb.proprietorBalanceSheetTotal || 0}
                    onChange={(e) => patchWb({ proprietorBalanceSheetTotal: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">B/F Business Loss Set-Off (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.lossesSetOff?.bfBusinessLoss || 0}
                    onChange={(e) => patchSchedule('lossesSetOff', { bfBusinessLoss: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Form 10-IEA Ack (Old Regime)</span>
                  <input
                    type="text"
                    value={wb.form10IeaAck || ''}
                    onChange={(e) => patchWb({ form10IeaAck: e.target.value })}
                    placeholder="e.g. 98214510IEA2026"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(wb.auditFlag44AB)}
                    onChange={(e) => patchWb({ auditFlag44AB: e.target.checked })}
                    className="w-4 h-4 accent-[#0f2145]"
                  />
                  <span className="font-semibold">Liable for Tax Audit u/s 44AB</span>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Form 3CB-3CD ICAI UDIN</span>
                  <input
                    type="text"
                    value={wb.auditUdin || ''}
                    onChange={(e) => patchWb({ auditUdin: e.target.value.toUpperCase() })}
                    placeholder="26123456ABCDEF1234"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-4' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-4 (SUGAM) — Presumptive Sec 44AD (6%/8% up to ₹3 Cr), Sec 44ADA (50% up to ₹75L) &amp; Sec 44AE
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Presumptive Scheme</span>
                  <select
                    value={wb.headSchedules.pgbp?.mode || 'Presumptive 44AD (6%/8%)'}
                    onChange={(e) => patchSchedule('pgbp', { mode: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-semibold"
                  >
                    <option value="Presumptive 44AD (6%/8%)">Sec 44AD (Business &lt;= ₹3 Cr)</option>
                    <option value="Presumptive 44ADA (50%)">Sec 44ADA (Profession &lt;= ₹75L)</option>
                    <option value="Presumptive 44AE (Goods Carriage)">Sec 44AE (Goods Vehicles)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Digital / Bank Turnover (6%) (₹)</span>
                  <input
                    type="number"
                    value={wb.pgbpDigitalReceipts || 0}
                    onChange={(e) => {
                      const dig = Number(e.target.value) || 0;
                      patchWb({ pgbpDigitalReceipts: dig, pgbpTurnover: dig + (wb.pgbpCashReceipts || 0) });
                    }}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Cash Turnover (8% · &lt;=5% Cap) (₹)</span>
                  <input
                    type="number"
                    value={wb.pgbpCashReceipts || 0}
                    onChange={(e) => {
                      const cash = Number(e.target.value) || 0;
                      patchWb({ pgbpCashReceipts: cash, pgbpTurnover: (wb.pgbpDigitalReceipts || 0) + cash });
                    }}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                {wb.headSchedules.pgbp?.mode === 'Presumptive 44AE (Goods Carriage)' && (
                  <>
                    <label className="block">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">Heavy Vehicles (₹12,000/mo)</span>
                      <input
                        type="number"
                        value={wb.pgbp44aeHeavyVehicles || 0}
                        onChange={(e) => patchWb({ pgbp44aeHeavyVehicles: Number(e.target.value) || 0 })}
                        className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">Other Vehicles (₹7,500/mo)</span>
                      <input
                        type="number"
                        value={wb.pgbp44aeLightVehicles || 0}
                        onChange={(e) => patchWb({ pgbp44aeLightVehicles: Number(e.target.value) || 0 })}
                        className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                      />
                    </label>
                  </>
                )}
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Bank IFSC Code</span>
                  <input
                    type="text"
                    value={wb.bankIfsc || ''}
                    onChange={(e) => patchWb({ bankIfsc: e.target.value.toUpperCase() })}
                    placeholder="HDFC0000123"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Refund Bank A/c Number</span>
                  <input
                    type="text"
                    value={wb.bankAccountMasked || ''}
                    onChange={(e) => patchWb({ bankAccountMasked: e.target.value })}
                    placeholder="XXXX-XXXX-9012"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-5' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-5 Dedicated Schedules — Firm / LLP / AOP / BOI, Partners Share Ratio, Sec 40(b) Remuneration &amp; AMT 115JC
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="sm:col-span-2 block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Partners / Members Share Ratio &amp; PAN Summary</span>
                  <input
                    type="text"
                    value={wb.partnerDetailsSummary || ''}
                    onChange={(e) => patchWb({ partnerDetailsSummary: e.target.value })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Net Book Profit (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.pgbp?.netProfitAsPerBooks || 0}
                    onChange={(e) => patchSchedule('pgbp', { mode: 'Regular Books', netProfitAsPerBooks: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Partner Remuneration u/s 40(b) (₹)</span>
                  <input
                    type="number"
                    value={wb.partnerRemuneration40b || 0}
                    onChange={(e) => patchWb({ partnerRemuneration40b: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Partner Interest @ 12% Max (₹)</span>
                  <input
                    type="number"
                    value={wb.partnerInterest40b || 0}
                    onChange={(e) => patchWb({ partnerInterest40b: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Schedule AMT u/s 115JC Tax (₹)</span>
                  <input
                    type="number"
                    value={wb.amt115JcTax || 0}
                    onChange={(e) => patchWb({ amt115JcTax: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-6' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-6 Corporate Return — Company Regime (115BAA 22% / Regular / Foreign 35%), Schedule III, MAT 115JB &amp; Related Parties
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Company Classification</span>
                  <select
                    value={wb.companySubType || 'Domestic 115BAA (22%)'}
                    onChange={(e) => patchWb({ companySubType: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-semibold"
                  >
                    <option value="Domestic 115BAA (22%)">Domestic Co. u/s 115BAA (22%)</option>
                    <option value="Domestic Regular">Domestic Co. Regular (25% / 30%)</option>
                    <option value="Domestic 115BAB (15%)">Manufacturing Co. 115BAB (15%)</option>
                    <option value="Foreign Company (35%)">Foreign Company (35%)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Corporate Identity No. (CIN)</span>
                  <input
                    type="text"
                    value={wb.companyCin || ''}
                    onChange={(e) => patchWb({ companyCin: e.target.value.toUpperCase() })}
                    placeholder="U72900MH2020PTC123456"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Schedule BP Net Profit (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.pgbp?.netProfitAsPerBooks || 0}
                    onChange={(e) => patchSchedule('pgbp', { mode: 'Regular Books', netProfitAsPerBooks: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sec 32 Corporate Depreciation (₹)</span>
                  <input
                    type="number"
                    value={wb.depreciation32Allowable || 0}
                    onChange={(e) => patchWb({ depreciation32Allowable: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">MAT Book Profit u/s 115JB (₹)</span>
                  <input
                    type="number"
                    value={wb.mat115JbBookProfit || 0}
                    onChange={(e) => patchWb({ mat115JbBookProfit: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Related-Party Transactions (₹)</span>
                  <input
                    type="number"
                    value={wb.relatedPartyTxnAmount || 0}
                    onChange={(e) => patchWb({ relatedPartyTxnAmount: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-7' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-7 Dedicated Schedules — Charitable / Religious Trust (12AB), 85% Application, Form 10 Accumulation &amp; Form 10B/10BB
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">12AB / 10(23C) Reg. URN</span>
                  <input
                    type="text"
                    value={wb.trust12AbUrn || ''}
                    onChange={(e) => patchWb({ trust12AbUrn: e.target.value.toUpperCase() })}
                    placeholder="AABTT1234FE20214"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Voluntary &amp; General Receipts (₹)</span>
                  <input
                    type="number"
                    value={wb.trustReceiptsVoluntary || 0}
                    onChange={(e) => patchWb({ trustReceiptsVoluntary: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Exempt Corpus Donations 11(1)(d) (₹)</span>
                  <input
                    type="number"
                    value={wb.trustCorpus11_1_d || 0}
                    onChange={(e) => patchWb({ trustCorpus11_1_d: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Applied Revenue + Capital (85% Rule)</span>
                  <input
                    type="number"
                    value={wb.trustApplication85Pct || 0}
                    onChange={(e) => patchWb({ trustApplication85Pct: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Form 10 Accumulation Sec 11(2) (₹)</span>
                  <input
                    type="number"
                    value={wb.trustForm10Accumulation || 0}
                    onChange={(e) => patchWb({ trustForm10Accumulation: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Anonymous Donations 115BBC @ 30% (₹)</span>
                  <input
                    type="number"
                    value={wb.trustAnonymous115Bbc || 0}
                    onChange={(e) => patchWb({ trustAnonymous115Bbc: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Audit Form (10B / 10BB) &amp; UDIN</span>
                  <input
                    type="text"
                    value={wb.auditUdin || ''}
                    onChange={(e) => patchWb({ auditUdin: e.target.value.toUpperCase() })}
                    placeholder="Form 10B / 10BB UDIN"
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {selectedForm === 'ITR-U' && (
            <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061] border-b border-slate-200 dark:border-slate-800 pb-2">
                ITR-U Updated Return u/s 139(8A) / Cl. 263(6) — 48-Month Window &amp; Sec 140B Additional Tax
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Filing Delay Window (Sec 140B)</span>
                  <select
                    value={wb.itrUWindow || '0-12m (25%)'}
                    onChange={(e) => patchWb({ itrUWindow: e.target.value as any })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-semibold"
                  >
                    <option value="0-12m (25%)">Up to 12 Months (+25% Addl. Tax)</option>
                    <option value="12-24m (50%)">12 to 24 Months (+50% Addl. Tax)</option>
                    <option value="24-36m (60%)">24 to 36 Months (+60% Addl. Tax)</option>
                    <option value="36-48m (70%)">36 to 48 Months (+70% Addl. Tax)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Original Return Ack No.</span>
                  <input
                    type="text"
                    value={wb.itrUOriginalAck || ''}
                    onChange={(e) => patchWb({ itrUOriginalAck: e.target.value })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Additional Income Disclosed (₹)</span>
                  <input
                    type="number"
                    value={wb.headSchedules.otherSources?.otherMiscIncome || 0}
                    onChange={(e) => patchSchedule('otherSources', { otherMiscIncome: Number(e.target.value) || 0 })}
                    className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Elaborated 5-Head PART B-TI & PART B-TTI Computation Statement (All ITR Forms) */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061]">
                  PART B-TI &amp; PART B-TTI – ELABORATED 5-HEAD COMPUTATION OF TOTAL INCOME &amp; TAX LIABILITY
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Itemized Salaries, House Property, PGBP, Capital Gains &amp; Other Sources with CYLA/BFLA Loss Set-Off, Ch. VI-A &amp; Tax Calculation ({selectedForm} · {governingAct.actTitle})
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">
                Active Regime: {wb.taxRegime}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <tr>
                    <th className="py-2 px-4">Statutory Head / Detailed Sub-Schedule Line Item</th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Old Regime (₹)</th>
                    <th className="py-2 px-4 text-right whitespace-nowrap">New 115BAC / Applicable (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {livePartBTiRows.map((r, idx) => {
                    if (r.rowType === 'group') {
                      return (
                        <tr
                          key={`wb-grp-${idx}`}
                          className="bg-[#0f2145]/5 dark:bg-slate-800/80 font-extrabold text-[11px] text-[#0f2145] dark:text-[#f5d061]"
                        >
                          <td colSpan={3} className="py-2 px-4">
                            {r.label}
                            {r.citation && (
                              <span className="ml-2 font-mono font-normal text-[10px] text-slate-500 dark:text-slate-400">
                                ({r.citation})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    }
                    const cls =
                      r.rowType === 'net'
                        ? 'bg-amber-50 dark:bg-amber-950/30 font-black text-slate-900 dark:text-white'
                        : r.rowType === 'total' || r.rowType === 'subtotal'
                        ? 'bg-slate-50 dark:bg-slate-900/60 font-bold text-[#0f2145] dark:text-[#f5d061]'
                        : r.rowType === 'deduction'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-200';
                    return (
                      <tr key={`wb-row-${idx}`} className={cls}>
                        <td className="py-1.5 px-4">
                          <span>{r.label}</span>
                          {r.citation && (
                            <span className="ml-1.5 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                              [{r.citation}]
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono whitespace-nowrap">
                          {r.oldVal.replace(/^Rs\.\s?/, '₹ ')}
                        </td>
                        <td className="py-1.5 px-4 text-right font-mono whitespace-nowrap">
                          {r.newVal.replace(/^Rs\.\s?/, '₹ ')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Common Tax Credits & Previous Year Comparison Strip */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="text-sm font-extrabold text-[#0f2145] dark:text-white">
                Tax Paid Credits (TDS / TCS / Advance Tax / Self-Assessment) &amp; Previous-Year Comparison
              </h4>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">TDS Credits (26AS/AIS)</span>
                <input
                  type="number"
                  value={wb.tdsCreditClaimed || 0}
                  onChange={(e) => patchWb({ tdsCreditClaimed: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">TCS Credits (27D)</span>
                <input
                  type="number"
                  value={wb.tcsCreditClaimed || 0}
                  onChange={(e) => patchWb({ tcsCreditClaimed: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Advance Tax Paid</span>
                <input
                  type="number"
                  value={wb.advanceTaxPaid || 0}
                  onChange={(e) => patchWb({ advanceTaxPaid: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Self-Assessment (Ch. 280)</span>
                <input
                  type="number"
                  value={wb.selfAssessmentPaid || 0}
                  onChange={(e) => patchWb({ selfAssessmentPaid: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-500">Previous Year Total Income (₹)</span>
                <input
                  type="number"
                  value={wb.prevYearIncome || 0}
                  onChange={(e) => patchWb({ prevYearIncome: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-500">Previous Year Tax Paid (₹)</span>
                <input
                  type="number"
                  value={wb.prevYearTax || 0}
                  onChange={(e) => patchWb({ prevYearTax: Number(e.target.value) || 0 })}
                  className="mt-1 w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-md px-2.5 py-1.5 font-mono"
                />
              </label>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-center">
                <div className="text-[10.5px] text-slate-500">YoY Income Variance</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {wb.prevYearIncome
                    ? `${activeTaxableIncome >= wb.prevYearIncome ? '+' : ''}₹ ${(activeTaxableIncome - wb.prevYearIncome).toLocaleString('en-IN')}`
                    : 'Enter PY figures for comparison'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Computation Summary, Validator & Schema Export Column */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-gradient-to-b from-[#fffdf7] to-white text-slate-900 rounded-xl border border-amber-200 border-b-2 border-b-[#d4af37] p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#9a6b06]">
                {selectedForm} Draft Computation
              </span>
              <span className="text-[11px] text-[#1e3a8a] font-bold font-mono">
                {governingAct.governingAct === 'ACT_2025' ? `TY ${fy}` : `AY ${ayOf(fy)}`}
              </span>
            </div>
            <div className="space-y-2 text-xs pt-1">
              <div className="pb-2 border-b border-amber-200/70 space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span>1. Salaries (Net of 10 &amp; 16)</span>
                  <span className="font-mono tabular-nums text-slate-900">₹ {taxResult.breakdown.salaryNet.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>2. House Property (Sch. HP)</span>
                  <span className="font-mono tabular-nums text-slate-900">₹ {taxResult.breakdown.hpNet.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>3. Business / Profession (BP)</span>
                  <span className="font-mono tabular-nums text-slate-900">₹ {taxResult.breakdown.pgbpComputedNet.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>4. Capital Gains (111A/112A/112)</span>
                  <span className="font-mono tabular-nums text-slate-900">₹ {taxResult.breakdown.cgNet.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>5. Other Sources (57/115BBH)</span>
                  <span className="font-mono tabular-nums text-slate-900">₹ {taxResult.breakdown.osNet.toLocaleString('en-IN')}</span>
                </div>
                {taxResult.breakdown.lossesSetOffApplied > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Less: CYLA / BFLA Losses</span>
                    <span className="font-mono tabular-nums">- ₹ {taxResult.breakdown.lossesSetOffApplied.toLocaleString('en-IN')}</span>
                  </div>
                )}
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Gross Total Income</span>
                <span className="font-mono tabular-nums text-slate-900 font-semibold">
                  ₹ {grossTotalIncome.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Net Taxable Income ({wb.taxRegime})</span>
                <span className="font-mono tabular-nums text-slate-900 font-bold">
                  ₹ {activeTaxableIncome.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Slab Tax + Special Rate Tax</span>
                <span className="font-mono tabular-nums text-slate-900">
                  ₹ {((wb.taxRegime === 'Old' ? taxResult.comparison.oldBaseTax : taxResult.comparison.newBaseTax) || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Less: 87A · Add: Surcharge &amp; 4% HEC</span>
                <span className="font-mono tabular-nums text-slate-900 font-semibold">
                  ₹ {taxResult.activeRegimeTax.toLocaleString('en-IN')}
                </span>
              </div>
              {selectedForm === 'ITR-U' && (
                <div className="flex justify-between text-[#9a6b06] font-semibold">
                  <span>Addl. Tax u/s 140B ({wb.itrUWindow})</span>
                  <span className="font-mono tabular-nums">
                    ₹ {additionalTax140B.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Less: TDS + TCS + Advance + SA</span>
                <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                  - ₹ {totalCreditsPaid.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="pt-2 border-t border-amber-200 flex justify-between items-baseline">
                <span className="font-bold text-[#1e3a8a]">
                  {netPayableOrRefund >= 0 ? 'Net Tax Payable' : 'Refund Claimable'}
                </span>
                <span className="text-lg font-black font-mono tabular-nums text-slate-900">
                  ₹ {Math.abs(netPayableOrRefund).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#f5d061] hover:bg-[#e5c158] text-slate-900 border border-[#d4af37] text-xs font-extrabold cursor-pointer"
              >
                <FileJson className="w-4 h-4" />
                <span>Validate &amp; Export Notified {selectedForm} JSON</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintWordOrPdf('pdf')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#1d4ed8]" />
                <span>PDF Draft</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintWordOrPdf('word')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#1d4ed8]" />
                <span>Word (.doc)</span>
              </button>
            </div>
          </div>

          {/* Eligibility & Missing Schedules Validator Panel */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0f2145] dark:text-[#d4af37]" />
                <span>{selectedForm} Field &amp; Eligibility Validation</span>
              </span>
              <button
                type="button"
                onClick={() => setValidationRan(true)}
                className="text-[11px] font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
              >
                Run Check
              </button>
            </div>

            {validationIssues.errors.length === 0 && validationIssues.missingSchedules.length === 0 ? (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All {selectedForm} eligibility &amp; schedule checks passed for {governingAct.actTitle}.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {validationIssues.errors.map((err, i) => (
                  <div key={i} className="p-2 rounded bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{err}</span>
                  </div>
                ))}
                {validationIssues.missingSchedules.map((ms, i) => (
                  <div key={i} className="p-2 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200">
                    Missing Schedule: {ms}
                  </div>
                ))}
              </div>
            )}

            {validationIssues.warnings.map((w, i) => (
              <div key={i} className="text-[11px] text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                Note: {w}
              </div>
            ))}

            {validationRan && validationIssues.errors.length === 0 && (
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Schema verified cleanly for e-Filing export.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
