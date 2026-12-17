import React, { useState, useMemo, useEffect } from 'react';
import {
  AppState,
  HeadOfIncomeSchedules,
  ItrFilingRecord,
  SuiteId,
  TaxComputationRecord,
  ItrFormType,
  ItrFilingStatus,
} from '../types';
import { TaxComputationWorkbookView } from './TaxComputationWorkbookView';
import { FirmLlpAdvanceTaxCalculator } from './tax/FirmLlpAdvanceTaxCalculator';
import {
  ITR_FORM_TYPES,
  ITR_FILING_STATUSES,
  computeHeadOfIncomeTotals,
  computeOldVsNewTax,
  computeSec140BAdditionalTax,
  createDefaultHeadSchedules,
} from '../utils/practiceSuites';
import {
  ITR_FORM_METADATA,
  buildItrFormPayload,
  downloadItrFormAsPdf,
  downloadItrFormAsWord,
} from '../utils/itrFormExport';
import { fmtD, uid, ayOf, is2025Act } from '../utils/tds';
import {
  AlertTriangle,
  ArrowRightLeft,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

type IncomeTaxTrackerSubTab = 'itr' | 'engine' | 'workbook' | 'adv_tax_firm';

interface ForcedSubTabState {
  tab: IncomeTaxTrackerSubTab;
  nonce: number;
  compId?: string;
  clientCode?: string;
  workbookSubView?: 'page1' | 'page2' | 'working_paper' | 'workflow' | 'rate_engine' | 'schedules_2025';
}

interface IncomeTaxTabProps {
  state: AppState;
  initialSubTab?: IncomeTaxTrackerSubTab;
  forcedSubTab?: ForcedSubTabState;
  onAddItr: (rec: ItrFilingRecord) => void;
  onUpdateItr: (rec: ItrFilingRecord) => void;
  onDeleteItr: (id: string) => void;
  onSaveComputation: (comp: TaxComputationRecord) => void;
  onDeleteComputation: (id: string) => void;
  onPrintTab: () => void;
  onNavigateInternalTab?: (tab: string) => void;
  onNavigateSuite?: (suiteId: SuiteId, subTab?: string) => void;
  onOpenFormStudio?: () => void;
}

function inferTaxCategoryFromClient(
  constitution?: string,
  category?: string
): TaxComputationRecord['category'] {
  const s = `${constitution || ''} ${category || ''}`.toLowerCase();
  if (s.includes('company') || s.includes('corporate') || s.includes('pvt') || s.includes('ltd')) {
    return 'Domestic Company';
  }
  if (s.includes('firm') || s.includes('llp') || s.includes('partner')) {
    return 'Firm / LLP';
  }
  return 'Individual (<60)';
}

function makeBlankCalcForm(
  code: string,
  fy: string,
  assesseeName = '',
  pan = '',
  category: TaxComputationRecord['category'] = 'Individual (<60)'
): TaxComputationRecord {
  return {
    id: uid(),
    code,
    fy,
    assesseeName,
    pan,
    category,
    salaryIncome: 0,
    housePropertyIncome: 0,
    businessIncome: 0,
    capitalGains: 0,
    otherSources: 0,
    deductions80C: 0,
    deductions80D: 0,
    deductionsOther: 0,
    tdsAndAdvanceTax: 0,
    advanceTaxPaid: 0,
    selfAssessmentTax: 0,
    interest234A: 0,
    interest234B: 0,
    interest234C: 0,
    recommendedRegime: 'New',
    oldRegimeTax: 0,
    newRegimeTax: 0,
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}

export const IncomeTaxTab: React.FC<IncomeTaxTabProps> = ({
  state,
  initialSubTab = 'itr',
  forcedSubTab,
  onAddItr,
  onUpdateItr,
  onDeleteItr,
  onSaveComputation,
  onDeleteComputation,
  onPrintTab,
  onNavigateInternalTab,
  onNavigateSuite,
  onOpenFormStudio,
}) => {
  const { ui, deductors, clients = [] } = state;
  const itrFilings = state.itrFilings || [];
  const taxComputations = state.taxComputations || [];

  const is2025 = is2025Act(ui.yearMode === 'ty' ? ui.ty : ui.fy, ui.yearMode || 'fy');
  const [subTab, setSubTab] = useState<IncomeTaxTrackerSubTab>(forcedSubTab?.tab || initialSubTab);
  const [workbookSubView, setWorkbookSubView] = useState<
    'page1' | 'page2' | 'working_paper' | 'workflow' | 'rate_engine' | 'schedules_2025'
  >(forcedSubTab?.workbookSubView || 'page1');
  const [showAllFys, setShowAllFys] = useState(false);
  const [showHeadSchedules, setShowHeadSchedules] = useState(true);
  const [activeHeadSchedule, setActiveHeadSchedule] = useState<
    'salary' | 'houseProperty' | 'pgbp' | 'capitalGains' | 'otherSources' | 'losses' | 'chapVIA'
  >('salary');
  const [exportTargetForm, setExportTargetForm] = useState<ItrFormType>('ITR-3');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [itrModal, setItrModal] = useState<ItrFilingRecord | null>(null);
  const [itrSheetModal, setItrSheetModal] = useState<ItrFilingRecord | null>(null);
  const [deleteItrConfirm, setDeleteItrConfirm] = useState<ItrFilingRecord | null>(null);
  const [deleteCompConfirm, setDeleteCompConfirm] = useState<TaxComputationRecord | null>(null);
  const [compSheetModal, setCompSheetModal] = useState<TaxComputationRecord | null>(null);
  const [formNotice, setFormNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const itClients = useMemo(() => {
    const itCodes = new Set<string>([
      ...itrFilings.map((i) => i.code),
      ...taxComputations.map((c) => c.code),
      ...(state.itImports || []).map((im) => im.code),
    ]);
    return clients.filter((c) => c.suitesActive?.incometax === true || itCodes.has(c.code));
  }, [clients, itrFilings, taxComputations, state.itImports]);

  const defaultClientCode = ui.client || itClients[0]?.code || '';
  const selectedClientMaster =
    itClients.find((c) => c.code === ui.client) || clients.find((c) => c.code === ui.client);
  const selectedDed = deductors.find((d) => d.code === ui.client);

  const fyItrs = useMemo(
    () =>
      itrFilings.filter(
        (it) => (showAllFys || it.fy === ui.fy) && (!ui.client || it.code === ui.client)
      ),
    [itrFilings, ui.fy, ui.client, showAllFys]
  );

  const fyComps = useMemo(
    () =>
      taxComputations.filter(
        (c) => (showAllFys || c.fy === ui.fy) && (!ui.client || c.code === ui.client)
      ),
    [taxComputations, ui.fy, ui.client, showAllFys]
  );

  const [calcForm, setCalcForm] = useState<TaxComputationRecord>(() => {
    const initialSaved = ui.client
      ? taxComputations.find((c) => c.fy === ui.fy && c.code === ui.client)
      : taxComputations.find((c) => c.fy === ui.fy);
    if (initialSaved) return initialSaved;
    const cl = deductors.find((d) => d.code === defaultClientCode);
    const cm = clients.find((c) => c.code === defaultClientCode);
    return makeBlankCalcForm(
      defaultClientCode,
      ui.fy,
      cl?.name || cm?.name || '',
      cl?.pan || cm?.pan || '',
      inferTaxCategoryFromClient(cm?.constitution || cl?.entityType, cm?.category)
    );
  });

  useEffect(() => {
    if (!forcedSubTab) return;
    setSubTab(forcedSubTab.tab);
    if (forcedSubTab.workbookSubView) {
      setWorkbookSubView(forcedSubTab.workbookSubView);
    }
    if (forcedSubTab.tab === 'engine') {
      const targetComp =
        (forcedSubTab.compId && taxComputations.find((c) => c.id === forcedSubTab.compId)) ||
        (forcedSubTab.clientCode &&
          taxComputations.find(
            (c) => c.code === forcedSubTab.clientCode && c.fy === ui.fy
          )) ||
        (forcedSubTab.clientCode &&
          taxComputations.find((c) => c.code === forcedSubTab.clientCode));
      if (targetComp) {
        setCalcForm(targetComp);
      } else if (forcedSubTab.clientCode) {
        const cl = deductors.find((d) => d.code === forcedSubTab.clientCode);
        const cm = clients.find((c) => c.code === forcedSubTab.clientCode);
        setCalcForm(
          makeBlankCalcForm(
            forcedSubTab.clientCode,
            ui.fy,
            cl?.name || cm?.name || '',
            cl?.pan || cm?.pan || '',
            inferTaxCategoryFromClient(cm?.constitution || cl?.entityType, cm?.category)
          )
        );
      }
    }
  }, [forcedSubTab?.nonce]);

  const activeSavedComp = ui.client
    ? fyComps.find((c) => c.code === ui.client)
    : fyComps.find((c) => c.id === calcForm.id) || fyComps[0];

  useEffect(() => {
    if (ui.client) {
      const savedForClient = fyComps.find((c) => c.code === ui.client);
      if (savedForClient) {
        setCalcForm(savedForClient);
      } else {
        setCalcForm(
          makeBlankCalcForm(
            ui.client,
            ui.fy,
            selectedDed?.name || selectedClientMaster?.name || '',
            selectedDed?.pan || selectedClientMaster?.pan || '',
            inferTaxCategoryFromClient(
              selectedClientMaster?.constitution || selectedDed?.entityType,
              selectedClientMaster?.category
            )
          )
        );
      }
    } else if (fyComps.length > 0) {
      const matchingCurrent = fyComps.find((c) => c.id === calcForm.id);
      setCalcForm(matchingCurrent || fyComps[0]);
    }
  }, [ui.client, ui.fy, fyComps.length, activeSavedComp?.id, activeSavedComp?.updatedAt]);

  const headSchedules = useMemo(
    () => createDefaultHeadSchedules(calcForm.headSchedules),
    [calcForm.headSchedules]
  );

  const headBreakdown = useMemo(
    () => computeHeadOfIncomeTotals(calcForm.headSchedules, calcForm.category),
    [calcForm.headSchedules, calcForm.category]
  );

  const updateHeadSchedules = (mutator: (prev: HeadOfIncomeSchedules) => HeadOfIncomeSchedules) => {
    setCalcForm((prev) => {
      const nextSchedules = mutator(createDefaultHeadSchedules(prev.headSchedules));
      const bd = computeHeadOfIncomeTotals(nextSchedules, prev.category);
      return {
        ...prev,
        headSchedules: nextSchedules,
        salaryIncome: bd.salaryNet,
        housePropertyIncome: bd.hpNet,
        businessIncome: bd.pgbpComputedNet,
        capitalGains: bd.cgNet,
        otherSources: bd.osNet,
        deductions80C: bd.deductions80C,
        deductions80D: bd.deductions80D,
        deductionsOther: bd.deductionsOther,
      };
    });
  };

  const handleLoadSchedulesFromSummary = () => {
    updateHeadSchedules((s) => ({
      ...s,
      salary: {
        ...s.salary!,
        basicAndAllowances: calcForm.salaryIncome || 0,
        perquisitesAndProfits: 0,
        exemptAllowancesSec10: 0,
        entertainmentAllowance16ii: 0,
        professionalTax16iii: 0,
      },
      houseProperty: {
        ...s.houseProperty!,
        propertyType: (calcForm.housePropertyIncome || 0) >= 0 ? 'Let-Out' : 'Self-Occupied',
        grossRentReceived: (calcForm.housePropertyIncome || 0) > 0 ? Math.round((calcForm.housePropertyIncome || 0) / 0.7) : 0,
        interestBorrowedCapital24b: (calcForm.housePropertyIncome || 0) < 0 ? Math.abs(calcForm.housePropertyIncome || 0) : 0,
      },
      pgbp: {
        ...s.pgbp!,
        mode: 'Regular Books',
        netProfitAsPerBooks: calcForm.businessIncome || 0,
        disallowancesSec37_40a_43Bh: 0,
        depreciationSec32: 0,
      },
      capitalGains: {
        ...s.capitalGains!,
        stcg111A: 0,
        stcgOthers: 0,
        ltcg112A: 0,
        ltcgOthers: calcForm.capitalGains || 0,
        exemptionsSec54_54F: 0,
      },
      otherSources: {
        ...s.otherSources!,
        otherMiscIncome: calcForm.otherSources || 0,
      },
      chapVIA: {
        ...s.chapVIA!,
        sec80C: calcForm.deductions80C || 0,
        sec80D: calcForm.deductions80D || 0,
        otherVia: calcForm.deductionsOther || 0,
      },
    }));
    setFormNotice({
      type: 'success',
      text: 'Initialized detailed 5-Head & Chapter VI-A schedules from summary figures.',
    });
  };

  const comparison = useMemo(() => computeOldVsNewTax(calcForm), [calcForm]);
  const totalInterest =
    (calcForm.interest234A || 0) + (calcForm.interest234B || 0) + (calcForm.interest234C || 0);
  const recommendedBaseTax =
    comparison.recommended === 'New' ? comparison.newTotalTax : comparison.oldTotalTax;
  const oldNetPayable = comparison.oldTotalTax + totalInterest - (calcForm.tdsAndAdvanceTax || 0);
  const newNetPayable = comparison.newTotalTax + totalInterest - (calcForm.tdsAndAdvanceTax || 0);
  const recommendedNetPayable = recommendedBaseTax + totalInterest - (calcForm.tdsAndAdvanceTax || 0);

  const activeLinkedItr = useMemo(
    () =>
      itrFilings.find(
        (i) =>
          (calcForm.linkedItrId && i.id === calcForm.linkedItrId) ||
          (calcForm.code && i.code === calcForm.code && i.fy === (calcForm.fy || ui.fy)) ||
          (calcForm.pan && i.pan === calcForm.pan && i.fy === (calcForm.fy || ui.fy))
      ),
    [itrFilings, calcForm.linkedItrId, calcForm.code, calcForm.pan, calcForm.fy, ui.fy]
  );

  useEffect(() => {
    if (activeLinkedItr?.itrForm) {
      setExportTargetForm(activeLinkedItr.itrForm);
      return;
    }
    if (calcForm.category === 'Domestic Company') setExportTargetForm('ITR-6');
    else if (calcForm.category === 'Firm / LLP') setExportTargetForm('ITR-5');
    else if ((calcForm.headSchedules?.pgbp?.mode || '').includes('Presumptive')) setExportTargetForm('ITR-4');
    else if ((calcForm.businessIncome || 0) > 0) setExportTargetForm('ITR-3');
    else if ((calcForm.capitalGains || 0) > 0) setExportTargetForm('ITR-2');
    else setExportTargetForm('ITR-1');
  }, [activeLinkedItr?.id, calcForm.category, calcForm.businessIncome, calcForm.capitalGains, calcForm.headSchedules?.pgbp?.mode]);

  const openNewItr = () => {
    const cl = deductors.find((d) => d.code === defaultClientCode);
    const cm = clients.find((c) => c.code === defaultClientCode);
    setItrModal({
      id: uid(),
      code: defaultClientCode,
      fy: ui.fy,
      pan: cl?.pan || cm?.pan || '',
      itrForm: 'ITR-3',
      regime: 'New Regime (115BAC)',
      filingSection: 'Sec 139(1) - Original',
      itrUWindow: '0-12m (25%)',
      additionalTax140B: 0,
      auditRequired: false,
      totalIncome: 0,
      taxPayable: 0,
      tdsAdvancePaid: 0,
      dueDate: '',
      filedDate: '',
      ackNo: '',
      eVerifyStatus: 'Pending',
      status: 'Not Started',
      headSummary: {
        salary: 0,
        houseProperty: 0,
        pgbp: 0,
        capitalGains: 0,
        otherSources: 0,
        chapVIA: 0,
      },
      remarks: '',
    });
  };

  const handleSaveCurrentComputation = () => {
    setFormNotice(null);
    if (!calcForm.assesseeName.trim() && !calcForm.code) {
      setFormNotice({ type: 'error', text: 'Enter Assessee Name or select a Client before saving.' });
      return;
    }
    const existingSaved = taxComputations.some((c) => c.id === calcForm.id);
    const payload: TaxComputationRecord = {
      ...calcForm,
      fy: calcForm.fy || ui.fy,
      recommendedRegime: comparison.recommended,
      oldRegimeTax: comparison.oldTotalTax,
      newRegimeTax: comparison.newTotalTax,
      updatedAt: new Date().toISOString(),
    };
    onSaveComputation(payload);
    setCalcForm(payload);
    setFormNotice({
      type: 'success',
      text: `${existingSaved ? 'Updated' : 'Saved'} ICAI Tax Computation for ${payload.assesseeName || payload.code} (${comparison.recommended} Regime recommended).`,
    });
  };

  const handleSyncComputationToItr = (exportAction?: 'word' | 'pdf') => {
    setFormNotice(null);
    const code = calcForm.code || defaultClientCode || 'CUSTOM';
    const targetFy = calcForm.fy || ui.fy;
    const taxableIncome =
      comparison.recommended === 'New' ? comparison.newTaxableIncome : comparison.oldTaxableIncome;
    const totalTaxPlusInt = recommendedBaseTax + totalInterest;
    const credits = calcForm.tdsAndAdvanceTax || 0;
    const syncedItr: ItrFilingRecord = activeLinkedItr
      ? {
          ...activeLinkedItr,
          pan: calcForm.pan || activeLinkedItr.pan,
          itrForm: exportTargetForm || activeLinkedItr.itrForm,
          regime: comparison.recommended === 'New' ? 'New Regime (115BAC)' : 'Old Regime',
          totalIncome: taxableIncome,
          taxPayable: totalTaxPlusInt,
          tdsAdvancePaid: credits,
          refundOrPayable: totalTaxPlusInt - credits,
          status: activeLinkedItr.status === 'Not Started' ? 'Computation Ready' : activeLinkedItr.status,
          remarks: `Synced from 5-Head Computation (GTI Rs. ${comparison.grossTotalIncome.toLocaleString('en-IN')})`,
        }
      : {
          id: uid(),
          code,
          fy: targetFy,
          pan: calcForm.pan || '',
          itrForm: exportTargetForm,
          regime: comparison.recommended === 'New' ? 'New Regime (115BAC)' : 'Old Regime',
          auditRequired: calcForm.businessIncome > 10000000,
          totalIncome: taxableIncome,
          taxPayable: totalTaxPlusInt,
          tdsAdvancePaid: credits,
          refundOrPayable: totalTaxPlusInt - credits,
          dueDate: '',
          filedDate: '',
          ackNo: '',
          eVerifyStatus: 'Pending',
          status: 'Computation Ready',
          remarks: `Created from 5-Head ICAI Tax Computation Engine`,
        };

    if (activeLinkedItr) onUpdateItr(syncedItr);
    else onAddItr(syncedItr);

    const savedComp: TaxComputationRecord = {
      ...calcForm,
      code,
      fy: targetFy,
      linkedItrId: syncedItr.id,
      recommendedRegime: comparison.recommended,
      oldRegimeTax: comparison.oldTotalTax,
      newRegimeTax: comparison.newTotalTax,
      updatedAt: new Date().toISOString(),
    };
    onSaveComputation(savedComp);
    setCalcForm(savedComp);

    const cl =
      deductors.find((d) => d.code === code) ||
      clients.find((c) => c.code === code);
    if (exportAction) {
      const payload = buildItrFormPayload({
        formType: syncedItr.itrForm,
        fy: targetFy,
        firmName: state.firm.name,
        client: cl,
        itr: syncedItr,
        comp: savedComp,
      });
      if (exportAction === 'word') downloadItrFormAsWord(payload);
      else downloadItrFormAsPdf(payload);
    }

    setFormNotice({
      type: 'success',
      text: `Synced 5-Head computation to ${syncedItr.itrForm} (AY ${ayOf(targetFy)})${exportAction ? ` & exported ${exportAction.toUpperCase()}` : ''}.`,
    });
  };

  const handleResetToBlank = () => {
    const cl = deductors.find((d) => d.code === defaultClientCode);
    const cm = clients.find((c) => c.code === defaultClientCode);
    setCalcForm(
      makeBlankCalcForm(
        defaultClientCode,
        ui.fy,
        cl?.name || cm?.name || '',
        cl?.pan || cm?.pan || '',
        inferTaxCategoryFromClient(cm?.constitution || cl?.entityType, cm?.category)
      )
    );
    setFormNotice(null);
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#0f2145] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">
            ITR Filings ({showAllFys ? 'All AYs' : `AY ${ayOf(ui.fy)}`})
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#0f2145] dark:text-[#f5d061] tabular-nums">{fyItrs.length}</span>
            <span className="text-[11px] text-emerald-700 font-semibold">
              {fyItrs.filter((x) => x.status === 'e-Verified' || x.status === 'Processed u/s 143(1)').length} e-verified
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-[#d4af37] shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Governing Act</div>
          <div className="mt-1.5 text-sm font-black text-slate-900">
            {is2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'}
          </div>
          <div className="text-[11px] text-slate-500">
            {ui.yearMode === 'ty' ? `Tax Year ${ui.ty}` : `FY ${ui.fy} · AY ${ayOf(ui.fy)}`} · ICAI Sec 288A/288B
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Saved Computations</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-700 tabular-nums">{fyComps.length}</span>
            {taxComputations.length > fyComps.length && !showAllFys && (
              <span className="text-[11px] text-slate-500">({taxComputations.length} total)</span>
            )}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 border-t-4 border-t-rose-600 shadow-xs">
          <div className="text-xs font-bold text-slate-500 uppercase">Tax Audit u/s 44AB Cases</div>
          <div className="mt-1.5 text-2xl font-black text-rose-700 tabular-nums">
            {fyItrs.filter((x) => x.auditRequired).length}
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setSubTab('itr')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                subTab === 'itr'
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>ITR Filing Status Tracker ({fyItrs.length})</span>
            </button>
            <button
              onClick={() => setSubTab('engine')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                subTab === 'engine'
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>ICAI Tax Computation Engine (Old vs New)</span>
            </button>
            <button
              onClick={() => setSubTab('workbook')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                subTab === 'workbook'
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Master Working &amp; Workflow (15 Entities)</span>
            </button>
            <button
              onClick={() => setSubTab('adv_tax_firm')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                subTab === 'adv_tax_firm'
                  ? 'bg-[#0f2145] text-white shadow-xs'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Firm / LLP Advance Tax</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllFys}
                onChange={(e) => setShowAllFys(e.target.checked)}
                className="rounded text-[#0f2145] dark:text-[#f5d061]"
              />
              <span>Show All FYs/AYs</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            {subTab === 'itr' && (
              <button
                onClick={openNewItr}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add ITR Record</span>
              </button>
            )}
            <button
              onClick={onPrintTab}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs shadow-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF ITR Summary</span>
            </button>
          </div>
        </div>

        {/* SUB-TAB 1: ITR TRACKER */}
        {subTab === 'itr' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px] font-semibold sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3">Assessee &amp; PAN</th>
                  <th className="py-2.5 px-3">ITR Form, AY &amp; Regime</th>
                  <th className="py-2.5 px-3 text-right">Taxable Income (288A)</th>
                  <th className="py-2.5 px-3 text-right">Gross Tax &amp; Prepaid</th>
                  <th className="py-2.5 px-3 text-right">Net Payable / (Refund)</th>
                  <th className="py-2.5 px-3 text-center">Filed / Ack No</th>
                  <th className="py-2.5 px-3 text-center">e-Verify &amp; Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fyItrs.map((it) => {
                  const cl = deductors.find((d) => d.code === it.code) || clients.find((c) => c.code === it.code);
                  const linkedCompRow = taxComputations.find((c) => c.code === it.code && c.fy === it.fy);
                  const hs = it.headSummary || (linkedCompRow ? {
                    salary: linkedCompRow.salaryIncome,
                    houseProperty: linkedCompRow.housePropertyIncome,
                    pgbp: linkedCompRow.businessIncome,
                    capitalGains: linkedCompRow.capitalGains,
                    otherSources: linkedCompRow.otherSources,
                    chapVIA: (linkedCompRow.deductions80C || 0) + (linkedCompRow.deductions80D || 0) + (linkedCompRow.deductionsOther || 0),
                  } : undefined);
                  const netAmt =
                    it.refundOrPayable !== undefined
                      ? it.refundOrPayable
                      : (it.taxPayable || 0) - (it.tdsAdvancePaid || 0);
                  return (
                    <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {cl ? `${cl.code} · ${cl.name}` : it.code}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {it.pan || cl?.pan || '—'}{' '}
                          {it.auditRequired && (
                            <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                              44AB Audit
                            </span>
                          )}
                          {it.itrForm === 'ITR-U' && (it.additionalTax140B || 0) > 0 && (
                            <span className="ml-1 px-1.5 py-0.2 rounded bg-rose-100 text-rose-900 font-bold text-[10px]">
                              140B: ₹{(it.additionalTax140B || 0).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                          {it.itrForm} <span className="text-slate-500 font-normal">· AY {ayOf(it.fy)}</span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {it.regime}{it.filingSection ? ` · ${it.filingSection}` : ''}
                        </div>
                        {hs && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                            S:{(hs.salary || 0).toLocaleString('en-IN')} · HP:{(hs.houseProperty || 0).toLocaleString('en-IN')} · BP:{(hs.pgbp || 0).toLocaleString('en-IN')} · CG:{(hs.capitalGains || 0).toLocaleString('en-IN')} · OS:{(hs.otherSources || 0).toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ₹ {(it.totalIncome || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px]">
                        <div>Tax: ₹ {(it.taxPayable || 0).toLocaleString('en-IN')}</div>
                        <div className="text-emerald-700">Credits: ₹ {(it.tdsAdvancePaid || 0).toLocaleString('en-IN')}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                        {netAmt > 0 ? (
                          <span className="text-rose-700">₹ {netAmt.toLocaleString('en-IN')} Dr</span>
                        ) : netAmt < 0 ? (
                          <span className="text-emerald-700">(₹ {Math.abs(netAmt).toLocaleString('en-IN')}) Refund</span>
                        ) : (
                          <span className="text-slate-500">₹ 0 (Nil)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                        <div>{fmtD(it.filedDate) || `Due: ${fmtD(it.dueDate) || '—'}`}</div>
                        {it.ackNo && <div className="text-slate-700 font-bold">{it.ackNo}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            it.status === 'e-Verified' || it.status === 'Processed u/s 143(1)'
                              ? 'bg-emerald-100 text-emerald-800'
                              : it.status === 'Defective u/s 139(9)'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {it.status}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5">{it.eVerifyStatus}</div>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setItrSheetModal(it)}
                            title="View Full Return Particulars & ICAI Dossier"
                            className="p-1 text-[#0f2145] hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              const matchedComp = taxComputations.find(
                                (c) => c.code === it.code && c.fy === it.fy
                              );
                              if (matchedComp) {
                                setCalcForm(matchedComp);
                              } else {
                                const cm = clients.find((c) => c.code === it.code);
                                setCalcForm({
                                  ...makeBlankCalcForm(
                                    it.code,
                                    it.fy,
                                    cl?.name || cm?.name || it.code,
                                    it.pan || cl?.pan || cm?.pan || '',
                                    inferTaxCategoryFromClient(
                                      cm?.constitution || (cl as any)?.entityType,
                                      cm?.category
                                    )
                                  ),
                                  salaryIncome: it.totalIncome || 0,
                                  tdsAndAdvanceTax: it.tdsAdvancePaid || 0,
                                });
                              }
                              setSubTab('engine');
                            }}
                            title="Open in Tax Computation Engine"
                            className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setItrModal(it)}
                            title="Edit ITR Record"
                            className="p-1 text-slate-600 hover:text-[#0f2145] dark:text-[#f5d061] rounded cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteItrConfirm(it)}
                            title="Delete ITR Record"
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {fyItrs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      No ITR filings logged{showAllFys ? '' : ` for AY ${ayOf(ui.fy)}`}. Click "Add ITR Record" or upload a Pre-filled ITR JSON to populate returns automatically.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SUB-TAB 2: ICAI-ALIGNED TAX COMPUTATION ENGINE */}
        {subTab === 'engine' && (
          <div className="p-5 space-y-6">
            {formNotice && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                  formNotice.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {formNotice.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>{formNotice.text}</span>
                </div>
                <button onClick={() => setFormNotice(null)} className="cursor-pointer opacity-70 hover:opacity-100">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Computation Inputs */}
              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Income Tax Client</span>
                  <select
                    value={calcForm.code}
                    onChange={(e) => {
                      const cm = itClients.find((c) => c.code === e.target.value) || clients.find((c) => c.code === e.target.value);
                      setCalcForm({
                        ...calcForm,
                        code: e.target.value,
                        assesseeName: cm?.name || calcForm.assesseeName,
                        pan: cm?.pan || calcForm.pan,
                      });
                    }}
                    className="bg-white border border-slate-300 rounded p-2"
                  >
                    <option value="">Custom Assessee</option>
                    {itClients.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} - {c.name || c.pan}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Assessee Name</span>
                  <input
                    type="text"
                    value={calcForm.assesseeName}
                    onChange={(e) => setCalcForm({ ...calcForm, assesseeName: e.target.value })}
                    placeholder="Full Legal Name"
                    className="bg-white border border-slate-300 rounded p-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">PAN &amp; Status Category</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      maxLength={10}
                      value={calcForm.pan}
                      onChange={(e) => setCalcForm({ ...calcForm, pan: e.target.value.toUpperCase() })}
                      placeholder="PAN"
                      className="bg-white border border-slate-300 rounded p-2 font-mono uppercase"
                    />
                    <select
                      value={calcForm.category}
                      onChange={(e) => setCalcForm({ ...calcForm, category: e.target.value as any })}
                      className="bg-white border border-slate-300 rounded p-2 font-bold"
                    >
                      <option value="Individual (<60)">Ind (&lt;60)</option>
                      <option value="Senior Citizen (60-80)">Sr (60-80)</option>
                      <option value="Super Senior (80+)">Sup Sr (80+)</option>
                      <option value="Firm / LLP">Firm / LLP</option>
                      <option value="Domestic Company">Company</option>
                    </select>
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Salary Income (₹)</span>
                  <input
                    type="number"
                    value={calcForm.salaryIncome}
                    onChange={(e) => setCalcForm({ ...calcForm, salaryIncome: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">House Property (₹)</span>
                  <input
                    type="number"
                    value={calcForm.housePropertyIncome}
                    onChange={(e) => setCalcForm({ ...calcForm, housePropertyIncome: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Business / PGBP (₹)</span>
                  <input
                    type="number"
                    value={calcForm.businessIncome}
                    onChange={(e) => setCalcForm({ ...calcForm, businessIncome: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Capital Gains (₹)</span>
                  <input
                    type="number"
                    value={calcForm.capitalGains}
                    onChange={(e) => setCalcForm({ ...calcForm, capitalGains: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Other Sources (₹)</span>
                  <input
                    type="number"
                    value={calcForm.otherSources}
                    onChange={(e) => setCalcForm({ ...calcForm, otherSources: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Total TDS/TCS/Adv/SA Paid</span>
                  <input
                    type="number"
                    value={calcForm.tdsAndAdvanceTax}
                    onChange={(e) => setCalcForm({ ...calcForm, tdsAndAdvanceTax: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">80C (Old Regime max 1.5L)</span>
                  <input
                    type="number"
                    value={calcForm.deductions80C}
                    onChange={(e) => setCalcForm({ ...calcForm, deductions80C: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">80D Medical (Old Regime)</span>
                  <input
                    type="number"
                    value={calcForm.deductions80D}
                    onChange={(e) => setCalcForm({ ...calcForm, deductions80D: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Other Ch. VI-A (NPS/80G)</span>
                  <input
                    type="number"
                    value={calcForm.deductionsOther}
                    onChange={(e) => setCalcForm({ ...calcForm, deductionsOther: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Interest u/s 234A (₹)</span>
                  <input
                    type="number"
                    value={calcForm.interest234A || 0}
                    onChange={(e) => setCalcForm({ ...calcForm, interest234A: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Interest u/s 234B (₹)</span>
                  <input
                    type="number"
                    value={calcForm.interest234B || 0}
                    onChange={(e) => setCalcForm({ ...calcForm, interest234B: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Interest u/s 234C (₹)</span>
                  <input
                    type="number"
                    value={calcForm.interest234C || 0}
                    onChange={(e) => setCalcForm({ ...calcForm, interest234C: Number(e.target.value) || 0 })}
                    className="bg-white border border-slate-300 rounded p-2 font-mono"
                  />
                </label>
              </div>

              {/* Comparison & Actions Panel */}
              <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 text-xs flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider border-b border-slate-200 dark:border-slate-700 pb-1.5">
                    Old vs New Regime Comparison
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Gross Total Income</span>
                    <strong className="font-mono">₹ {comparison.grossTotalIncome.toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className={`p-2.5 rounded-lg border ${comparison.recommended === 'Old' ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-200'}`}>
                      <div className="text-[10px] font-bold uppercase text-slate-500">Old Regime</div>
                      <div className="text-base font-black text-slate-900 font-mono">₹ {comparison.oldTotalTax.toLocaleString('en-IN')}</div>
                      <div className="text-[10px] text-slate-500">Taxable: ₹ {comparison.oldTaxableIncome.toLocaleString('en-IN')}</div>
                    </div>
                    <div className={`p-2.5 rounded-lg border ${comparison.recommended === 'New' ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-200'}`}>
                      <div className="text-[10px] font-bold uppercase text-slate-500">New (115BAC)</div>
                      <div className="text-base font-black text-slate-900 font-mono">₹ {comparison.newTotalTax.toLocaleString('en-IN')}</div>
                      <div className="text-[10px] text-slate-500">Taxable: ₹ {comparison.newTaxableIncome.toLocaleString('en-IN')}</div>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Recommended: {comparison.recommended} Regime (Saves ₹ {comparison.savings.toLocaleString('en-IN')})
                    </span>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-700 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Interest u/s 234A/B/C:</span>
                      <span className="font-mono font-semibold">₹ {totalInterest.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Prepaid Credits (TDS/Adv/SA):</span>
                      <span className="font-mono font-semibold text-emerald-700">₹ {(calcForm.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Net Tax Payable / (Refund):</span>
                      <span className={`font-mono ${recommendedNetPayable > 0 ? 'text-[#0f2145] dark:text-[#f5d061]' : 'text-emerald-700'}`}>
                        {recommendedNetPayable >= 0
                          ? `₹ ${recommendedNetPayable.toLocaleString('en-IN')} Payable`
                          : `(₹ ${Math.abs(recommendedNetPayable).toLocaleString('en-IN')}) Refund`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveCurrentComputation}
                      className="flex-1 py-2 rounded-md bg-[#0f2145] hover:bg-[#162d59] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Computation Sheet</span>
                    </button>
                    <button
                      onClick={handleResetToBlank}
                      title="Reset to Blank Computation"
                      className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 dark:border-slate-700 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold uppercase text-slate-600 dark:text-slate-300">
                        ITR Form Sync &amp; Export
                      </span>
                      <select
                        value={exportTargetForm}
                        onChange={(e) => setExportTargetForm(e.target.value as ItrFormType)}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0f2145] dark:text-[#f5d061]"
                      >
                        {ITR_FORM_TYPES.map((f) => (
                          <option key={f} value={f}>{f}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSyncComputationToItr()}
                        className="py-1.5 px-2 rounded bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                        title="Sync 5-Head taxable income, tax & credits into ITR Return Tracker"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>Sync ITR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSyncComputationToItr('word')}
                        className="py-1.5 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3 text-blue-600" />
                        <span>Word</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSyncComputationToItr('pdf')}
                        className="py-1.5 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-[#0f2145] dark:text-[#f5d061]" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* COMPREHENSIVE 5-HEAD OF INCOME SCHEDULES, LOSSES SET-OFF & CHAPTER VI-A */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowHeadSchedules((v) => !v)}
                  className="flex items-center gap-2 text-left cursor-pointer"
                >
                  <Layers className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                  <div>
                    <div className="text-xs font-black text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider flex items-center gap-1.5">
                      <span>Detailed 5-Head of Income Schedules, Loss Set-Off &amp; Chapter VI-A Breakup</span>
                      {showHeadSchedules ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Synchronizes Schedule S, HP (Sec 24 &amp; 71(3A)), PGBP (Regular / 44AD / 44ADA), CG (Sec 54/54F), OS (Sec 57(iia)), B/F Losses &amp; Ch. VI-A directly into ITR Word/PDF exports
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadSchedulesFromSummary}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Populate from Summary Inputs
                  </button>
                </div>
              </div>

              {showHeadSchedules && (
                <div className="p-4 space-y-4 text-xs">
                  {/* Schedule Selector Tabs */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'salary' as const, label: '1. Salaries', val: headBreakdown.salaryNet },
                      { id: 'houseProperty' as const, label: '2. House Property', val: headBreakdown.hpNet },
                      { id: 'pgbp' as const, label: '3. Business / PGBP', val: headBreakdown.pgbpComputedNet },
                      { id: 'capitalGains' as const, label: '4. Capital Gains', val: headBreakdown.cgNet },
                      { id: 'otherSources' as const, label: '5. Other Sources', val: headBreakdown.osNet },
                      { id: 'losses' as const, label: 'Losses Set-Off / C/F', val: headBreakdown.lossesCarryForward },
                      { id: 'chapVIA' as const, label: 'Chapter VI-A', val: headBreakdown.chapViaItemizedTotal },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setActiveHeadSchedule(st.id)}
                        className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition inline-flex items-center gap-1.5 ${
                          activeHeadSchedule === st.id
                            ? 'bg-[#0f2145] text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span>{st.label}</span>
                        <span className={`font-mono text-[10.5px] ${activeHeadSchedule === st.id ? 'text-amber-200' : 'text-slate-500 dark:text-slate-400'}`}>
                          ₹ {st.val.toLocaleString('en-IN')}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Schedule 1: Salaries */}
                  {activeHeadSchedule === 'salary' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Basic + Allowances (₹)</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.basicAndAllowances || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, salary: { ...s.salary!, basicAndAllowances: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Perquisites u/s 17(2) (₹)</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.perquisitesAndProfits || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, salary: { ...s.salary!, perquisitesAndProfits: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">HRA / LTA Exempt Sec 10</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.exemptAllowancesSec10 || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, salary: { ...s.salary!, exemptAllowancesSec10: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Gratuity / Leave 10(10)/(10AA)</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.gratuityLeaveExempt10 || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, salary: { ...s.salary!, gratuityLeaveExempt10: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 16(ii) Entertainment Allow.</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.entertainmentAllowance16ii || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, salary: { ...s.salary!, entertainmentAllowance16ii: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 16(iii) Professional Tax</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.professionalTax16iii || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, salary: { ...s.salary!, professionalTax16iii: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1 sm:col-span-2">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Employer NPS u/s 80CCD(2) (14% New / 10%-14% Old)</span>
                        <input
                          type="number"
                          value={headSchedules.salary?.employerNps80CCD2 || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({
                              ...s,
                              salary: { ...s.salary!, employerNps80CCD2: v },
                              chapVIA: { ...s.chapVIA!, sec80CCD2: v },
                            }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <div className="sm:col-span-3 lg:col-span-4 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>Gross Salary: <strong className="font-mono">₹ {headBreakdown.salaryGross.toLocaleString('en-IN')}</strong></span>
                        <span>Sec 10 + Gratuity/Leave + 16(ii)/(iii): <strong className="font-mono text-emerald-700 dark:text-emerald-400">- ₹ {(headBreakdown.salaryExempt10 + headBreakdown.salarySec16Other).toLocaleString('en-IN')}</strong></span>
                        <span>80CCD(2) NPS (Both Regimes): <strong className="font-mono text-emerald-700 dark:text-emerald-400">₹ {headBreakdown.salaryEmployerNps80CCD2.toLocaleString('en-IN')}</strong></span>
                        <span>Salary before 16(ia) Std Ded (₹75k New / ₹50k Old): <strong className="font-mono text-[#0f2145] dark:text-[#f5d061]">₹ {headBreakdown.salaryNet.toLocaleString('en-IN')}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Schedule 2: House Property */}
                  {activeHeadSchedule === 'houseProperty' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Property Type</span>
                        <select
                          value={headSchedules.houseProperty?.propertyType || 'Self-Occupied'}
                          onChange={(e) =>
                            updateHeadSchedules((s) => ({
                              ...s,
                              houseProperty: { ...s.houseProperty!, propertyType: e.target.value as any },
                            }))
                          }
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-bold"
                        >
                          <option value="Self-Occupied">Self-Occupied (u/s 23(2))</option>
                          <option value="Let-Out">Let-Out Property</option>
                          <option value="Deemed Let-Out">Deemed Let-Out</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Gross Rent Received (₹)</span>
                        <input
                          type="number"
                          disabled={headSchedules.houseProperty?.propertyType === 'Self-Occupied'}
                          value={headSchedules.houseProperty?.grossRentReceived || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, houseProperty: { ...s.houseProperty!, grossRentReceived: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono disabled:opacity-50"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Municipal Taxes Paid (₹)</span>
                        <input
                          type="number"
                          disabled={headSchedules.houseProperty?.propertyType === 'Self-Occupied'}
                          value={headSchedules.houseProperty?.municipalTaxesPaid || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, houseProperty: { ...s.houseProperty!, municipalTaxesPaid: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono disabled:opacity-50"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 24(b) Loan Interest</span>
                        <input
                          type="number"
                          value={headSchedules.houseProperty?.interestBorrowedCapital24b || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, houseProperty: { ...s.houseProperty!, interestBorrowedCapital24b: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Pre-Construction 24(b) 1/5th</span>
                        <input
                          type="number"
                          value={headSchedules.houseProperty?.preConstructionInt24b || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, houseProperty: { ...s.houseProperty!, preConstructionInt24b: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Arrears Rent (Sec 25A)</span>
                        <input
                          type="number"
                          disabled={headSchedules.houseProperty?.propertyType === 'Self-Occupied'}
                          value={headSchedules.houseProperty?.arrearsRentReceived || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, houseProperty: { ...s.houseProperty!, arrearsRentReceived: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono disabled:opacity-50"
                        />
                      </label>
                      <div className="sm:col-span-3 lg:col-span-6 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>NAV: <strong className="font-mono">₹ {headBreakdown.hpNav.toLocaleString('en-IN')}</strong></span>
                        <span>30% Sec 24(a): <strong className="font-mono">- ₹ {headBreakdown.hpStdDed24a.toLocaleString('en-IN')}</strong></span>
                        <span>24(b) Allowed: <strong className="font-mono">- ₹ {headBreakdown.hpInterest24bAllowed.toLocaleString('en-IN')}</strong></span>
                        <span>Net HP (Sec 71(3A) ₹2L Cap): <strong className="font-mono text-[#0f2145] dark:text-[#f5d061]">₹ {headBreakdown.hpNet.toLocaleString('en-IN')}</strong></span>
                        {headBreakdown.hpLossCarryForward > 0 && (
                          <span className="text-amber-700 dark:text-amber-400 font-bold">Unabsorbed HP Loss C/F: ₹ {headBreakdown.hpLossCarryForward.toLocaleString('en-IN')}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Schedule 3: PGBP */}
                  {activeHeadSchedule === 'pgbp' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Computation Method</span>
                        <select
                          value={headSchedules.pgbp?.mode || 'Regular Books'}
                          onChange={(e) =>
                            updateHeadSchedules((s) => ({
                              ...s,
                              pgbp: { ...s.pgbp!, mode: e.target.value as any },
                            }))
                          }
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-bold"
                        >
                          <option value="Regular Books">Regular Books (ITR-3 / 5 / 6)</option>
                          <option value="Presumptive 44AD (6%/8%)">Presumptive u/s 44AD (₹3 Cr · 6%/8%)</option>
                          <option value="Presumptive 44ADA (50%)">Presumptive u/s 44ADA (₹75L · 50%)</option>
                          <option value="Presumptive 44AE (Goods Carriage)">Presumptive u/s 44AE (Goods Carriage)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Gross Turnover / Receipts</span>
                        <input
                          type="number"
                          value={headSchedules.pgbp?.grossTurnoverOrReceipts || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, pgbp: { ...s.pgbp!, grossTurnoverOrReceipts: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Digital Receipts (for 6% 44AD)</span>
                        <input
                          type="number"
                          value={headSchedules.pgbp?.digitalReceipts || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, pgbp: { ...s.pgbp!, digitalReceipts: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Net Profit as per P&amp;L</span>
                        <input
                          type="number"
                          value={headSchedules.pgbp?.netProfitAsPerBooks || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, pgbp: { ...s.pgbp!, netProfitAsPerBooks: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">MSME Sec 43B(h) Disallowance</span>
                        <input
                          type="number"
                          value={headSchedules.pgbp?.msme43BhDisallowance || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, pgbp: { ...s.pgbp!, msme43BhDisallowance: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Other Disallow. (37 / 40(a))</span>
                        <input
                          type="number"
                          value={headSchedules.pgbp?.disallowancesSec37_40a_43Bh || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, pgbp: { ...s.pgbp!, disallowancesSec37_40a_43Bh: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Partner Remun. 40(b) / 44AE Amt</span>
                        <input
                          type="number"
                          value={
                            headSchedules.pgbp?.mode === 'Presumptive 44AE (Goods Carriage)'
                              ? headSchedules.pgbp?.sec44aePresumptive || 0
                              : headSchedules.pgbp?.partnerRemun40b || 0
                          }
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({
                              ...s,
                              pgbp:
                                s.pgbp?.mode === 'Presumptive 44AE (Goods Carriage)'
                                  ? { ...s.pgbp!, sec44aePresumptive: v }
                                  : { ...s.pgbp!, partnerRemun40b: v },
                            }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Depreciation u/s 32 (Less)</span>
                        <input
                          type="number"
                          value={headSchedules.pgbp?.depreciationSec32 || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, pgbp: { ...s.pgbp!, depreciationSec32: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <div className="sm:col-span-3 lg:col-span-4 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>Turnover: <strong className="font-mono">₹ {headBreakdown.pgbpGross.toLocaleString('en-IN')}</strong></span>
                        <span>MSME 43B(h): <strong className="font-mono">+ ₹ {headBreakdown.pgbpMsme43BhDisallowance.toLocaleString('en-IN')}</strong></span>
                        <span>Taxable PGBP Computed: <strong className="font-mono text-[#0f2145] dark:text-[#f5d061]">₹ {headBreakdown.pgbpComputedNet.toLocaleString('en-IN')}</strong></span>
                        <span className="text-slate-500">ICAI Rules: 44AD ₹3Cr (6%/8%) · 44ADA ₹75L (50%) · 40(b) ₹3L/90% on first ₹6L + 60% bal.</span>
                      </div>
                    </div>
                  )}

                  {/* Schedule 4: Capital Gains */}
                  {activeHeadSchedule === 'capitalGains' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">STCG u/s 111A (20%)</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.stcg111A || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, stcg111A: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">STCG Others (Slab)</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.stcgOthers || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, stcgOthers: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">LTCG u/s 112A (12.5% &gt; ₹1.25L)</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.ltcg112A || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, ltcg112A: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">LTCG 112 (Property / Others)</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.ltcgOthers || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, ltcgOthers: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Pre-23-Jul-2024 Property Option</span>
                        <select
                          value={headSchedules.capitalGains?.cgPreJuly2024PropertyChoice || '12.5%_no_index'}
                          onChange={(e) =>
                            updateHeadSchedules((s) => ({
                              ...s,
                              capitalGains: { ...s.capitalGains!, cgPreJuly2024PropertyChoice: e.target.value as any },
                            }))
                          }
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-bold"
                        >
                          <option value="12.5%_no_index">12.5% Without Indexation</option>
                          <option value="20%_with_index">20% With Indexation (Res. Ind/HUF)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Less: Sec 54 / 54F Exemptions</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.exemptionsSec54_54F || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, exemptionsSec54_54F: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Less: Sec 54EC Bonds (max ₹50L)</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.sec54EC_bonds || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, sec54EC_bonds: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Buyback Loss u/s 46A/2(22)(f)</span>
                        <input
                          type="number"
                          value={headSchedules.capitalGains?.unlistedBuybackLoss2_22_f || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, capitalGains: { ...s.capitalGains!, unlistedBuybackLoss2_22_f: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <div className="sm:col-span-3 lg:col-span-4 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>Gross CG: <strong className="font-mono">₹ {headBreakdown.cgGross.toLocaleString('en-IN')}</strong></span>
                        <span>Sec 54/54F/54EC (Cap ₹50L): <strong className="font-mono text-emerald-700 dark:text-emerald-400">- ₹ {headBreakdown.cgExempt54.toLocaleString('en-IN')}</strong></span>
                        <span>112A ₹1.25L Exempt Applied: <strong className="font-mono text-emerald-700 dark:text-emerald-400">₹ {(comparison.ltcg112AExemptionApplied || 0).toLocaleString('en-IN')}</strong></span>
                        <span>Net CG: <strong className="font-mono text-[#0f2145] dark:text-[#f5d061]">₹ {headBreakdown.cgNet.toLocaleString('en-IN')}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Schedule 5: Other Sources */}
                  {activeHeadSchedule === 'otherSources' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Savings Interest</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.savingsInterest || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, savingsInterest: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">FD / Bonds Interest</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.fdAndBondsInterest || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, fdAndBondsInterest: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Dividends (Regular)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.dividendIncome || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, dividendIncome: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Buyback Div u/s 2(22)(f)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.buybackDeemedDividend2_22_f || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, buybackDeemedDividend2_22_f: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Family Pension (Gross)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.familyPensionGross || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, familyPensionGross: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">VDA / Crypto 115BBH (30%)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.vdaCrypto115BBH || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, vdaCrypto115BBH: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Online Gaming 115BBJ (30%)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.onlineGaming115BBJ || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, onlineGaming115BBJ: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Winnings u/s 115BB (30%)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.winnings115BB || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, winnings115BB: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Gifts u/s 56(2)(x) (&gt; ₹50k)</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.gifts56_2_x || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, gifts56_2_x: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Other Misc Income</span>
                        <input
                          type="number"
                          value={headSchedules.otherSources?.otherMiscIncome || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, otherSources: { ...s.otherSources!, otherMiscIncome: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <div className="sm:col-span-3 lg:col-span-5 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>Gross Other Sources: <strong className="font-mono">₹ {headBreakdown.osGross.toLocaleString('en-IN')}</strong></span>
                        <span>Less Sec 57(iia) Family Pension (₹25k New / ₹15k Old): <strong className="font-mono text-emerald-700 dark:text-emerald-400">- ₹ {headBreakdown.osFamilyPensionDed57iia.toLocaleString('en-IN')}</strong></span>
                        <span>Special 30% Pool (VDA/Gaming/Lottery): <strong className="font-mono">₹ {headBreakdown.osVdaAndGamingTaxable.toLocaleString('en-IN')}</strong></span>
                        <span>Net Other Sources: <strong className="font-mono text-[#0f2145] dark:text-[#f5d061]">₹ {headBreakdown.osNet.toLocaleString('en-IN')}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Schedule 6: Losses Set-Off & Carry-Forward */}
                  {activeHeadSchedule === 'losses' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">B/F House Property Loss</span>
                        <input
                          type="number"
                          value={headSchedules.lossesSetOff?.bfHousePropertyLoss || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, lossesSetOff: { ...s.lossesSetOff!, bfHousePropertyLoss: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">B/F Business Loss (Sec 72)</span>
                        <input
                          type="number"
                          value={headSchedules.lossesSetOff?.bfBusinessLoss || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, lossesSetOff: { ...s.lossesSetOff!, bfBusinessLoss: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">B/F STCL (Sec 74)</span>
                        <input
                          type="number"
                          value={headSchedules.lossesSetOff?.bfStcl || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, lossesSetOff: { ...s.lossesSetOff!, bfStcl: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">B/F LTCL (Sec 74)</span>
                        <input
                          type="number"
                          value={headSchedules.lossesSetOff?.bfLtcl || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, lossesSetOff: { ...s.lossesSetOff!, bfLtcl: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Current Yr Set-Off Applied</span>
                        <input
                          type="number"
                          value={headSchedules.lossesSetOff?.currentYrSetOffApplied || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, lossesSetOff: { ...s.lossesSetOff!, currentYrSetOffApplied: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <div className="sm:col-span-3 lg:col-span-5 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>Total B/F Pool: <strong className="font-mono">₹ {headBreakdown.bfLossesTotal.toLocaleString('en-IN')}</strong></span>
                        <span>Applied Set-Off: <strong className="font-mono text-emerald-700 dark:text-emerald-400">₹ {headBreakdown.lossesSetOffApplied.toLocaleString('en-IN')}</strong></span>
                        <span>Balance Losses C/F to Next AY: <strong className="font-mono text-amber-700 dark:text-amber-400">₹ {headBreakdown.lossesCarryForward.toLocaleString('en-IN')}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Schedule 7: Itemized Chapter VI-A */}
                  {activeHeadSchedule === 'chapVIA' && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80C (PPF/ELSS/LIC · Cap 1.5L)</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80C || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80C: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80CCD(1B) NPS (Cap 50k)</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80CCD1B || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80CCD1B: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80CCD(2) Employer NPS</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80CCD2 || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80CCD2: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80D Medical Insurance</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80D || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80D: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80E Education Loan Int.</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80E || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80E: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80G Donations</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80G || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80G: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Sec 80TTA / 80TTB Savings</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.sec80TTA_TTB || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, sec80TTA_TTB: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Other Ch. VI-A (80DD/80U)</span>
                        <input
                          type="number"
                          value={headSchedules.chapVIA?.otherVia || 0}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateHeadSchedules((s) => ({ ...s, chapVIA: { ...s.chapVIA!, otherVia: v } }));
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 font-mono"
                        />
                      </label>
                      <div className="sm:col-span-4 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-4 pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span>Allowed 80C: <strong className="font-mono">₹ {headBreakdown.deductions80C.toLocaleString('en-IN')}</strong></span>
                        <span>Allowed 80D: <strong className="font-mono">₹ {headBreakdown.deductions80D.toLocaleString('en-IN')}</strong></span>
                        <span>Other VI-A: <strong className="font-mono">₹ {headBreakdown.deductionsOther.toLocaleString('en-IN')}</strong></span>
                        <span>Total Ch. VI-A (Old Regime): <strong className="font-mono text-[#0f2145] dark:text-[#f5d061]">₹ {headBreakdown.chapViaItemizedTotal.toLocaleString('en-IN')}</strong></span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* FULL ICAI STATEMENT OF COMPUTATION OF TOTAL INCOME & TAX LIABILITY */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-8 border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <div className="bg-[#0f2145] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider">
                      ICAI Statement of Computation of Total Income &amp; Tax Liability (AY {ayOf(calcForm.fy || ui.fy)})
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Assessee: {calcForm.assesseeName || calcForm.code || 'Custom'} · PAN: {calcForm.pan || '—'} · Category: {calcForm.category}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#d4af37] text-slate-950 font-bold text-[10.5px]">
                    Sec 288A / 288B Compliant
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 border-b border-slate-200 text-[11px] text-slate-700">
                      <tr>
                        <th className="py-2 px-3">Particulars / Statutory Head</th>
                        <th className="py-2 px-3 text-right">Old Regime (₹)</th>
                        <th className="py-2 px-3 text-right">New Regime u/s 115BAC (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">1. Income under head Salaries (Gross)</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.salaryIncome || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.salaryIncome || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">2. Income from House Property</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.housePropertyIncome || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.housePropertyIncome || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">3. Profits &amp; Gains of Business / Profession (PGBP)</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.businessIncome || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.businessIncome || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">4. Capital Gains (STCG / LTCG)</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.capitalGains || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.capitalGains || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">5. Income from Other Sources</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.otherSources || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(calcForm.otherSources || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr className="bg-slate-50 font-bold">
                        <td className="py-2 px-3 font-sans text-slate-900">Gross Total Income (GTI)</td>
                        <td className="py-2 px-3 text-right">₹ {comparison.grossTotalIncome.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right">₹ {comparison.grossTotalIncome.toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Less: Standard Deduction u/s 16(ia)</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(comparison.oldStandardDeduction || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(comparison.newStandardDeduction || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Less: Chapter VI-A Deductions (80C + 80D + Other)</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(comparison.oldChapVIA || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">
                          {(headBreakdown.salaryEmployerNps80CCD2 || 0) > 0
                            ? `- ₹ ${headBreakdown.salaryEmployerNps80CCD2.toLocaleString('en-IN')} (80CCD(2))`
                            : '₹ 0 (Not Eligible)'}
                        </td>
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-900/60 font-black text-[#0f2145] dark:text-[#f5d061]">
                        <td className="py-2 px-3 font-sans">Net Taxable Income (Rounded u/s 288A)</td>
                        <td className="py-2 px-3 text-right">₹ {comparison.oldTaxableIncome.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right">₹ {comparison.newTaxableIncome.toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Tax on Normal Income (Slab Rates)</td>
                        <td className="py-1.5 px-3 text-right">₹ {(comparison.oldNormalSlabTax ?? comparison.oldSlabTax).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(comparison.newNormalSlabTax ?? comparison.newSlabTax).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Special Rate Tax (111A 20% · 112A/112 12.5% · VDA/Gaming 30%)</td>
                        <td className="py-1.5 px-3 text-right">₹ {(comparison.oldSpecialRateTax || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(comparison.newSpecialRateTax || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Less: Rebate u/s 87A (Normal Slab Only, incl. Marginal Relief)</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {comparison.oldRebate87A.toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {comparison.newRebate87A.toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Add: Surcharge</td>
                        <td className="py-1.5 px-3 text-right">₹ {(comparison.oldSurcharge || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {(comparison.newSurcharge || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Add: Health &amp; Education Cess @ 4%</td>
                        <td className="py-1.5 px-3 text-right">₹ {comparison.oldCess.toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {comparison.newCess.toLocaleString('en-IN')}</td>
                      </tr>
                      <tr className="bg-slate-100 font-bold">
                        <td className="py-2 px-3 font-sans text-slate-900">Total Tax Liability (Rounded u/s 288B)</td>
                        <td className="py-2 px-3 text-right">₹ {comparison.oldTotalTax.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 text-right">₹ {comparison.newTotalTax.toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Add: Interest u/s 234A / 234B / 234C</td>
                        <td className="py-1.5 px-3 text-right">₹ {totalInterest.toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right">₹ {totalInterest.toLocaleString('en-IN')}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-3 font-sans text-slate-700">Less: Prepaid Taxes (TDS + TCS + Adv + SA)</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(calcForm.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(calcForm.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}</td>
                      </tr>
                      <tr className="bg-amber-50 font-black text-slate-950 border-t-2 border-slate-300">
                        <td className="py-2.5 px-3 font-sans">Net Tax Payable / (Refund Receivable)</td>
                        <td className={`py-2.5 px-3 text-right ${oldNetPayable > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {oldNetPayable >= 0 ? `₹ ${oldNetPayable.toLocaleString('en-IN')}` : `(₹ ${Math.abs(oldNetPayable).toLocaleString('en-IN')}) Refund`}
                        </td>
                        <td className={`py-2.5 px-3 text-right ${newNetPayable > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {newNetPayable >= 0 ? `₹ ${newNetPayable.toLocaleString('en-IN')}` : `(₹ ${Math.abs(newNetPayable).toLocaleString('en-IN')}) Refund`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {(comparison.icaiNotes || []).length > 0 && (
                    <div className="bg-amber-50/70 border-t border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-950 space-y-1">
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">ICAI &amp; Finance Act 2024/2025 Applied Computation Rules:</div>
                      {(comparison.icaiNotes || []).map((note) => (
                        <div key={note}>· {note}</div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* ICAI STATUTORY COMPLIANCE VERIFICATION PANEL */}
              <div className="xl:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5 border-b border-slate-200 pb-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>ICAI Guidance Note &amp; Audit Verification</span>
                  </div>
                  <div className="space-y-2 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                      <div className="font-bold text-slate-800">1. Sec 288A &amp; 288B Statutory Rounding</div>
                      <div className="text-slate-600 mt-0.5">
                        Taxable Income &amp; Net Tax Liability are rounded to nearest multiple of ₹10.
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                      <div className="font-bold text-slate-800">2. Regime Election &amp; Form 10-IEA</div>
                      <div className="text-slate-600 mt-0.5">
                        {calcForm.businessIncome > 0 && comparison.recommended === 'Old'
                          ? 'PGBP Assessee opting for Old Regime: File Form 10-IEA before Sec 139(1) due date.'
                          : `Optimal Regime is ${comparison.recommended} Regime (Saves ₹ ${comparison.savings.toLocaleString('en-IN')}).`}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                      <div className="font-bold text-slate-800">3. Sec 44AB Tax Audit &amp; ICAI UDIN</div>
                      <div className="text-slate-600 mt-0.5">
                        {activeLinkedItr?.auditRequired || calcForm.businessIncome > 10000000
                          ? '44AB Audit Triggered: Obtain Form 3CA/3CB-3CD & generate mandatory 18-digit ICAI UDIN within 60 days.'
                          : 'Non-Audit Case / Within threshold: Verify cash receipts <= 5% if claiming 10 Cr Sec 44AB(a) limit.'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                      <div className="font-bold text-slate-800">4. Form 26AS / AIS Tie-Out &amp; 43B(h)</div>
                      <div className="text-slate-600 mt-0.5">
                        Prepaid credits reconciled: ₹ {(calcForm.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}. Confirm MSME Sec 43B(h) &amp; 8-year ICAI SQC-1 archival.
                      </div>
                    </div>
                  </div>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700 text-[11px]">Working Paper / Auditor Notes</span>
                  <textarea
                    rows={2}
                    value={calcForm.notes || ''}
                    onChange={(e) => setCalcForm({ ...calcForm, notes: e.target.value })}
                    placeholder="UDIN, Form 10-IEA Ack, 26AS variance remarks..."
                    className="bg-white border border-slate-300 rounded p-2 text-xs"
                  />
                </label>
              </div>
            </div>

            {/* Saved Computations List */}
            {fyComps.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 border-b border-slate-200 flex items-center justify-between">
                  <span>
                    Saved ICAI Tax Computations ({showAllFys ? 'All FYs' : `FY ${ui.fy}`} · {ui.client ? `Client ${ui.client}` : 'All Clients'})
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">{fyComps.length} record(s)</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-2 px-3">Client &amp; Assessee</th>
                        <th className="py-2 px-3">AY &amp; Category</th>
                        <th className="py-2 px-3 text-right">Gross Income</th>
                        <th className="py-2 px-3 text-right">Old Regime Tax</th>
                        <th className="py-2 px-3 text-right">New Regime Tax</th>
                        <th className="py-2 px-3 text-right">Prepaid Credits</th>
                        <th className="py-2 px-3 text-right">Net Payable / (Ref)</th>
                        <th className="py-2 px-3 text-center">Recommended</th>
                        <th className="py-2 px-3 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {fyComps.map((c) => {
                        const grossInc =
                          (c.salaryIncome || 0) +
                          (c.housePropertyIncome || 0) +
                          (c.businessIncome || 0) +
                          (c.capitalGains || 0) +
                          (c.otherSources || 0);
                        const recTax = c.recommendedRegime === 'New' ? c.newRegimeTax : c.oldRegimeTax;
                        const cInt = (c.interest234A || 0) + (c.interest234B || 0) + (c.interest234C || 0);
                        const netC = recTax + cInt - (c.tdsAndAdvanceTax || 0);
                        const isActive = calcForm.id === c.id;
                        return (
                          <tr key={c.id} className={`hover:bg-slate-50 ${isActive ? 'bg-amber-50/60' : ''}`}>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">
                                {c.code ? `${c.code} · ` : ''}
                                {c.assesseeName}
                              </div>
                              <div className="text-[10.5px] font-mono text-slate-500">{c.pan || '—'}</div>
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              <div className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061]">AY {ayOf(c.fy)}</div>
                              <div className="text-[10.5px]">{c.category}</div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono">₹ {grossInc.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono">₹ {c.oldRegimeTax.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono">₹ {c.newRegimeTax.toLocaleString('en-IN')}</td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-700">
                              ₹ {(c.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono font-bold ${netC > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                              {netC >= 0 ? `₹ ${netC.toLocaleString('en-IN')}` : `(₹ ${Math.abs(netC).toLocaleString('en-IN')})`}
                            </td>
                            <td className="py-2 px-3 text-center font-bold text-emerald-700">{c.recommendedRegime} Regime</td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  onClick={() => setCompSheetModal(c)}
                                  className="text-xs text-slate-700 font-bold hover:text-[#0f2145] hover:underline cursor-pointer"
                                >
                                  View Sheet
                                </button>
                                <button
                                  onClick={() => setCalcForm(c)}
                                  className="text-xs text-[#0f2145] dark:text-[#f5d061] font-bold hover:underline cursor-pointer"
                                >
                                  {isActive ? 'Loaded' : 'Load'}
                                </button>
                                <button
                                  onClick={() => setDeleteCompConfirm(c)}
                                  title="Delete Computation"
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: MASTER COMPUTATION WORKBOOK & COMPLIANCE ENGINE (15 ENTITIES, 6 SUB-VIEWS, 5 EXPORTS) */}
        {subTab === 'workbook' && (
          <div className="p-4">
            <TaxComputationWorkbookView
              state={state}
              onSaveComputation={onSaveComputation}
              onNavigateInternalTab={onNavigateInternalTab}
              onNavigateSuite={onNavigateSuite}
              onOpenFormStudio={onOpenFormStudio}
              initialSubView={workbookSubView}
            />
          </div>
        )}

        {/* SUB-TAB 4: FIRM / LLP ADVANCE TAX CALCULATOR (TY 2026-27) */}
        {subTab === 'adv_tax_firm' && (
          <div className="p-4">
            <FirmLlpAdvanceTaxCalculator
              clientName={selectedClientMaster?.name || selectedDed?.name || defaultClientCode || 'Partnership Firm / LLP'}
              clientCode={defaultClientCode || 'FIRM'}
              fy={ui.fy}
            />
          </div>
        )}
      </div>

      {/* ITR RETURN DOSSIER SHEET MODAL */}
      {itrSheetModal && (() => {
        const cl = deductors.find((d) => d.code === itrSheetModal.code) || clients.find((c) => c.code === itrSheetModal.code);
        const linkedComp = taxComputations.find((c) => c.code === itrSheetModal.code && c.fy === itrSheetModal.fy);
        const net =
          itrSheetModal.refundOrPayable !== undefined
            ? itrSheetModal.refundOrPayable
            : (itrSheetModal.taxPayable || 0) - (itrSheetModal.tdsAdvancePaid || 0);
        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60">
                <div>
                  <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                    {itrSheetModal.itrForm} Return Particulars · AY {ayOf(itrSheetModal.fy)}
                  </h3>
                  <div className="text-[11px] text-slate-500">
                    {itrSheetModal.code} · {cl?.name || itrSheetModal.pan} · PAN: {itrSheetModal.pan || cl?.pan || '—'}
                  </div>
                </div>
                <button onClick={() => setItrSheetModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-500">Tax Regime</div>
                    <div className="font-bold text-slate-900">{itrSheetModal.regime}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-500">Filing Status</div>
                    <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">{itrSheetModal.status}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-500">e-Verify &amp; Ack No</div>
                    <div className="font-mono font-bold text-slate-900">
                      {itrSheetModal.eVerifyStatus} {itrSheetModal.ackNo ? `· ${itrSheetModal.ackNo}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-500">Net Taxable Income</div>
                    <div className="font-mono font-black text-slate-900">₹ {(itrSheetModal.totalIncome || 0).toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-500">Total Tax + Cess + Int.</div>
                    <div className="font-mono font-bold text-slate-900">₹ {(itrSheetModal.taxPayable || 0).toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-500">Prepaid Credits</div>
                    <div className="font-mono font-bold text-emerald-700">₹ {(itrSheetModal.tdsAdvancePaid || 0).toLocaleString('en-IN')}</div>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 flex items-center justify-between bg-amber-50/70">
                  <span className="font-bold text-slate-800">Net Self-Assessment Payable / (Refund Receivable):</span>
                  <span className={`font-mono font-black text-sm ${net > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {net >= 0 ? `₹ ${net.toLocaleString('en-IN')} Payable` : `(₹ ${Math.abs(net).toLocaleString('en-IN')}) Refund`}
                  </span>
                </div>

                {(linkedComp || itrSheetModal.headSummary) && (() => {
                  const s = itrSheetModal.headSummary || {
                    salary: linkedComp?.salaryIncome || 0,
                    houseProperty: linkedComp?.housePropertyIncome || 0,
                    pgbp: linkedComp?.businessIncome || 0,
                    capitalGains: linkedComp?.capitalGains || 0,
                    otherSources: linkedComp?.otherSources || 0,
                    chapVIA: (linkedComp?.deductions80C || 0) + (linkedComp?.deductions80D || 0) + (linkedComp?.deductionsOther || 0),
                  };
                  return (
                    <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1.5">
                      <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">5-Head of Income Summary (ICAI &amp; {itrSheetModal.itrForm})</div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px]">
                        <div>1. Salary: ₹ {(s.salary || 0).toLocaleString('en-IN')}</div>
                        <div>2. House Prop.: ₹ {(s.houseProperty || 0).toLocaleString('en-IN')}</div>
                        <div>3. PGBP: ₹ {(s.pgbp || 0).toLocaleString('en-IN')}</div>
                        <div>4. Cap Gains: ₹ {(s.capitalGains || 0).toLocaleString('en-IN')}</div>
                        <div>5. Other Src: ₹ {(s.otherSources || 0).toLocaleString('en-IN')}</div>
                        <div>Ch. VI-A: ₹ {(s.chapVIA || 0).toLocaleString('en-IN')}</div>
                      </div>
                    </div>
                  );
                })()}

                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/60 space-y-1 text-[11px] text-amber-950">
                  <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                    ICAI Applicable Rules ({ITR_FORM_METADATA[itrSheetModal.itrForm]?.statutorySection})
                  </div>
                  {(ITR_FORM_METADATA[itrSheetModal.itrForm]?.icaiUpdates || []).map((u) => (
                    <div key={u}>· {u}</div>
                  ))}
                  {itrSheetModal.itrForm === 'ITR-U' && (
                    <div className="font-bold text-rose-800 pt-1">
                      ITR-U Sec 139(8A) Window: {itrSheetModal.itrUWindow || '0-12m (25%)'} · Additional Tax u/s 140B: ₹ {(itrSheetModal.additionalTax140B || 0).toLocaleString('en-IN')}
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-600">
                  <strong>Remarks &amp; Section:</strong> {itrSheetModal.filingSection || 'Sec 139(1)'} · {itrSheetModal.remarks || '—'} · 44AB Audit: {itrSheetModal.auditRequired ? 'Applicable (UDIN mandatory)' : 'Not Applicable'}
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => {
                      const payload = buildItrFormPayload({
                        formType: itrSheetModal.itrForm,
                        fy: itrSheetModal.fy,
                        firmName: state.firm.name,
                        client: cl,
                        itr: itrSheetModal,
                        comp: linkedComp,
                      });
                      downloadItrFormAsWord(payload);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-700" />
                    <span>Word (.doc)</span>
                  </button>
                  <button
                    onClick={() => {
                      const payload = buildItrFormPayload({
                        formType: itrSheetModal.itrForm,
                        fy: itrSheetModal.fy,
                        firmName: state.firm.name,
                        client: cl,
                        itr: itrSheetModal,
                        comp: linkedComp,
                      });
                      downloadItrFormAsPdf(payload);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    onClick={() => {
                      if (linkedComp) setCalcForm(linkedComp);
                      setItrSheetModal(null);
                      setSubTab('engine');
                    }}
                    className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                  >
                    Load in ICAI Computation Engine
                  </button>
                  <button
                    onClick={() => setItrSheetModal(null)}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* SAVED ICAI COMPUTATION SHEET INSPECTOR MODAL */}
      {compSheetModal && (() => {
        const res = computeOldVsNewTax(compSheetModal);
        const cInt = (compSheetModal.interest234A || 0) + (compSheetModal.interest234B || 0) + (compSheetModal.interest234C || 0);
        const recTax = res.recommended === 'New' ? res.newTotalTax : res.oldTotalTax;
        const net = recTax + cInt - (compSheetModal.tdsAndAdvanceTax || 0);
        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border-t-4 border-t-[#0f2145] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60">
                <div>
                  <h3 className="text-sm font-black text-[#0f2145] dark:text-[#f5d061]">
                    ICAI Statement of Total Income · AY {ayOf(compSheetModal.fy)}
                  </h3>
                  <div className="text-[11px] text-slate-500">
                    {compSheetModal.code ? `${compSheetModal.code} · ` : ''}{compSheetModal.assesseeName} · PAN: {compSheetModal.pan || '—'} · {compSheetModal.category}
                  </div>
                </div>
                <button onClick={() => setCompSheetModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs overflow-x-auto">
                <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden border-collapse">
                  <thead className="bg-slate-100 text-[11px]">
                    <tr>
                      <th className="py-2 px-3">Particulars</th>
                      <th className="py-2 px-3 text-right">Old Regime</th>
                      <th className="py-2 px-3 text-right">New Regime (115BAC)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    <tr><td className="py-1.5 px-3 font-sans">Gross Total Income (5 Heads)</td><td className="py-1.5 px-3 text-right">₹ {res.grossTotalIncome.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {res.grossTotalIncome.toLocaleString('en-IN')}</td></tr>
                    <tr><td className="py-1.5 px-3 font-sans">Standard Deduction u/s 16(ia)</td><td className="py-1.5 px-3 text-right">- ₹ {(res.oldStandardDeduction || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">- ₹ {res.newStandardDeduction.toLocaleString('en-IN')}</td></tr>
                    <tr><td className="py-1.5 px-3 font-sans">Chapter VI-A Deductions</td><td className="py-1.5 px-3 text-right">- ₹ {(res.oldChapVIA || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ 0</td></tr>
                    <tr className="bg-slate-50 font-bold"><td className="py-1.5 px-3 font-sans">Taxable Income (Sec 288A)</td><td className="py-1.5 px-3 text-right">₹ {res.oldTaxableIncome.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {res.newTaxableIncome.toLocaleString('en-IN')}</td></tr>
                    <tr><td className="py-1.5 px-3 font-sans">Total Tax + Cess (Sec 288B)</td><td className="py-1.5 px-3 text-right">₹ {res.oldTotalTax.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {res.newTotalTax.toLocaleString('en-IN')}</td></tr>
                    <tr><td className="py-1.5 px-3 font-sans">Interest u/s 234A/B/C</td><td className="py-1.5 px-3 text-right">₹ {cInt.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {cInt.toLocaleString('en-IN')}</td></tr>
                    <tr><td className="py-1.5 px-3 font-sans">Less: Prepaid Taxes</td><td className="py-1.5 px-3 text-right">- ₹ {(compSheetModal.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">- ₹ {(compSheetModal.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}</td></tr>
                  </tbody>
                </table>
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between font-bold">
                  <span>Recommended: {res.recommended} Regime (Saves ₹ {res.savings.toLocaleString('en-IN')})</span>
                  <span className="font-mono">Net: {net >= 0 ? `₹ ${net.toLocaleString('en-IN')} Payable` : `(₹ ${Math.abs(net).toLocaleString('en-IN')}) Refund`}</span>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    onClick={() => {
                      setCalcForm(compSheetModal);
                      setCompSheetModal(null);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                  >
                    Load in Editor
                  </button>
                  <button
                    onClick={() => setCompSheetModal(null)}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* DELETE ITR CONFIRMATION MODAL */}
      {deleteItrConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full border-t-4 border-t-rose-600 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between">
              <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <span>Delete ITR Record</span>
              </div>
              <button onClick={() => setDeleteItrConfirm(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700">
                Delete <strong>{deleteItrConfirm.itrForm}</strong> record for client <strong>{deleteItrConfirm.code}</strong> (AY {ayOf(deleteItrConfirm.fy)})?
              </p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setDeleteItrConfirm(null)} className="px-3.5 py-1.5 rounded-lg border border-slate-300 font-semibold cursor-pointer">Cancel</button>
                <button
                  onClick={() => {
                    onDeleteItr(deleteItrConfirm.id);
                    setDeleteItrConfirm(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                >
                  Delete Return
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE TAX COMPUTATION CONFIRMATION MODAL */}
      {deleteCompConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full border-t-4 border-t-rose-600 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between">
              <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <span>Delete Tax Computation</span>
              </div>
              <button onClick={() => setDeleteCompConfirm(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700">
                Delete saved Tax Computation sheet for <strong>{deleteCompConfirm.assesseeName || deleteCompConfirm.code}</strong> (AY {ayOf(deleteCompConfirm.fy)})?
              </p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setDeleteCompConfirm(null)} className="px-3.5 py-1.5 rounded-lg border border-slate-300 font-semibold cursor-pointer">Cancel</button>
                <button
                  onClick={() => {
                    onDeleteComputation(deleteCompConfirm.id);
                    setDeleteCompConfirm(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                >
                  Delete Computation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ITR Modal */}
      {itrModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full border-t-4 border-t-[#0f2145]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 sticky top-0 z-10">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                ITR Filing Record &amp; 5-Head Income Summary (AY {ayOf(itrModal.fy)})
              </h3>
              <button onClick={() => setItrModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const updated = {
                  ...itrModal,
                  refundOrPayable: (itrModal.taxPayable || 0) - (itrModal.tdsAdvancePaid || 0),
                };
                if (itrFilings.some((x) => x.id === updated.id)) onUpdateItr(updated);
                else onAddItr(updated);
                setItrModal(null);
              }}
              className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Income Tax Client *</span>
                <select
                  value={itrModal.code}
                  onChange={(e) => {
                    const cl = itClients.find((c) => c.code === e.target.value) || clients.find((c) => c.code === e.target.value);
                    setItrModal({ ...itrModal, code: e.target.value, pan: cl?.pan || itrModal.pan });
                  }}
                  className="bg-amber-50/50 border border-slate-300 rounded p-2"
                >
                  <option value="">{itClients.length > 0 ? 'Select IT Client' : 'Custom / Unlisted Assessee'}</option>
                  {itClients.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} - {c.name || c.pan}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">PAN</span>
                <input type="text" maxLength={10} value={itrModal.pan} onChange={(e) => setItrModal({ ...itrModal, pan: e.target.value.toUpperCase() })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">ITR Form</span>
                <select
                  value={itrModal.itrForm}
                  onChange={(e) => {
                    const nextForm = e.target.value as ItrFormType;
                    setItrModal({
                      ...itrModal,
                      itrForm: nextForm,
                      filingSection: nextForm === 'ITR-U' ? 'Sec 139(8A) - Updated (ITR-U)' : (itrModal.filingSection || 'Sec 139(1) - Original'),
                    });
                  }}
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold"
                >
                  {ITR_FORM_TYPES.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Tax Regime</span>
                <select value={itrModal.regime} onChange={(e) => setItrModal({ ...itrModal, regime: e.target.value as any })} className="bg-amber-50/50 border border-slate-300 rounded p-2">
                  <option value="New Regime (115BAC)">New Regime (115BAC)</option>
                  <option value="Old Regime">Old Regime</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Filing Section</span>
                <select
                  value={itrModal.filingSection || 'Sec 139(1) - Original'}
                  onChange={(e) => setItrModal({ ...itrModal, filingSection: e.target.value })}
                  className="bg-amber-50/50 border border-slate-300 rounded p-2 font-semibold"
                >
                  <option value="Sec 139(1) - Original">Sec 139(1) - Original Return</option>
                  <option value="Sec 139(4) - Belated">Sec 139(4) - Belated Return</option>
                  <option value="Sec 139(5) - Revised">Sec 139(5) - Revised Return</option>
                  <option value="Sec 139(8A) - Updated (ITR-U)">Sec 139(8A) - Updated Return (ITR-U 48m)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Status</span>
                <select value={itrModal.status} onChange={(e) => setItrModal({ ...itrModal, status: e.target.value as ItrFilingStatus })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-bold">
                  {ITR_FILING_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>

              {itrModal.itrForm === 'ITR-U' && (
                <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                  <label className="flex flex-col gap-1">
                    <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">ITR-U Delay Window u/s 139(8A) (Finance Act 2025 48m)</span>
                    <select
                      value={itrModal.itrUWindow || '0-12m (25%)'}
                      onChange={(e) => {
                        const win = e.target.value as any;
                        const netBase = Math.max(0, (itrModal.taxPayable || 0) - (itrModal.tdsAdvancePaid || 0));
                        setItrModal({
                          ...itrModal,
                          itrUWindow: win,
                          additionalTax140B: computeSec140BAdditionalTax(netBase, win).additionalTax,
                        });
                      }}
                      className="bg-white border border-rose-300 rounded p-2 font-bold"
                    >
                      <option value="0-12m (25%)">Up to 12 Months from end of AY — 25% Additional Tax</option>
                      <option value="12-24m (50%)">12 to 24 Months — 50% Additional Tax</option>
                      <option value="24-36m (60%)">24 to 36 Months — 60% Additional Tax (FA 2025)</option>
                      <option value="36-48m (70%)">36 to 48 Months — 70% Additional Tax (FA 2025)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">Additional Tax u/s 140B (₹)</span>
                    <input
                      type="number"
                      value={itrModal.additionalTax140B || 0}
                      onChange={(e) => setItrModal({ ...itrModal, additionalTax140B: Number(e.target.value) || 0 })}
                      className="bg-white border border-rose-300 rounded p-2 font-mono font-bold"
                    />
                  </label>
                </div>
              )}

              {/* 5-Head of Income Summary Breakup inside ITR Modal */}
              <div className="sm:col-span-3 p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">5-Head Income Summary Breakup (ICAI Schedule Allocation)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const hs = itrModal.headSummary || {
                        salary: 0,
                        houseProperty: 0,
                        pgbp: 0,
                        capitalGains: 0,
                        otherSources: 0,
                        chapVIA: 0,
                      };
                      const gti = (hs.salary || 0) + (hs.houseProperty || 0) + (hs.pgbp || 0) + (hs.capitalGains || 0) + (hs.otherSources || 0);
                      const stdDed = (hs.salary || 0) > 0 ? (itrModal.regime === 'Old Regime' ? 50000 : 75000) : 0;
                      const chapDed = itrModal.regime === 'Old Regime' ? (hs.chapVIA || 0) : 0;
                      const ti = Math.max(0, Math.round((gti - stdDed - chapDed) / 10) * 10);
                      setItrModal({ ...itrModal, totalIncome: ti });
                    }}
                    className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                  >
                    Auto-Compute Total Income from 5 Heads
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {[
                    { key: 'salary' as const, label: 'Salary' },
                    { key: 'houseProperty' as const, label: 'House Prop.' },
                    { key: 'pgbp' as const, label: 'Business/PGBP' },
                    { key: 'capitalGains' as const, label: 'Cap. Gains' },
                    { key: 'otherSources' as const, label: 'Other Src.' },
                    { key: 'chapVIA' as const, label: 'Ch. VI-A Ded.' },
                  ].map((f) => (
                    <label key={f.key} className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] font-semibold text-slate-600">{f.label}</span>
                      <input
                        type="number"
                        value={itrModal.headSummary?.[f.key] || 0}
                        onChange={(e) => {
                          const base = itrModal.headSummary || {
                            salary: 0,
                            houseProperty: 0,
                            pgbp: 0,
                            capitalGains: 0,
                            otherSources: 0,
                            chapVIA: 0,
                          };
                          setItrModal({
                            ...itrModal,
                            headSummary: { ...base, [f.key]: Number(e.target.value) || 0 },
                          });
                        }}
                        className="bg-white border border-slate-300 rounded p-1.5 font-mono text-[11px]"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Total Income (₹)</span>
                <input type="number" value={itrModal.totalIncome} onChange={(e) => setItrModal({ ...itrModal, totalIncome: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Tax Payable (₹)</span>
                <input type="number" value={itrModal.taxPayable} onChange={(e) => setItrModal({ ...itrModal, taxPayable: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">TDS + Adv Tax Paid</span>
                <input type="number" value={itrModal.tdsAdvancePaid} onChange={(e) => setItrModal({ ...itrModal, tdsAdvancePaid: Number(e.target.value) || 0 })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Due Date</span>
                <input type="date" value={itrModal.dueDate} onChange={(e) => setItrModal({ ...itrModal, dueDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Filed Date</span>
                <input type="date" value={itrModal.filedDate} onChange={(e) => setItrModal({ ...itrModal, filedDate: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Ack No</span>
                <input type="text" value={itrModal.ackNo} onChange={(e) => setItrModal({ ...itrModal, ackNo: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2 font-mono" />
              </label>
              <label className="flex items-center gap-2 pt-2 cursor-pointer font-semibold text-slate-700 sm:col-span-3">
                <input type="checkbox" checked={itrModal.auditRequired} onChange={(e) => setItrModal({ ...itrModal, auditRequired: e.target.checked })} className="w-4 h-4 rounded text-[#0f2145] dark:text-[#f5d061]" />
                <span>Tax Audit u/s 44AB Required (Form 3CA/3CB-3CD + ICAI UDIN)</span>
              </label>
              <label className="flex flex-col gap-1 sm:col-span-3">
                <span className="font-semibold text-slate-700">Remarks / UDIN / Sec Notes</span>
                <input type="text" value={itrModal.remarks} onChange={(e) => setItrModal({ ...itrModal, remarks: e.target.value })} className="bg-amber-50/50 border border-slate-300 rounded p-2" />
              </label>
              <div className="sm:col-span-3 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setItrModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">Save ITR Record</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
