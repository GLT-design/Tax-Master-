import React, { useState, useMemo, useRef, useEffect } from 'react';
import * as XLSX from 'xlsx';
import {
  AppState,
  AppUser,
  CanonicalItrFormId,
  ComplianceDocument,
  DocCategory,
  DocStatus,
  ItImportedRecord,
  ItNoticeRecord,
  ItrFilingRecord,
  ItrFormType,
  LossCarryForwardRecord,
  PortalDiagnosticLog,
  StatutoryChecklistTask,
  SuiteId,
  TaxChallan280Record,
  TaxComputationRecord,
  TdsReconRecord,
} from '../types';
import { IncomeTaxTab } from './IncomeTaxTab';
import { IncomeTaxClientComparison } from './IncomeTaxClientComparison';
import { ItrFormWiseHub } from './itr/ItrFormWiseHub';
import { PortalConnectivityWidget } from './PortalConnectivityWidget';
import { SuiteChecklistWidget } from './ComplianceChecklist';
import { SuiteKpiCard } from './ExecutiveDashboardKit';
import { getAuraCardProps } from '../utils/aura3d';
import {
  createActOverrideAuditRecord,
  resolveItrDualActContext,
} from '../utils/dualActItrEngine';
import {
  evaluateItrSelectionAssistant,
  ItrSelectionAssistantInput,
} from '../utils/itrPrefillPipeline';
import {
  computeItInterest234ABC,
  computeOldVsNewTax,
  createDefaultHeadSchedules,
  ITR_FORM_TYPES,
} from '../utils/practiceSuites';
import {
  computeEntityStatutoryTax,
  determineGoverningTaxAct,
  ProceedingNature,
  STATUTORY_PROVISION_MAP,
  TaxpayerEntityType,
} from '../utils/statutoryTaxEngine';
import {
  buildItrFormPayload,
  downloadItrFormAsPdf,
  downloadItrFormAsWord,
  ITR_FORM_METADATA,
} from '../utils/itrFormExport';
import {
  exportItrToJson,
  ParsedIncomeTaxImport,
} from '../utils/parsers';
import { DocumentIntelligenceHub } from './documents/DocumentIntelligenceHub';
import { IntegratedChallanPaymentCenter } from './shared/IntegratedChallanPaymentCenter';
import { aiAnalyzeNotice, checkPortalConnectivity } from '../utils/sync';
import { getEffectiveCalendarDate, PORTAL_URLS } from '../utils/dueDateCalendar';
import { ayOf, fmtD, is2025Act, todayISO, uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  Bot,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gavel,
  Landmark,
  LayoutDashboard,
  Plus,
  Printer,
  ReceiptText,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';

import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { SuiteSubAction } from '../config/suiteMenus';
import { StatutoryNoticeAiReplyPanel } from './StatutoryNoticeAiReplyPanel';
import { SuiteAiSpecialistBanner } from './ai/SuiteAiSpecialistBanner';

interface IncomeTaxWorkspaceProps {
  state: AppState;
  currentUser?: AppUser | null;
  activeTab: string;
  subFocus?: { subAction?: SuiteSubAction; seq: number } | null;
  onChangeTab: (tab: string) => void;
  onAddItr: (rec: ItrFilingRecord) => void;
  onUpdateItr: (rec: ItrFilingRecord) => void;
  onDeleteItr: (id: string) => void;
  onSaveComputation: (comp: TaxComputationRecord) => void;
  onDeleteComputation: (id: string) => void;
  onAddReconItem: (item: TdsReconRecord) => void;
  onLogItImport: (log: ItImportedRecord) => void;
  onProcessItImport?: (
    parsed: ParsedIncomeTaxImport
  ) => {
    resolvedCode: string;
    resolvedFy: string;
    compId?: string;
    itrId?: string;
    clientCreated: boolean;
  } | void;
  onDeleteItImport?: (importId: string, cascadeLinked?: boolean) => void;
  onAddDocument?: (doc: ComplianceDocument) => void;
  onUpdateDocument?: (doc: ComplianceDocument) => void;
  onDeleteDocument?: (id: string) => void;
  onChangeClient?: (code: string) => void;
  onOpenClientMaster?: (code?: string) => void;
  onLogPortalCheck: (log: PortalDiagnosticLog) => void;
  onPrintTab: () => void;
  onToggleChecklistItem: (id: string) => void;
  onAddChecklistItem: (task: StatutoryChecklistTask) => void;
  onManageChecklists?: () => void;
  onOpenUniversalImport?: () => void;
  onMutateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNavigateSuite?: (suiteId: SuiteId, subTab?: string) => void;
}

export const IncomeTaxWorkspace: React.FC<IncomeTaxWorkspaceProps> = ({
  state,
  currentUser,
  activeTab,
  subFocus,
  onChangeTab,
  onAddItr,
  onUpdateItr,
  onDeleteItr,
  onSaveComputation,
  onDeleteComputation,
  onAddReconItem,
  onLogItImport,
  onProcessItImport,
  onDeleteItImport,
  onAddDocument,
  onUpdateDocument,
  onDeleteDocument,
  onChangeClient,
  onOpenClientMaster,
  onLogPortalCheck,
  onPrintTab,
  onToggleChecklistItem,
  onAddChecklistItem,
  onManageChecklists,
  onOpenUniversalImport,
  onMutateState,
  onNavigateSuite,
}) => {
  const { notify } = useUiFeedback();
  const { ui, deductors, clients = [] } = state;
  const itrFilings = state.itrFilings || [];
  const taxComputations = state.taxComputations || [];
  const itImports = state.itImports || [];
  const allDocuments = state.documents || [];
  const itCalendar = (state.dueDateCalendar || []).filter(
    (c) => (c.suite === 'Income Tax' || c.suite === 'Tax Audit') && c.fy === ui.fy
  );

  const [itProceedingNature, setItProceedingNature] = useState<ProceedingNature>(
    'Original Return / Regular Computation'
  );
  const [itTxnDate, setItTxnDate] = useState<string>(todayISO());
  const [overrideInputReason, setOverrideInputReason] = useState<string>('');
  const [showOverrideAudit, setShowOverrideAudit] = useState<boolean>(false);

  const overrideKey = `${ui.client || 'ALL'}|${ui.fy}`;
  const currentManualActOverride = state.itrActOverrides?.[overrideKey] || null;
  const dualActResolution = useMemo(
    () =>
      resolveItrDualActContext({
        fy: ui.fy,
        yearMode: ui.yearMode || 'fy',
        ty: ui.ty,
        transactionDate: itTxnDate,
        proceedingNature: itProceedingNature,
        manualOverrideAct: currentManualActOverride,
      }),
    [ui.fy, ui.yearMode, ui.ty, itTxnDate, itProceedingNature, currentManualActOverride]
  );

  const act2025 = dualActResolution.effectiveAct === 'ACT_2025';

  // Strict Suite Isolation: only Income Tax clients
  const itClients = useMemo(() => {
    const itCodes = new Set<string>([
      ...itrFilings.map((i) => i.code),
      ...taxComputations.map((c) => c.code),
      ...itImports.map((im) => im.code),
    ]);
    return clients.filter((c) => c.suitesActive?.incometax === true || itCodes.has(c.code));
  }, [clients, itrFilings, taxComputations, itImports]);

  const defaultClient = ui.client || itClients[0]?.code || '';

  // Sec 234A/234B/234C interactive interest calculator inputs
  const [int234Params, setInt234Params] = useState({
    totalTax: 120000,
    tdsCredits: 40000,
    advanceTax: 30000,
    selfAssessment: 0,
    monthsDelayA: 2,
    monthsB: 4,
  });

  const int234Result = useMemo(
    () =>
      computeItInterest234ABC({
        totalTaxLiability: int234Params.totalTax,
        tdsAndTcsCredits: int234Params.tdsCredits,
        advanceTaxPaid: int234Params.advanceTax,
        selfAssessmentTaxPaid: int234Params.selfAssessment,
        monthsDelayInFiling: int234Params.monthsDelayA,
        monthsFromAprilToPayment: int234Params.monthsB,
        is2025Act: act2025,
      }),
    [int234Params, act2025]
  );

  const [activeImportLog, setActiveImportLog] = useState<ItImportedRecord | null>(null);
  const [detailModalLog, setDetailModalLog] = useState<ItImportedRecord | null>(null);
  const [detailTab, setDetailTab] = useState<'profile' | 'income' | 'tax' | 'tds' | 'keys'>('tax');
  const [unmappedSearch, setUnmappedSearch] = useState('');
  const [deleteConfirmLog, setDeleteConfirmLog] = useState<ItImportedRecord | null>(null);
  const [deleteConfirmDoc, setDeleteConfirmDoc] = useState<ComplianceDocument | null>(null);
  const [addDocModal, setAddDocModal] = useState<ComplianceDocument | null>(null);
  const [activeFormModal, setActiveFormModal] = useState<ItrFormType | null>(null);
  const [formModalSeq, setFormModalSeq] = useState(1);
  const [formClientCode, setFormClientCode] = useState<string>(ui.client || '');
  const [forcedSubTab, setForcedSubTab] = useState<
    | {
        tab: 'itr' | 'engine' | 'workbook' | 'adv_tax_firm';
        nonce: number;
        compId?: string;
        clientCode?: string;
        workbookSubView?: 'page1' | 'page2' | 'working_paper' | 'workflow' | 'rate_engine' | 'schedules_2025';
      }
    | undefined
  >(undefined);
  const [probingPortal, setProbingPortal] = useState(false);
  const [newLoss, setNewLoss] = useState<Partial<LossCarryForwardRecord>>({
    originFy: ui.fy,
    lossHead: 'Non-Speculative Business',
    incurredAmount: 0,
    setOffAmount: 0,
    returnFiledOnTime: true,
    remarks: '',
  });
  const [newChallan280, setNewChallan280] = useState<Partial<TaxChallan280Record>>({
    paymentType: 'Advance Tax Q1',
    bsrCode: '',
    challanNo: '',
    depositDate: todayISO(),
    taxAmount: 0,
    surcharge: 0,
    cess: 0,
    interest: 0,
    status: 'Verified',
  });
  const [newItNotice, setNewItNotice] = useState<Partial<ItNoticeRecord>>({
    sectionRef: '143(1) Intimation',
    din: '',
    issueDate: todayISO(),
    dueDate: todayISO(),
    demandAmount: 0,
    status: 'Open',
    remarks: '',
  });
  const [aiItNoticeBrief, setAiItNoticeBrief] = useState<{
    din: string;
    summary: string;
    sections: string[];
    evidence: string[];
    points: string[];
  } | null>(null);
  const [aiItBusy, setAiItBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!subFocus?.subAction) return;
    if (
      subFocus.subAction.kind === 'itr_form' ||
      subFocus.subAction.kind === 'itr_1961_form' ||
      subFocus.subAction.kind === 'itr_2025_form'
    ) {
      setActiveFormModal(subFocus.subAction.value as ItrFormType);
      setFormModalSeq((s) => s + 1);
    }
  }, [subFocus]);
  const [actTesterParams, setActTesterParams] = useState<{
    fy: string;
    yearMode: 'fy' | 'ty';
    txDate: string;
    payDate: string;
    proceeding: ProceedingNature;
  }>({
    fy: ui.fy,
    yearMode: ui.yearMode || 'fy',
    txDate: '',
    payDate: '',
    proceeding: 'Original Return / Regular Computation',
  });
  const [provSearch, setProvSearch] = useState('');
  const [provCatFilter, setProvCatFilter] = useState<string>('ALL');
  const [simEntity, setSimEntity] = useState<TaxpayerEntityType>('Individual (<60)');
  const [simTaxableGross, setSimTaxableGross] = useState<number>(1500000);
  const [selectorInput, setSelectorInput] = useState<ItrSelectionAssistantInput>({
    taxpayerCategory: 'Individual',
    isResident: true,
    totalIncomeExceeds50L: false,
    housePropertyCount: '1',
    hasCapitalGains: false,
    ltcg112AOnlyUpTo125k: true,
    hasBusinessOrProfession: false,
    optsForPresumptive44AD_ADA_AE: false,
    presumptiveEligibleLimitMet: true,
    hasForeignAssetsOrIncome: false,
    isDirectorOrUnlistedEquityHolder: false,
    isUpdatedReturn139_8A: false,
    actContext: act2025 ? 'ACT_2025' : 'ACT_1961',
    yearLabel: act2025 ? (ui.ty !== 'N/A' ? ui.ty : '2026-27') : ayOf(ui.fy),
  });

  const testedActResolution = useMemo(
    () =>
      determineGoverningTaxAct({
        fy: actTesterParams.fy,
        yearMode: actTesterParams.yearMode,
        ty: actTesterParams.yearMode === 'ty' ? actTesterParams.fy : 'N/A',
        transactionDate: actTesterParams.txDate || undefined,
        paymentDate: actTesterParams.payDate || undefined,
        proceedingNature: actTesterParams.proceeding,
      }),
    [actTesterParams]
  );

  const filteredProvisions = useMemo(() => {
    const q = provSearch.trim().toLowerCase();
    return STATUTORY_PROVISION_MAP.filter((p) => {
      if (provCatFilter !== 'ALL' && p.category !== provCatFilter) return false;
      if (!q) return true;
      return (
        p.section1961.toLowerCase().includes(q) ||
        p.section2025.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.keyDifference2025.toLowerCase().includes(q)
      );
    });
  }, [provSearch, provCatFilter]);

  const entitySimResult = useMemo(() => {
    const schedules = createDefaultHeadSchedules();
    if (simEntity === 'Partnership Firm' || simEntity === 'LLP' || simEntity.includes('Company')) {
      if (schedules.pgbp) {
        schedules.pgbp.mode = 'Regular Books';
        schedules.pgbp.netProfitAsPerBooks = simTaxableGross;
        schedules.pgbp.grossTurnoverOrReceipts = simTaxableGross * 4;
      }
    } else if (simEntity === 'HUF') {
      if (schedules.houseProperty) {
        schedules.houseProperty.propertyType = 'Let-Out';
        schedules.houseProperty.grossRentReceived = Math.round(simTaxableGross * 0.6);
      }
      if (schedules.otherSources) {
        schedules.otherSources.fdAndBondsInterest = Math.round(simTaxableGross * 0.4);
      }
    } else {
      if (schedules.salary) schedules.salary.basicAndAllowances = simTaxableGross;
    }
    return computeEntityStatutoryTax({
      entityType: simEntity,
      act: act2025 ? 'ACT_2025' : 'ACT_1961',
      preferredRegime: 'New',
      headSchedules: schedules,
      matBookProfit: simEntity === 'Domestic Company (Regular)' ? Math.round(simTaxableGross * 1.25) : 0,
      trustVoluntaryReceipts: simEntity === 'Trust / Institution (Sec 11/12AB)' ? simTaxableGross : 0,
      trustApplicationAmount: simEntity === 'Trust / Institution (Sec 11/12AB)' ? Math.round(simTaxableGross * 0.85) : 0,
      fy: ui.fy,
    });
  }, [simEntity, simTaxableGross, act2025, ui.fy]);

  useEffect(() => {
    if (activeImportLog && ui.client && activeImportLog.code !== ui.client) {
      setActiveImportLog(null);
    }
    if (ui.client) {
      setFormClientCode(ui.client);
    }
  }, [ui.client]);

  const buildFormPayloadFor = (formType: ItrFormType, clientCodeOverride?: string) => {
    const code = clientCodeOverride !== undefined ? clientCodeOverride : formClientCode || ui.client;
    const cm = code
      ? itClients.find((c) => c.code === code) || clients.find((c) => c.code === code)
      : undefined;
    const itr = code
      ? itrFilings.find((i) => i.code === code && i.fy === ui.fy && i.itrForm === formType) ||
        itrFilings.find((i) => i.code === code && i.fy === ui.fy)
      : undefined;
    const comp = code
      ? taxComputations.find((c) => c.code === code && c.fy === ui.fy)
      : undefined;
    const imp = code
      ? itImports.find((im) => im.code === code && (im.fy || ui.fy) === ui.fy)
      : undefined;

    return buildItrFormPayload({
      formType,
      fy: ui.fy,
      yearMode: ui.yearMode,
      ty: ui.ty,
      firmName: state.firm.name,
      client: cm,
      itr,
      comp,
      importLog: imp,
    });
  };

  const resolveImportAnalytics = (log: ItImportedRecord) => {
    const linkedClient =
      clients.find((c) => c.code === log.code) ||
      clients.find((c) => log.pan && c.pan === log.pan);
    const resolvedCode = log.code || linkedClient?.code || '';
    const resolvedFy = log.fy || ui.fy;
    const linkedItr =
      (log.linkedItrId && itrFilings.find((i) => i.id === log.linkedItrId)) ||
      itrFilings.find((i) => i.code === resolvedCode && i.fy === resolvedFy) ||
      itrFilings.find((i) => log.pan && i.pan === log.pan && i.fy === resolvedFy);
    const linkedComp =
      (log.linkedCompId && taxComputations.find((c) => c.id === log.linkedCompId)) ||
      taxComputations.find((c) => c.code === resolvedCode && c.fy === resolvedFy) ||
      taxComputations.find((c) => log.pan && c.pan === log.pan && c.fy === resolvedFy);

    const pd = log.parsedDetails;
    const pi = pd?.personalInfo;
    const inc = pd?.incomeBreakdown || {
      salary: linkedComp?.salaryIncome || 0,
      houseProperty: linkedComp?.housePropertyIncome || 0,
      businessProfession: linkedComp?.businessIncome || 0,
      capitalGains: linkedComp?.capitalGains || 0,
      otherSources: linkedComp?.otherSources || 0,
      exemptIncome: 0,
      grossTotalIncome:
        (linkedComp?.salaryIncome || 0) +
        (linkedComp?.housePropertyIncome || 0) +
        (linkedComp?.businessIncome || 0) +
        (linkedComp?.capitalGains || 0) +
        (linkedComp?.otherSources || 0),
    };
    const ded = pd?.deductionsBreakdown || {
      sec80C: linkedComp?.deductions80C || 0,
      sec80D: linkedComp?.deductions80D || 0,
      sec80CCD: 0,
      sec80G: 0,
      otherChapVIA: linkedComp?.deductionsOther || 0,
      totalChapVIA:
        (linkedComp?.deductions80C || 0) +
        (linkedComp?.deductions80D || 0) +
        (linkedComp?.deductionsOther || 0),
    };
    const category: TaxComputationRecord['category'] =
      linkedComp?.category ||
      (pi?.constitution?.toLowerCase().includes('company')
        ? 'Domestic Company'
        : pi?.constitution?.toLowerCase().includes('firm') || pi?.constitution?.toLowerCase().includes('llp')
        ? 'Firm / LLP'
        : 'Individual (<60)');

    const calc = computeOldVsNewTax({
      category,
      salaryIncome: inc.salary || 0,
      housePropertyIncome: inc.houseProperty || 0,
      businessIncome: inc.businessProfession || 0,
      capitalGains: inc.capitalGains || 0,
      otherSources: inc.otherSources || 0,
      deductions80C: ded.sec80C || 0,
      deductions80D: ded.sec80D || 0,
      deductionsOther: (ded.sec80CCD || 0) + (ded.sec80G || 0) + (ded.otherChapVIA || 0),
    });

    const taxSum = pd?.taxSummary;
    const interestTotal =
      (linkedComp?.interest234A || 0) +
      (linkedComp?.interest234B || 0) +
      (linkedComp?.interest234C || 0);
    const tdsAndAdvanceTax =
      linkedComp?.tdsAndAdvanceTax ??
      taxSum?.tdsAndAdvanceTax ??
      linkedItr?.tdsAdvancePaid ??
      0;
    const advanceTaxPaid = linkedComp?.advanceTaxPaid ?? taxSum?.advanceTaxPaid ?? 0;
    const selfAssessmentTax = linkedComp?.selfAssessmentTax ?? taxSum?.selfAssessmentTax ?? 0;

    const oldTotalTax = linkedComp?.oldRegimeTax ?? taxSum?.oldTotalTax ?? calc.oldTotalTax;
    const newTotalTax = linkedComp?.newRegimeTax ?? taxSum?.newTotalTax ?? calc.newTotalTax;
    const recommendedRegime =
      linkedComp?.recommendedRegime || taxSum?.recommendedRegime || calc.recommended;

    const oldNetPayable = oldTotalTax + interestTotal - tdsAndAdvanceTax;
    const newNetPayable = newTotalTax + interestTotal - tdsAndAdvanceTax;
    const activeNetPayable = recommendedRegime === 'Old' ? oldNetPayable : newNetPayable;
    const detectedForm: ItrFormType =
      (linkedItr?.itrForm || taxSum?.itrForm || 'ITR-1') as ItrFormType;

    const exportPayload = buildItrFormPayload({
      formType: ITR_FORM_TYPES.includes(detectedForm) ? detectedForm : 'ITR-1',
      fy: resolvedFy,
      firmName: state.firm.name,
      client: linkedClient,
      itr: linkedItr,
      comp: linkedComp,
      importLog: log,
    });

    return {
      linkedClient,
      resolvedCode,
      resolvedFy,
      linkedItr,
      linkedComp,
      pd,
      pi,
      inc,
      ded,
      calc,
      taxSum,
      interestTotal,
      tdsAndAdvanceTax,
      advanceTaxPaid,
      selfAssessmentTax,
      oldTotalTax,
      newTotalTax,
      recommendedRegime,
      oldNetPayable,
      newNetPayable,
      activeNetPayable,
      detectedForm: ITR_FORM_TYPES.includes(detectedForm) ? detectedForm : ('ITR-1' as ItrFormType),
      exportPayload,
    };
  };

  const fyItrs = useMemo(
    () => itrFilings.filter((i) => i.fy === ui.fy && (!ui.client || i.code === ui.client)),
    [itrFilings, ui.fy, ui.client]
  );

  const fyComps = useMemo(
    () => taxComputations.filter((c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)),
    [taxComputations, ui.fy, ui.client]
  );

  const filteredItImports = useMemo(
    () =>
      itImports.filter(
        (log) => (!ui.client || log.code === ui.client)
      ),
    [itImports, ui.client]
  );

  const itDocuments = useMemo(() => {
    const itCategories = new Set<DocCategory>([
      'ITR JSON / Ack',
      'Form 26AS / AIS Extract',
      'Form 3CD Working Paper',
      'Audit Report',
      'MSME 43B(h) Declaration',
    ]);
    return allDocuments.filter((d) => {
      const isItSuite = d.suite === 'Income Tax' || itCategories.has(d.category);
      if (!isItSuite) return false;
      if (ui.client && d.code !== ui.client) return false;
      return true;
    });
  }, [allDocuments, ui.client]);

  const compChartData = useMemo(
    () =>
      fyComps.slice(0, 12).map((c) => ({
        name: c.assesseeName || c.code,
        oldRegime: c.oldRegimeTax,
        newRegime: c.newRegimeTax,
      })),
    [fyComps]
  );

  const confirmDeleteImport = (cascadeLinked: boolean) => {
    if (!deleteConfirmLog) return;
    if (onDeleteItImport) {
      onDeleteItImport(deleteConfirmLog.id, cascadeLinked);
    }
    if (activeImportLog?.id === deleteConfirmLog.id) {
      setActiveImportLog(null);
    }
    if (detailModalLog?.id === deleteConfirmLog.id) {
      setDetailModalLog(null);
    }
    setDeleteConfirmLog(null);
  };

  const openNewItDocModal = () => {
    setAddDocModal({
      id: uid(),
      code: defaultClient,
      suite: 'Income Tax',
      fy: ui.fy,
      q: 'Annual',
      form: 'ITR-3',
      category: 'ITR JSON / Ack',
      title: '',
      refNo: '',
      docDate: todayISO(),
      fileName: '',
      fileSize: '',
      version: 1,
      retentionYears: 8,
      status: 'Verified',
      remarks: `ICAI 8-Yr Retention Working Paper (AY ${ayOf(ui.fy)})`,
      updatedAt: new Date().toISOString(),
    });
  };

  const openDetailsModal = (log: ItImportedRecord) => {
    setDetailTab('tax');
    setUnmappedSearch('');
    setDetailModalLog(log);
  };

  const navigateToTracker = (
    tab: 'itr' | 'engine' | 'workbook' | 'adv_tax_firm',
    code?: string,
    compId?: string,
    workbookSubView?: 'page1' | 'page2' | 'working_paper' | 'workflow' | 'rate_engine' | 'schedules_2025'
  ) => {
    if (code && ui.client !== code && onChangeClient) {
      onChangeClient(code);
    }
    setForcedSubTab({
      tab,
      nonce: Date.now(),
      compId,
      clientCode: code,
      workbookSubView,
    });
    setDetailModalLog(null);
    onChangeTab('tracker');
  };

  const handleExportItrJson = (itr: ItrFilingRecord) => {
    const comp = taxComputations.find((c) => c.code === itr.code && c.fy === itr.fy);
    const cl = deductors.find((d) => d.code === itr.code);
    const json = exportItrToJson(itr, comp, cl);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${itr.itrForm}_${itr.pan || itr.code}_AY_${ayOf(itr.fy)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePortalCheck = async (portal: 'Income Tax e-Filing' | 'Income Tax India', url: string) => {
    setProbingPortal(true);
    const timeoutMs = (state.appSettings?.portalTimeoutSec || 6) * 1000;
    const res = await checkPortalConnectivity(url, timeoutMs);
    onLogPortalCheck({
      id: uid(),
      timestamp: new Date().toISOString(),
      portal,
      url,
      status: res.reachable ? 'Reachable' : 'Error',
      httpStatus: res.httpStatus,
      latencyMs: res.latencyMs,
      message: res.message || res.error || (res.reachable ? 'Portal Reachable' : 'Probe failed'),
    });
    setProbingPortal(false);
  };

  return (
    <div className="space-y-5">
      <SuiteAiSpecialistBanner
        suiteKind="incometax"
        clientCode={defaultClient || 'GENERAL'}
        fy={ui.fy}
        currentUser={currentUser}
      />
      {/* Dual-Act Governance, Date & Proceeding Resolver + Audited Manual Override */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-md font-black tracking-wide ${
                act2025 ? 'bg-[#881337] text-white' : 'bg-[#0f2145] text-white'
              }`}
            >
              {act2025 ? 'Income-tax Act, 2025 (Engine B)' : 'Income-tax Act, 1961 (Engine A)'}
            </span>
            <span className="text-slate-600 dark:text-slate-300 font-semibold">
              {dualActResolution.periodDisplay} · {act2025 ? 'Income-tax Rules, 2026' : 'Income-tax Rules, 1962'}
            </span>
            {dualActResolution.isManualOverride && (
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                Manual Override Active (Audited)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOverrideAudit((s) => !s)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer"
            >
              Override Trail ({(state.actOverrideAudit || []).length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 items-end">
          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase text-slate-500">Transaction / Filing Date</span>
            <input
              type="date"
              value={itTxnDate}
              onChange={(e) => setItTxnDate(e.target.value)}
              className="border border-slate-300 rounded px-2 py-1 font-mono bg-white"
            />
          </label>
          <label className="md:col-span-3 flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase text-slate-500">Proceeding Nature</span>
            <select
              value={itProceedingNature}
              onChange={(e) => setItProceedingNature(e.target.value as ProceedingNature)}
              className="border border-slate-300 rounded px-2 py-1 bg-white font-semibold"
            >
              <option value="Original Return / Regular Computation">Original Return / Regular Computation</option>
              <option value="Revised / Belated Return">Revised / Belated Return (139(4)/(5))</option>
              <option value="Updated Return (ITR-U)">Updated Return (ITR-U u/s 139(8A))</option>
              <option value="Reassessment / Sec 148 Proceeding">Reassessment / Notice (Sec 148)</option>
              <option value="Appellate / CIT(A) / ITAT Proceeding">Appellate / CIT(A) / ITAT Proceeding</option>
              <option value="TDS / TCS Deduction & Deposit">TDS / TCS Deduction &amp; Deposit</option>
            </select>
          </label>
          <label className="md:col-span-3 flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase text-slate-500">Override Act Mode</span>
            <select
              value={currentManualActOverride || 'AUTO'}
              onChange={(e) => {
                const chosen = e.target.value === 'AUTO' ? null : (e.target.value as 'ACT_1961' | 'ACT_2025');
                const auditEntry = createActOverrideAuditRecord({
                  actor: state.appUsers?.[0]?.name || 'Practice Partner',
                  clientCode: ui.client || 'ALL',
                  fy: ui.fy,
                  ty: ui.ty,
                  autoAct: dualActResolution.autoAct,
                  overrideAct: chosen,
                  proceedingType: itProceedingNature,
                  reason: overrideInputReason.trim() || (chosen ? 'Practitioner statutory election' : 'Reset to automatic date/year resolution'),
                });
                onMutateState?.((prev) => {
                  const nextMap = { ...(prev.itrActOverrides || {}) };
                  if (chosen) nextMap[overrideKey] = chosen;
                  else delete nextMap[overrideKey];
                  return {
                    ...prev,
                    itrActOverrides: nextMap,
                    actOverrideAudit: [auditEntry, ...(prev.actOverrideAudit || [])].slice(0, 80),
                  };
                }, `IT Act mode changed to ${chosen || 'Auto-Detect'} for ${overrideKey}`);
                notify(`Updated governing Income Tax Act to ${chosen || 'Auto-Detect'} (audited).`, 'info');
              }}
              className="border border-slate-300 rounded px-2 py-1 bg-white font-bold"
            >
              <option value="AUTO">Auto-Detect ({dualActResolution.autoAct === 'ACT_2025' ? '2025 Act' : '1961 Act'})</option>
              <option value="ACT_1961">Force Income-tax Act, 1961</option>
              <option value="ACT_2025">Force Income-tax Act, 2025</option>
            </select>
          </label>
          <label className="md:col-span-4 flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase text-slate-500">Override / Statutory Reason Note</span>
            <input
              type="text"
              value={overrideInputReason}
              onChange={(e) => setOverrideInputReason(e.target.value)}
              placeholder="e.g., Sec 148 notice pertains to AY 2024-25 saved u/s 536"
              className="border border-slate-300 rounded px-2 py-1 bg-white"
            />
          </label>
        </div>

        {dualActResolution.conflictWarning && (
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>{dualActResolution.conflictWarning}</span>
          </div>
        )}

        {showOverrideAudit && (state.actOverrideAudit || []).length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
            <div className="px-3 py-1.5 bg-slate-100 font-bold text-slate-800">
              Audited Act Override History
            </div>
            <div className="divide-y divide-slate-200">
              {(state.actOverrideAudit || []).slice(0, 10).map((a) => (
                <div key={a.id} className="px-3 py-1.5 flex flex-wrap justify-between gap-2 text-[11px]">
                  <span>
                    <strong>{a.actor}</strong> · {a.clientCode} (FY {a.fy}) · Auto {a.autoAct} →{' '}
                    <strong>{a.overrideAct ? `Forced ${a.overrideAct}` : 'Auto'}</strong> ({a.reason})
                  </span>
                  <span className="font-mono text-slate-500">{new Date(a.timestamp).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <SuiteSubTabStrip
        ariaLabel="Income Tax Modules"
        activeId={
          activeTab === 'master_workbook' ||
          activeTab === 'detailed_working_paper' ||
          activeTab === 'adv_tax_firm'
            ? 'tracker'
            : activeTab === 'formwise_itr' ||
              activeTab === 'itr_1961' ||
              activeTab === 'itr_2025' ||
              activeTab === 'itr_forms'
            ? 'dashboard'
            : activeTab
        }
        onSelect={onChangeTab}
        items={[
          { id: 'dashboard', group: 'Filing & Computation', label: 'IT Compliance Hub', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
          { id: 'tracker', group: 'Filing & Computation', label: 'Computation & Register', badge: fyItrs.length, icon: <Calculator className="w-3.5 h-3.5" /> },
          { id: 'statutory_engine', group: 'Filing & Computation', label: '1961 vs 2025 Engine', icon: <Scale className="w-3.5 h-3.5" /> },
          { id: 'compare', group: 'Filing & Computation', label: 'Client Comparison', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
          {
            id: 'imports',
            group: 'Data, Tax & Notices',
            label: 'Document Intelligence',
            badge: (state.documentIntelligenceRecords || []).length + filteredItImports.length,
            icon: <FileJson className="w-3.5 h-3.5" />,
          },
          { id: 'losses', group: 'Data, Tax & Notices', label: 'Loss C/F & Challan 280', icon: <Wallet className="w-3.5 h-3.5" /> },
          { id: 'notices', group: 'Data, Tax & Notices', label: 'IT Notices', badge: (state.itNotices || []).length, icon: <Gavel className="w-3.5 h-3.5" /> },
          { id: 'calendar', group: 'Data, Tax & Notices', label: 'Due Dates & Portal', icon: <CalendarClock className="w-3.5 h-3.5" /> },
        ]}
        rightActions={
          <>
            <button
              type="button"
              onClick={() => {
                const wb = XLSX.utils.book_new();
                const rows = [
                  ['Client', 'PAN', 'FY', 'ITR Form', 'Regime', 'Total Income', 'Tax Payable', 'TDS/Adv Paid', 'Status', 'Ack No'],
                  ...fyItrs.map((r) => [r.code, r.pan, r.fy, r.itrForm, r.regime, r.totalIncome, r.taxPayable, r.tdsAdvancePaid, r.status, r.ackNo]),
                ];
                XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'ITR_Filings');
                XLSX.writeFile(wb, `Income_Tax_Report_FY_${ui.fy}.xlsx`);
                notify('Income Tax Excel Exported', 'success');
              }}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={onPrintTab}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF ITR</span>
            </button>
          </>
        }
      />

      {/* 1. INCOME TAX ANALYTICS & PORTAL CONNECTIVITY */}
      {(activeTab === 'dashboard' ||
        activeTab === 'formwise_itr' ||
        activeTab === 'itr_1961' ||
        activeTab === 'itr_2025' ||
        activeTab === 'itr_forms') && (
        <div className="space-y-5">
          {/* Executive KPI Telemetry Strip — Deep Indigo (#5745A5) & Soft Periwinkle (#A99AE1) */}
          {(() => {
            const verifiedItrs = fyItrs.filter(
              (r) => r.status === 'e-Verified' || r.status === 'Processed u/s 143(1)'
            ).length;
            const pendingItrs = fyItrs.filter(
              (r) => r.status !== 'e-Verified' && r.status !== 'Processed u/s 143(1)'
            ).length;
            const totalTaxSavings = fyComps.reduce(
              (s, c) => s + Math.max(0, (c.oldRegimeTax || 0) - (c.newRegimeTax || 0)),
              0
            );
            const openItNotices = (state.itNotices || []).filter(
              (n) => (!ui.client || n.code === ui.client) && n.status !== 'Closed / Dropped'
            ).length;
            const aisCount = (state.itImports || []).filter(
              (im) => (!ui.client || im.code === ui.client) && im.fy === ui.fy
            ).length;
            return (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <SuiteKpiCard
                    label={`ITR Filings (AY ${ayOf(ui.fy)})`}
                    value={fyItrs.length}
                    sublabel={`${verifiedItrs} e-Verified · ${pendingItrs} Pending`}
                    accentColor="#5745A5"
                    icon={<FileText className="w-4 h-4" />}
                    onClick={() => navigateToTracker('itr')}
                  />
                  <SuiteKpiCard
                    label="Tax Computations & Regime Delta"
                    value={fyComps.length}
                    sublabel={`Regime Delta: ₹ ${totalTaxSavings.toLocaleString('en-IN')}`}
                    accentColor="#A99AE1"
                    icon={<Calculator className="w-4 h-4" />}
                    onClick={() => navigateToTracker('engine')}
                  />
                  <SuiteKpiCard
                    label="AIS / TIS / 26AS & Act Mode"
                    value={act2025 ? '2025 Act' : '1961 Act'}
                    sublabel={`${aisCount} AIS/26AS imports · ${act2025 ? 'Rules 2026' : 'Rules 1962'}`}
                    accentColor={act2025 ? '#16835B' : '#5745A5'}
                    icon={<Scale className="w-4 h-4" />}
                  />
                  <SuiteKpiCard
                    label="IT Docs, Challan 280 & Notices"
                    value={itDocuments.length}
                    sublabel={`${openItNotices} open notices · 44AB Audit linked`}
                    accentColor={openItNotices > 0 ? '#963D59' : '#B17A27'}
                    icon={<FolderOpen className="w-4 h-4" />}
                    onClick={() => onChangeTab('imports')}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5745A5] dark:text-[#A99AE1]">AIS / TIS &amp; 26AS Readiness</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mt-1 font-mono tabular-nums">{aisCount} import dataset(s) reconciled</div>
                    </div>
                    <button type="button" onClick={() => onChangeTab('imports')} className="px-3 py-1.5 rounded-lg bg-[#F3F0FA] dark:bg-slate-800 text-[#5745A5] dark:text-[#A99AE1] font-bold cursor-pointer whitespace-nowrap shrink-0 hover:bg-[#e9e3f7]">
                      Imports →
                    </button>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5745A5] dark:text-[#A99AE1]">Advance Tax &amp; Challan 280</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mt-1 font-mono tabular-nums">{(state.itChallans280 || []).filter((c) => !ui.client || c.code === ui.client).length} tax challan(s) logged</div>
                    </div>
                    <button type="button" onClick={() => onChangeTab('losses')} className="px-3 py-1.5 rounded-lg bg-[#F3F0FA] dark:bg-slate-800 text-[#5745A5] dark:text-[#A99AE1] font-bold cursor-pointer whitespace-nowrap shrink-0 hover:bg-[#e9e3f7]">
                      280 Log →
                    </button>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5745A5] dark:text-[#A99AE1]">44AB Tax Audit &amp; Notices</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mt-1 font-mono tabular-nums">{openItNotices} active notice(s) · {(state.auditClauses || []).length} 3CD clauses</div>
                    </div>
                    <button type="button" onClick={() => onChangeTab('notices')} className="px-3 py-1.5 rounded-lg bg-[#F3F0FA] dark:bg-slate-800 text-[#5745A5] dark:text-[#A99AE1] font-bold cursor-pointer whitespace-nowrap shrink-0 hover:bg-[#e9e3f7]">
                      Notices →
                    </button>
                  </div>
                </div>
              </>
            );
          })()}

          {/* Real-Time Portal Connectivity & Interactive IT Return Checklist */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7">
              <PortalConnectivityWidget highlightPortal="Income Tax" />
            </div>
            <div className="xl:col-span-5">
              <SuiteChecklistWidget
                returnCategory="IT"
                items={state.complianceChecklists || []}
                onToggleTask={onToggleChecklistItem}
                onQuickAddTask={onAddChecklistItem}
                onManageInUtilities={onManageChecklists}
              />
            </div>
          </div>

          <div className="aura-stage grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div
              {...getAuraCardProps(2, -2, 1.003)}
              className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-[#DCE3EC] dark:border-slate-800 p-4 shadow-xs"
            >
              <div className="aura-card-content">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5745A5] dark:text-[#A99AE1] mb-3">
                  Saved Old vs New Regime Tax Liability Comparison
                </h3>
                {compChartData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-lg">
                    Save a Tax Computation or import Pre-filled ITR JSON to visualize regime comparison.
                  </div>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={compChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="oldRegime" name="Old Regime Tax" fill="#5745A5" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="newRegime" name="New Regime (115BAC)" fill="#A99AE1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Sec 234A/234B/234C Interest Calculator */}
            <div
              {...getAuraCardProps(2, -2, 1.003)}
              className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
            >
              <div className="aura-card-content space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                  Section 234A / 234B / 234C Interest Simulator ({act2025 ? '2025 Act' : '1961 Act'})
                </h3>
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Total Tax (₹)</span>
                    <input type="number" value={int234Params.totalTax} onChange={(e) => setInt234Params({ ...int234Params, totalTax: Number(e.target.value) || 0 })} className="border border-slate-300 rounded p-1.5 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">TDS/TCS Credits</span>
                    <input type="number" value={int234Params.tdsCredits} onChange={(e) => setInt234Params({ ...int234Params, tdsCredits: Number(e.target.value) || 0 })} className="border border-slate-300 rounded p-1.5 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Advance Tax</span>
                    <input type="number" value={int234Params.advanceTax} onChange={(e) => setInt234Params({ ...int234Params, advanceTax: Number(e.target.value) || 0 })} className="border border-slate-300 rounded p-1.5 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Self-Asst Paid</span>
                    <input type="number" value={int234Params.selfAssessment} onChange={(e) => setInt234Params({ ...int234Params, selfAssessment: Number(e.target.value) || 0 })} className="border border-slate-300 rounded p-1.5 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">234A Delay (Mo)</span>
                    <input type="number" min={0} value={int234Params.monthsDelayA} onChange={(e) => setInt234Params({ ...int234Params, monthsDelayA: Number(e.target.value) || 0 })} className="border border-slate-300 rounded p-1.5 font-mono" />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">234B Months</span>
                    <input type="number" min={0} value={int234Params.monthsB} onChange={(e) => setInt234Params({ ...int234Params, monthsB: Number(e.target.value) || 0 })} className="border border-slate-300 rounded p-1.5 font-mono" />
                  </label>
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3 text-xs space-y-1">
                  <div className="grid grid-cols-4 gap-2 font-mono text-center">
                    <div><div className="text-[10px] text-slate-500 dark:text-slate-400">234A</div><strong>₹ {int234Result.interest234A.toLocaleString('en-IN')}</strong></div>
                    <div><div className="text-[10px] text-slate-500 dark:text-slate-400">234B</div><strong>₹ {int234Result.interest234B.toLocaleString('en-IN')}</strong></div>
                    <div><div className="text-[10px] text-slate-500 dark:text-slate-400">234C</div><strong>₹ {int234Result.interest234C.toLocaleString('en-IN')}</strong></div>
                    <div><div className="text-[10px] text-[#0f2145] dark:text-[#f5d061]">Net Payable</div><strong className="text-[#0f2145] dark:text-[#f5d061]">₹ {int234Result.netPayableOrRefund.toLocaleString('en-IN')}</strong></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Cross-Client Returns, Documents & Saved Tax Computations Overview */}
          <div
            {...getAuraCardProps(1.8, -2, 1.002)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
          >
            <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                  ITR Returns, Computations &amp; ICAI Working Papers ({ui.client ? `Client ${ui.client}` : 'All Clients'} · AY {ayOf(ui.fy)})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Displaying {fyItrs.length} return(s), {fyComps.length} saved computation(s), and {itDocuments.length} archived Income Tax document(s) (8-Yr ICAI SQC-1 retention).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  onClick={() => onChangeTab('imports')}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                  <span>IT Documents ({itDocuments.length})</span>
                </button>
                <button
                  onClick={() => navigateToTracker('itr')}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer"
                >
                  Open ITR Tracker ({fyItrs.length})
                </button>
                <button
                  onClick={() => navigateToTracker('engine')}
                  className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  Open Computation Engine ({fyComps.length})
                </button>
              </div>
            </div>
            {fyItrs.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px]">
                    <tr>
                      <th className="py-2 px-3">Client &amp; PAN</th>
                      <th className="py-2 px-3">ITR Form &amp; Regime</th>
                      <th className="py-2 px-3 text-right">Total Income</th>
                      <th className="py-2 px-3 text-right">Tax / Credits</th>
                      <th className="py-2 px-3 text-center">Status</th>
                      <th className="py-2 px-3 text-center">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {fyItrs.slice(0, 8).map((it) => {
                      const cl = clients.find((c) => c.code === it.code) || deductors.find((d) => d.code === it.code);
                      const matchedComp = fyComps.find((c) => c.code === it.code);
                      return (
                        <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{it.code} · {cl?.name || it.pan || 'Client'}</div>
                            <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">{it.pan || '—'}</div>
                          </td>
                          <td className="py-2 px-3">
                            <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">{it.itrForm}</span>
                            <span className="text-slate-500 dark:text-slate-400 ml-1">· {it.regime}</span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">₹ {it.totalIncome.toLocaleString('en-IN')}</td>
                          <td className="py-2 px-3 text-right font-mono text-[11px]">
                            <div>Tax: ₹ {it.taxPayable.toLocaleString('en-IN')}</div>
                            <div className="text-emerald-700">Paid: ₹ {it.tdsAdvancePaid.toLocaleString('en-IN')}</div>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10.5px] font-bold">{it.status}</span>
                          </td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <button
                              onClick={() => navigateToTracker('engine', it.code, matchedComp?.id)}
                              className="text-[#0f2145] dark:text-[#f5d061] font-bold hover:underline cursor-pointer"
                            >
                              Computation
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

          {/* Concise ITR Forms Coverage Cards — Click Open to Launch Full Interactive Fillable Form-Wise Studio */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                  ITR Forms Coverage (ITR-1 to ITR-7 &amp; ITR-U)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Click Open on any form to launch the complete interactive schedule workbench, prefill import, CBDT validation &amp; exports.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">Form Client Context:</span>
                <select
                  value={formClientCode}
                  onChange={(e) => setFormClientCode(e.target.value)}
                  className="border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">Blank Statutory Template</option>
                  {itClients.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name || c.pan}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(() => {
              const CONCISE_FORM_LABELS: Record<ItrFormType, { heading: string; tagline: string }> = {
                'ITR-1': { heading: 'ITR-1 (Sahaj)', tagline: 'Resident Individuals · Salary, 1 HP & OS ≤ ₹50L' },
                'ITR-2': { heading: 'ITR-2', tagline: 'Individuals & HUF · Capital Gains, >1 HP & Foreign Assets' },
                'ITR-3': { heading: 'ITR-3', tagline: 'Individuals & HUF · Business / Profession & 44AB' },
                'ITR-4': { heading: 'ITR-4 (Sugam)', tagline: 'Presumptive Sec 44AD / 44ADA / 44AE ≤ ₹50L' },
                'ITR-5': { heading: 'ITR-5', tagline: 'Partnership Firms, LLPs, AOPs, BOIs & Co-op' },
                'ITR-6': { heading: 'ITR-6', tagline: 'Domestic & Foreign Companies (MAT / 115BAA)' },
                'ITR-7': { heading: 'ITR-7', tagline: 'Charitable Trusts, Sec 11/12AB & Institutions' },
                'ITR-U': { heading: 'ITR-U (Updated Return)', tagline: 'Updated Return u/s 139(8A) & Sec 140B Tax' },
              };

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
                  {ITR_FORM_TYPES.map((f) => {
                    const formCount = fyItrs.filter((r) => r.itrForm === f).length;
                    const info = CONCISE_FORM_LABELS[f];
                    return (
                      <div
                        key={f}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#0f2145] dark:text-[#f5d061] text-sm">
                              {info.heading}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                              {formCount} Filed
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                            {info.tagline}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2.5 border-t border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveFormModal(f);
                              setFormModalSeq((s) => s + 1);
                            }}
                            className="flex-1 min-h-[32px] inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3 h-3 text-[#d4af37]" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadItrFormAsWord(buildFormPayloadFor(f))}
                            title={`Download ${f} in MS Word (.doc)`}
                            className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 text-slate-800 dark:text-slate-100 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3 text-blue-700" />
                            <span>Word</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadItrFormAsPdf(buildFormPayloadFor(f))}
                            title={`Download ${f} in PDF (.pdf)`}
                            className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Interactive ITR Selection Assistant & Income-tax Act 2025 Notified Forms Readiness */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 text-xs items-stretch">
            <div className="xl:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3.5">
              <div className="space-y-3.5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                    Interactive ITR Form Selection Assistant (1961 &amp; 2025 Act)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Evaluates taxpayer constitution, income sources, presumptive thresholds &amp; disqualifiers to determine exact statutory ITR form.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Taxpayer Category</span>
                    <select
                      value={selectorInput.taxpayerCategory}
                      onChange={(e) => setSelectorInput({ ...selectorInput, taxpayerCategory: e.target.value as any })}
                      className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="Individual">Individual</option>
                      <option value="HUF">HUF</option>
                      <option value="Firm / LLP">Partnership Firm / LLP</option>
                      <option value="Company">Company (Domestic / Foreign)</option>
                      <option value="Trust / AOP / Political Party">Trust / Sec 11 / AOP</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">House Properties</span>
                    <select
                      value={selectorInput.housePropertyCount}
                      onChange={(e) => setSelectorInput({ ...selectorInput, housePropertyCount: e.target.value as any })}
                      className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="0">None</option>
                      <option value="1">1 House Property</option>
                      <option value="2+">2 or More Properties</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Governing Act Year</span>
                    <select
                      value={selectorInput.actContext}
                      onChange={(e) => {
                        const actCtx = e.target.value as 'ACT_1961' | 'ACT_2025';
                        setSelectorInput({
                          ...selectorInput,
                          actContext: actCtx,
                          yearLabel: actCtx === 'ACT_2025' ? '2026-27' : '2026-27',
                        });
                      }}
                      className="min-h-[36px] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="ACT_1961">IT Act 1961 (AY 2026-27)</option>
                      <option value="ACT_2025">IT Act 2025 (Tax Year 2026-27)</option>
                    </select>
                  </label>
                </div>

                {/* Symmetrical 4x2 Toggle Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  {[
                    { key: 'isResident', label: 'Resident (ROR)' },
                    { key: 'totalIncomeExceeds50L', label: 'Income > ₹50L' },
                    { key: 'hasCapitalGains', label: 'Capital Gains' },
                    { key: 'hasBusinessOrProfession', label: 'Business / Prof.' },
                    { key: 'optsForPresumptive44AD_ADA_AE', label: '44AD / 44ADA / AE' },
                    { key: 'hasForeignAssetsOrIncome', label: 'Foreign Assets' },
                    { key: 'isDirectorOrUnlistedEquityHolder', label: 'Director / Unlisted' },
                    { key: 'isUpdatedReturn139_8A', label: 'Updated 139(8A)' },
                  ].map((opt) => (
                    <label
                      key={opt.key}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-800/40 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean((selectorInput as any)[opt.key])}
                        onChange={(e) =>
                          setSelectorInput({ ...selectorInput, [opt.key]: e.target.checked })
                        }
                        className="shrink-0 accent-[#0f2145]"
                      />
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {(() => {
                const rec = evaluateItrSelectionAssistant(selectorInput);
                return (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[10.5px] uppercase font-bold text-slate-500">Recommended ITR Form · {rec.yearDisplay}</span>
                        <div className="text-base font-black text-[#0f2145] dark:text-[#f5d061]">
                          {rec.recommendedForm}
                          {rec.alternateForm ? <span className="text-xs font-semibold text-slate-500 ml-2">(Alt: {rec.alternateForm})</span> : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFormModal(rec.recommendedForm);
                          setFormModalSeq((s) => s + 1);
                        }}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#17336b] text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                      >
                        Open {rec.recommendedForm} Dossier →
                      </button>
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
                      {rec.reasons.map((r, i) => <li key={i}>{r}</li>)}
                      {rec.disqualifications.map((d, i) => <li key={`dq-${i}`} className="text-amber-800 dark:text-amber-300">Caution: {d}</li>)}
                    </ul>
                  </div>
                );
              })()}
            </div>

            <div className="xl:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Income-tax Act, 2025 Notified Forms (Tax Year 2026-27+)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Effective 01-Apr-2026, the Assessment Year vs Previous Year dichotomy ends. Tax Year 2026-27 is NOT AY 2027-28.
                  </p>
                </div>
                <div className="space-y-2.5 text-[11px]">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-1">
                    <div className="font-bold text-slate-900 dark:text-slate-100">Dual-Act Period Separation (Strict Compliance)</div>
                    <div className="text-slate-600 dark:text-slate-300">
                      • <strong>FY 2025-26 = AY 2026-27</strong>: Governed strictly by Income-tax Act, 1961 (ITR-1..7, Sec 139, 115BAC).
                    </div>
                    <div className="text-emerald-800 dark:text-emerald-300">
                      • <strong>Tax Year 2026-27 (01-Apr-2026 to 31-Mar-2027)</strong>: Governed strictly by Income-tax Act, 2025 (Clause 263 Unified Returns, Sec 202 New Slabs).
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-1">
                    <div className="font-bold text-slate-900 dark:text-slate-100">Notified Mapping Overview</div>
                    <div>• Unified Individuals / Salaried → Simplified Sahaj 2025 Equivalent</div>
                    <div>• Presumptive Traders / Professionals → Presumptive Clause Return</div>
                    <div>• Corporate / Trust / NPO Filers → Single Schedule III &amp; Simplified Application Table</div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveFormModal('ITR-1');
                  setFormModalSeq((s) => s + 1);
                }}
                className="w-full min-h-[38px] py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
              >
                Open Interactive ITR Form Studio (1961 / 2025 Act) →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1C. DUAL STATUTORY ENGINE (1961 VS 2025) & CROSSWALK */}
      {activeTab === 'statutory_engine' && (
        <div className="space-y-5 text-xs">
          {/* Applicability & Legal Transition Tester */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-6 bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
              <div className="font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                Statutory Transition Resolver (Income-tax Act, 1961 vs Income-tax Act, 2025)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Assessment / Tax Year</span>
                  <select
                    value={actTesterParams.fy}
                    onChange={(e) => {
                      const v = e.target.value;
                      setActTesterParams((p) => ({
                        ...p,
                        fy: v,
                        yearMode: parseInt(v, 10) >= 2026 ? 'ty' : 'fy',
                      }));
                    }}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    {['2023-24', '2024-25', '2025-26', '2026-27', '2027-28'].map((y) => (
                      <option key={y} value={y}>{parseInt(y, 10) >= 2026 ? `TY ${y}` : `FY ${y} (AY ${ayOf(y)})`}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Transaction Date (Opt.)</span>
                  <input
                    type="date"
                    value={actTesterParams.txDate}
                    onChange={(e) => setActTesterParams((p) => ({ ...p, txDate: e.target.value }))}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Proceeding Nature</span>
                  <select
                    value={actTesterParams.proceeding}
                    onChange={(e) => setActTesterParams((p) => ({ ...p, proceeding: e.target.value as ProceedingNature }))}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900"
                  >
                    {[
                      'Original Return / Regular Computation',
                      'TDS / TCS Deduction & Deposit',
                      'Revised / Belated Return',
                      'Updated Return (ITR-U)',
                      'Reassessment / Sec 148 Proceeding',
                      'Appellate / CIT(A) / ITAT Proceeding',
                    ].map((pr) => (
                      <option key={pr} value={pr}>{pr}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className={`p-3.5 rounded-xl border ${testedActResolution.governingAct === 'ACT_2025' ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'} space-y-1.5`}>
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm text-[#0f2145] dark:text-[#f5d061]">
                    Governing Statute: {testedActResolution.actTitle}
                  </span>
                  <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded bg-amber-100 text-[#9a6b06] border border-amber-300">
                    {testedActResolution.yearLabel}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {testedActResolution.rulesTitle} · Effective: {testedActResolution.effectiveWindow}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{testedActResolution.legalBasis}</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  {testedActResolution.transitionalNotes.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
              </div>
            </div>

            {/* Entity & Advance Tax Multi-Category Engine */}
            <div className="xl:col-span-6 bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
              <div className="font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                Multi-Entity Tax &amp; 4-Installment Advance Tax Simulator
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Taxpayer Category</span>
                  <select
                    value={simEntity}
                    onChange={(e) => setSimEntity(e.target.value as TaxpayerEntityType)}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-semibold"
                  >
                    {[
                      'Individual (<60)',
                      'Senior Citizen (60-80)',
                      'Super Senior (80+)',
                      'HUF',
                      'Non-Resident',
                      'Partnership Firm',
                      'LLP',
                      'Domestic Company (Regular)',
                      'Domestic Company (115BAA / 22%)',
                      'Foreign Company (35%)',
                      'Trust / Institution (Sec 11/12AB)',
                    ].map((et) => (
                      <option key={et} value={et}>{et}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Gross Taxable / Receipt Base (₹)</span>
                  <input
                    type="number"
                    value={simTaxableGross}
                    onChange={(e) => setSimTaxableGross(Number(e.target.value) || 0)}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-900 font-mono"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
                <div>
                  <div className="text-[10px] uppercase text-slate-500">Recommended Form</div>
                  <div className="font-black text-[#0f2145] dark:text-[#f5d061]">{entitySimResult.recommendedItr}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">Net Tax Liability</div>
                  <div className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                    ₹ {entitySimResult.activeRegimeTax.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">MAT / AMT (if any)</div>
                  <div className="font-mono font-black text-amber-700 dark:text-amber-300 tabular-nums">
                    ₹ {entitySimResult.matOrAmtTax.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 font-bold">
                    <tr>
                      <th className="py-1.5 px-2.5">Advance Tax Installment</th>
                      <th className="py-1.5 px-2.5">Due Date</th>
                      <th className="py-1.5 px-2.5 text-right">Cumulative Req.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {entitySimResult.advanceTaxSchedule.map((row) => (
                      <tr key={row.installment}>
                        <td className="py-1.5 px-2.5 font-sans font-semibold">{row.installment}</td>
                        <td className="py-1.5 px-2.5">{row.dueDate}</td>
                        <td className="py-1.5 px-2.5 text-right font-bold">₹ {row.cumulativeRequired.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Searchable Section 1961 <-> Clause 2025 Mapping Database */}
          <div className="bg-white dark:bg-[#0c182e] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-black text-sm text-[#0f2145] dark:text-[#f5d061]">
                  Verified Section-to-Clause Statutory Crosswalk (IT Act, 1961 ↔ IT Act, 2025)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Zero blind conversion: inspect exact legal continuity, transitional rules, and differences across {STATUTORY_PROVISION_MAP.length} statutory chapters.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={provSearch}
                  onChange={(e) => setProvSearch(e.target.value)}
                  placeholder="Search section, clause, topic..."
                  className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 w-56"
                />
                <select
                  value={provCatFilter}
                  onChange={(e) => setProvCatFilter(e.target.value)}
                  className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 font-semibold"
                >
                  <option value="ALL">All Categories</option>
                  {['Salary', 'House Property', 'Business & Profession', 'Capital Gains', 'Other Sources', 'Deductions & Exemptions', 'Tax Regimes & Entity', 'Returns & Filing', 'TDS / TCS', 'Audit & Assessment'].map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Category / Subject</th>
                    <th className="py-2 px-3">Income-tax Act, 1961</th>
                    <th className="py-2 px-3">Income-tax Act, 2025</th>
                    <th className="py-2 px-3">Applicability &amp; Key Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredProvisions.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 align-top">
                      <td className="py-2.5 px-3">
                        <span className="text-[10px] font-bold uppercase text-[#0f2145] dark:text-[#d4af37]">{p.category}</span>
                        <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">{p.subject}</div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">{p.cbdtReference}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 dark:text-slate-200">{p.section1961}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">{p.section2025}</td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                        <div>{p.applicabilityRule}</div>
                        <div className="text-[#0f2145] dark:text-[#f5d061] font-semibold">2025 Transition: {p.keyDifference2025}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. TRACKER, ICAI TAX ENGINE, 15-ENTITY MASTER WORKBOOK & FIRM ADVANCE TAX */}
      {(activeTab === 'tracker' ||
        activeTab === 'master_workbook' ||
        activeTab === 'detailed_working_paper' ||
        activeTab === 'adv_tax_firm') && (
        <div className="space-y-4">
          <IncomeTaxTab
            state={state}
            initialSubTab={
              activeTab === 'master_workbook' || activeTab === 'detailed_working_paper'
                ? 'workbook'
                : activeTab === 'adv_tax_firm'
                ? 'adv_tax_firm'
                : 'itr'
            }
            forcedSubTab={
              forcedSubTab ||
              (activeTab === 'detailed_working_paper'
                ? { tab: 'workbook', nonce: 1, workbookSubView: 'working_paper' }
                : activeTab === 'master_workbook'
                ? { tab: 'workbook', nonce: 1, workbookSubView: 'page1' }
                : activeTab === 'adv_tax_firm'
                ? { tab: 'adv_tax_firm', nonce: 1 }
                : undefined)
            }
            onAddItr={onAddItr}
            onUpdateItr={onUpdateItr}
            onDeleteItr={onDeleteItr}
            onSaveComputation={onSaveComputation}
            onDeleteComputation={onDeleteComputation}
            onPrintTab={onPrintTab}
            onNavigateInternalTab={onChangeTab}
            onNavigateSuite={onNavigateSuite}
            onOpenFormStudio={() => {
              setActiveFormModal('ITR-1');
              setFormModalSeq((s) => s + 1);
            }}
          />

          {fyItrs.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs text-xs space-y-2">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4" />
                <span>One-Click ITR Return JSON Export (ITD-Compatible Structure)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {fyItrs.map((it) => (
                  <button
                    key={it.id}
                    onClick={() => handleExportItrJson(it)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-slate-50 hover:bg-[#0f2145] hover:text-white font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{it.code} · {it.itrForm} ({it.pan || 'PAN'})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. UNIFIED MULTI-FILE PRE-FILLED DATA, FORM 26AS & DOCUMENT INTELLIGENCE */}
      {activeTab === 'imports' && (
        <DocumentIntelligenceHub
          state={state}
          currentUser={currentUser}
          actorName={currentUser?.name || currentUser?.username || 'Practitioner'}
          selectedClientCode={ui.client}
          defaultFy={ui.fy}
          onMutateState={(updater, auditSummary) => {
            onMutateState?.(updater, auditSummary);
          }}
          onOpenItrFiling={(code) => navigateToTracker('itr', code)}
          onOpenTaxEngine={(code) => navigateToTracker('engine', code)}
          onOpenMasterWorkbook={(code) => navigateToTracker('workbook', code)}
          onOpenFormStudio={(code, formType) => {
            if (code && ui.client !== code && onChangeClient) {
              onChangeClient(code);
            }
            if (code) setFormClientCode(code);
            setFormModalSeq((s) => s + 1);
            setActiveFormModal((formType || 'ITR-1') as ItrFormType);
          }}
          onOpenClientVault={(code) => {
            if (code && ui.client !== code && onChangeClient) {
              onChangeClient(code);
            }
            onNavigateSuite?.('utilities', 'vault');
          }}
          onSelectClient={(code) => {
            if (code && ui.client !== code && onChangeClient) {
              onChangeClient(code);
            }
          }}
          onAddLegacyItDocument={onAddDocument ? openNewItDocModal : undefined}
          onInspectLegacyImport={openDetailsModal}
          onDeleteLegacyImport={onDeleteItImport ? (log) => setDeleteConfirmLog(log) : undefined}
          legacyDocuments={itDocuments}
        />
      )}

      {/* 3B. SIDE-BY-SIDE CLIENT COMPARISON */}
      {activeTab === 'compare' && (
        <IncomeTaxClientComparison
          state={state}
          onOpenItrTracker={(code) => navigateToTracker('itr', code)}
          onOpenTaxEngine={(code, compId) => navigateToTracker('engine', code, compId)}
          onPrintComparison={onPrintTab}
        />
      )}

      {/* 3C. LOSS SET-OFF & 8-YR CARRY FORWARD + CHALLAN 280 ADVANCE TAX */}
      {activeTab === 'losses' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Loss Set-Off &amp; 8-Year Carry-Forward Register (Sec 70-80)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onMutateState) return;
                const incurred = Number(newLoss.incurredAmount || 0);
                const setOff = Number(newLoss.setOffAmount || 0);
                const startY = parseInt((newLoss.originFy || ui.fy).slice(0, 4), 10) + 8;
                const item: LossCarryForwardRecord = {
                  id: `loss-${uid()}`,
                  code: defaultClient || 'GENERAL',
                  originFy: newLoss.originFy || ui.fy,
                  lossHead: newLoss.lossHead || 'Non-Speculative Business',
                  incurredAmount: incurred,
                  setOffAmount: setOff,
                  carriedForwardAmount: Math.max(0, incurred - setOff),
                  expiryFy: newLoss.lossHead === 'Unabsorbed Depreciation' ? 'Indefinite' : `${startY}-${String(startY + 1).slice(-2)}`,
                  returnFiledOnTime: newLoss.returnFiledOnTime !== false,
                  remarks: newLoss.remarks || '',
                };
                onMutateState((prev) => ({ ...prev, lossCarryForwards: [item, ...(prev.lossCarryForwards || [])] }), `Added Loss Carry Forward (${item.lossHead})`);
                setNewLoss({ originFy: ui.fy, lossHead: 'Non-Speculative Business', incurredAmount: 0, setOffAmount: 0, returnFiledOnTime: true, remarks: '' });
                notify('Loss Carry-Forward Entry Saved', 'success');
              }}
              className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <select value={newLoss.lossHead} onChange={(e) => setNewLoss({ ...newLoss, lossHead: e.target.value as any })} className="col-span-2 border rounded px-2.5 py-1.5 bg-white font-semibold">
                <option value="House Property">House Property Loss (8 Yrs · Sec 71B)</option>
                <option value="Non-Speculative Business">Business Loss (8 Yrs · Sec 72)</option>
                <option value="Speculative Business">Speculative Loss (4 Yrs · Sec 73)</option>
                <option value="STCL">Short-Term Capital Loss (8 Yrs · Sec 74)</option>
                <option value="LTCL">Long-Term Capital Loss (8 Yrs · Sec 74)</option>
                <option value="Unabsorbed Depreciation">Unabsorbed Depreciation (Indefinite · Sec 32(2))</option>
              </select>
              <input type="number" placeholder="Loss Incurred (₹)" value={newLoss.incurredAmount || ''} onChange={(e) => setNewLoss({ ...newLoss, incurredAmount: Number(e.target.value) || 0 })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <input type="number" placeholder="Set-Off This FY (₹)" value={newLoss.setOffAmount || ''} onChange={(e) => setNewLoss({ ...newLoss, setOffAmount: Number(e.target.value) || 0 })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={newLoss.returnFiledOnTime !== false} onChange={(e) => setNewLoss({ ...newLoss, returnFiledOnTime: e.target.checked })} /> Filed u/s 139(1) On-Time</label>
              <button type="submit" className="px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer">+ Add Loss Entry</button>
            </form>
            <div className="divide-y divide-slate-100">
              {(state.lossCarryForwards || []).filter((l) => !ui.client || l.code === ui.client).map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">{l.lossHead} (Origin FY {l.originFy})</div>
                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      C/F: ₹ {l.carriedForwardAmount.toLocaleString('en-IN')} · Expiry: {l.expiryFy} · {l.returnFiledOnTime ? 'Eligible u/s 80' : 'Belated (Barred except HP/Dep)'}
                    </div>
                  </div>
                  {onMutateState && (
                    <button type="button" onClick={() => onMutateState((prev) => ({ ...prev, lossCarryForwards: (prev.lossCarryForwards || []).filter((x) => x.id !== l.id) }))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              ))}
              {(state.lossCarryForwards || []).length === 0 && <div className="py-4 text-center text-slate-500 dark:text-slate-400">No brought-forward losses logged.</div>}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Challan 280 &amp; Quarterly Advance Tax (15% / 45% / 75% / 100%)</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onMutateState) return;
                const totalAmount = (newChallan280.taxAmount || 0) + (newChallan280.surcharge || 0) + (newChallan280.cess || 0) + (newChallan280.interest || 0);
                const item: TaxChallan280Record = {
                  id: `ch280-${uid()}`,
                  code: defaultClient || 'GENERAL',
                  fy: ui.fy,
                  pan: clients.find((c) => c.code === defaultClient)?.pan || '',
                  paymentType: newChallan280.paymentType || 'Advance Tax Q1',
                  bsrCode: (newChallan280.bsrCode || '').trim(),
                  challanNo: (newChallan280.challanNo || '').trim(),
                  depositDate: newChallan280.depositDate || todayISO(),
                  taxAmount: Number(newChallan280.taxAmount || 0),
                  surcharge: Number(newChallan280.surcharge || 0),
                  cess: Number(newChallan280.cess || 0),
                  interest: Number(newChallan280.interest || 0),
                  totalAmount,
                  status: 'Verified',
                  remarks: '',
                };
                onMutateState((prev) => ({ ...prev, itChallans280: [item, ...(prev.itChallans280 || [])] }), `Logged Challan 280 ₹${totalAmount}`);
                setNewChallan280({ paymentType: 'Advance Tax Q1', bsrCode: '', challanNo: '', depositDate: todayISO(), taxAmount: 0, surcharge: 0, cess: 0, interest: 0 });
                notify('Challan 280 Recorded', 'success');
              }}
              className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <select value={newChallan280.paymentType} onChange={(e) => setNewChallan280({ ...newChallan280, paymentType: e.target.value as any })} className="col-span-2 border rounded px-2.5 py-1.5 bg-white font-semibold">
                <option value="Advance Tax Q1">Advance Tax Q1 (15% by 15-Jun)</option>
                <option value="Advance Tax Q2">Advance Tax Q2 (45% by 15-Sep)</option>
                <option value="Advance Tax Q3">Advance Tax Q3 (75% by 15-Dec)</option>
                <option value="Advance Tax Q4">Advance Tax Q4 (100% by 15-Mar)</option>
                <option value="Self-Assessment Tax (300)">Self-Assessment Tax (Code 300)</option>
                <option value="Regular Assessment (400)">Regular Assessment Tax (Code 400)</option>
              </select>
              <input maxLength={7} placeholder="7-Digit BSR Code" value={newChallan280.bsrCode || ''} onChange={(e) => setNewChallan280({ ...newChallan280, bsrCode: e.target.value })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <input maxLength={5} placeholder="5-Digit Challan No" value={newChallan280.challanNo || ''} onChange={(e) => setNewChallan280({ ...newChallan280, challanNo: e.target.value })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <input type="number" placeholder="Tax Amount (₹)" value={newChallan280.taxAmount || ''} onChange={(e) => setNewChallan280({ ...newChallan280, taxAmount: Number(e.target.value) || 0 })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <button type="submit" className="px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer">+ Log Challan 280</button>
            </form>
            <div className="divide-y divide-slate-100">
              {(state.itChallans280 || []).filter((c) => c.fy === ui.fy && (!ui.client || c.code === ui.client)).map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100">{c.paymentType} · ₹ {c.totalAmount.toLocaleString('en-IN')}</div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">BSR: {c.bsrCode || '—'} · Challan: {c.challanNo || '—'} · {fmtD(c.depositDate)}</div>
                  </div>
                  {onMutateState && (
                    <button type="button" onClick={() => onMutateState((prev) => ({ ...prev, itChallans280: (prev.itChallans280 || []).filter((x) => x.id !== c.id) }))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              ))}
              {(state.itChallans280 || []).length === 0 && <div className="py-4 text-center text-slate-500 dark:text-slate-400">No Challan 280 tax payments logged for FY {ui.fy}.</div>}
            </div>
          </div>

          <div className="lg:col-span-2">
            <IntegratedChallanPaymentCenter
              state={state}
              currentUser={currentUser}
              suiteContext="incometax"
              onMutateState={onMutateState}
              activeClientCode={ui.client}
              activeFy={ui.fy}
            />
          </div>
        </div>
      )}

      {/* 3D. INCOME TAX NOTICES & AI REPLY ANALYZER */}
      {activeTab === 'notices' && (
        <div className="aura-stage space-y-4 text-xs">
          <div
            {...getAuraCardProps(2, -1)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs"
          >
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Income Tax Notices &amp; Proceedings (139(9) / 143(1) / 148 / CIT(A))</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onMutateState) return;
                const item: ItNoticeRecord = {
                  id: `itn-${uid()}`,
                  code: defaultClient || 'GENERAL',
                  fy: ui.fy,
                  pan: clients.find((c) => c.code === defaultClient)?.pan || '',
                  sectionRef: newItNotice.sectionRef || '143(1) Intimation',
                  din: (newItNotice.din || '').trim(),
                  issueDate: newItNotice.issueDate || todayISO(),
                  dueDate: newItNotice.dueDate || todayISO(),
                  demandAmount: Number(newItNotice.demandAmount || 0),
                  status: 'Open',
                  replySummary: '',
                  remarks: newItNotice.remarks || '',
                };
                onMutateState((prev) => ({ ...prev, itNotices: [item, ...(prev.itNotices || [])] }), `Added IT Notice ${item.sectionRef} (${item.din})`);
                setNewItNotice({ sectionRef: '143(1) Intimation', din: '', issueDate: todayISO(), dueDate: todayISO(), demandAmount: 0, remarks: '' });
                notify('Income Tax Notice Recorded', 'success');
              }}
              className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <select value={newItNotice.sectionRef} onChange={(e) => setNewItNotice({ ...newItNotice, sectionRef: e.target.value as any })} className="border rounded px-2.5 py-1.5 bg-white font-semibold">
                <option value="139(9) Defective">139(9) Defective</option>
                <option value="143(1) Intimation">143(1) Intimation</option>
                <option value="143(2) Scrutiny">143(2) Scrutiny</option>
                <option value="148 Reassessment">148 Reassessment</option>
                <option value="154 Rectification">154 Rectification</option>
                <option value="CIT(A) Appeal">CIT(A) Appeal</option>
                <option value="245 Refund Adjust">245 Refund Adjust</option>
              </select>
              <input placeholder="DIN / Reference No" value={newItNotice.din || ''} onChange={(e) => setNewItNotice({ ...newItNotice, din: e.target.value })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <input type="number" placeholder="Demand (₹)" value={newItNotice.demandAmount || ''} onChange={(e) => setNewItNotice({ ...newItNotice, demandAmount: Number(e.target.value) || 0 })} className="border rounded px-2.5 py-1.5 bg-white font-mono" />
              <input placeholder="Summary / Particulars" value={newItNotice.remarks || ''} onChange={(e) => setNewItNotice({ ...newItNotice, remarks: e.target.value })} className="border rounded px-2.5 py-1.5 bg-white" />
              <button type="submit" className="px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer">+ Log IT Notice</button>
            </form>
            <div className="divide-y divide-slate-100">
              {(state.itNotices || []).filter((n) => !ui.client || n.code === ui.client).map((n) => (
                <div key={n.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">{n.sectionRef}</span> · DIN: <span className="font-mono">{n.din || '—'}</span> · Demand: <strong>₹ {n.demandAmount.toLocaleString('en-IN')}</strong>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{n.remarks || 'Statutory notice logged for reply preparation'}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={aiItBusy === n.id}
                      onClick={async () => {
                        setAiItBusy(n.id);
                        const res = await aiAnalyzeNotice({
                          suite: 'Income Tax',
                          noticeRef: n.din || n.sectionRef,
                          noticeType: n.sectionRef,
                          demandAmount: n.demandAmount,
                          noticeText: `${n.sectionRef} DIN ${n.din}, Demand ₹${n.demandAmount}, Details: ${n.remarks}`,
                        });
                        setAiItBusy(null);
                        if (!res.success) {
                          notify('AI Notice Analyzer Unavailable', 'error', res.error);
                          return;
                        }
                        setAiItNoticeBrief({
                          din: `${n.sectionRef} (${n.din || n.code})`,
                          summary: res.summary || '',
                          sections: res.applicableSections || [],
                          evidence: res.requiredEvidence || [],
                          points: res.draftReplyPoints || [],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" /> {aiItBusy === n.id ? 'Analyzing...' : 'AI Draft Reply'}
                    </button>
                    {onMutateState && (
                      <button type="button" onClick={() => onMutateState((prev) => ({ ...prev, itNotices: (prev.itNotices || []).filter((x) => x.id !== n.id) }))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                </div>
              ))}
              {(state.itNotices || []).length === 0 && <div className="py-6 text-center text-slate-500 dark:text-slate-400">No Income Tax notices logged.</div>}
            </div>
          </div>

          {aiItNoticeBrief && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-2">
              <div className="flex justify-between items-center font-bold text-indigo-900">
                <span className="flex items-center gap-1.5"><Bot className="w-4 h-4" /> AI Reply Brief — {aiItNoticeBrief.din}</span>
                <button type="button" onClick={() => setAiItNoticeBrief(null)}><X className="w-4 h-4" /></button>
              </div>
              <p className="text-indigo-950">{aiItNoticeBrief.summary}</p>
              <ul className="list-disc pl-4 space-y-0.5 text-indigo-950">
                {aiItNoticeBrief.sections.map((s, i) => <li key={`s-${i}`}><strong>Section:</strong> {s}</li>)}
                {aiItNoticeBrief.evidence.map((e, i) => <li key={`e-${i}`}><strong>Evidence:</strong> {e}</li>)}
                {aiItNoticeBrief.points.map((p, i) => <li key={`p-${i}`}><strong>Draft Point:</strong> {p}</li>)}
              </ul>
            </div>
          )}

          <StatutoryNoticeAiReplyPanel
            suite="Income Tax"
            clientName={clients.find((c) => c.code === defaultClient)?.name || defaultClient || 'Assessee'}
            taxId={clients.find((c) => c.code === defaultClient)?.pan}
            fy={ui.fy}
            notices={(state.itNotices || [])
              .filter((n) => !ui.client || n.code === ui.client)
              .map((n) => ({
                id: n.id,
                reference: n.din || n.sectionRef,
                sectionOrForm: n.sectionRef,
                demandAmount: n.demandAmount,
                issueDate: n.issueDate,
                dueDate: n.dueDate,
                summary: n.remarks || '',
                taxId: n.pan,
              }))}
            onSaveDraftReply={
              onMutateState
                ? (noticeId, draftText) => {
                    if (!noticeId) {
                      notify('Select a logged IT notice above or save draft locally via Download/Copy.', 'info');
                      return;
                    }
                    onMutateState(
                      (prev) => ({
                        ...prev,
                        itNotices: (prev.itNotices || []).map((x) =>
                          x.id === noticeId ? { ...x, replySummary: draftText } : x
                        ),
                      }),
                      `Saved AI Draft Reply to IT Notice ${noticeId}`
                    );
                    notify('AI Draft Reply saved to Income Tax Notice record.', 'success');
                  }
                : undefined
            }
          />
        </div>
      )}

      {/* 4. IT DUE DATES & PORTAL DIAGNOSTICS */}
      {activeTab === 'calendar' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Income Tax Portal Connectivity &amp; Official Resources</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Checks live HTTPS reachability to <code>incometax.gov.in</code> &amp; <code>incometaxindia.gov.in</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                onClick={() => handlePortalCheck('Income Tax e-Filing', PORTAL_URLS.INCOME_TAX)}
                disabled={probingPortal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Test e-Filing Portal</span>
              </button>
              <button
                onClick={() => handlePortalCheck('Income Tax India', PORTAL_URLS.IT_INDIA_LAWS)}
                disabled={probingPortal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Test IT Laws Portal</span>
              </button>
              <a href={PORTAL_URLS.INCOME_TAX} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 font-bold hover:bg-slate-50">
                incometax.gov.in <ExternalLink className="w-3 h-3" />
              </a>
              <a href={PORTAL_URLS.IT_INDIA_LAWS} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 font-bold hover:bg-slate-50">
                incometaxindia.gov.in <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {(state.portalLogs || []).filter((l) => l.portal !== 'GSTN').length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
              <div className="font-bold text-slate-800">IT Portal Connectivity History</div>
              {(state.portalLogs || []).filter((l) => l.portal !== 'GSTN').slice(0, 4).map((l) => (
                <div key={l.id} className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded border border-slate-200">
                  <div>
                    <span className={`font-bold ${l.status === 'Reachable' ? 'text-emerald-700' : 'text-rose-700'}`}>{l.portal} · {l.status}</span> — {l.message}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {l.httpStatus ? `HTTP ${l.httpStatus} · ` : ''}{l.latencyMs ? `${l.latencyMs}ms` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-[#0f2145] dark:text-[#f5d061]">
              Income Tax &amp; Tax Audit Statutory Calendar (AY {ayOf(ui.fy)})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2 px-3">Suite</th>
                  <th className="py-2 px-3">Return / Compliance</th>
                  <th className="py-2 px-3">Applicability</th>
                  <th className="py-2 px-3 text-center">Statutory Date</th>
                  <th className="py-2 px-3 text-center">Effective / Extended</th>
                  <th className="py-2 px-3">CBDT Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {itCalendar.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 font-semibold">{item.suite}</td>
                    <td className="py-2.5 px-3 font-bold text-[#0f2145] dark:text-[#f5d061]">{item.returnType}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{item.clientApplicability}</td>
                    <td className="py-2.5 px-3 text-center font-mono">{fmtD(item.statutoryDueDate)}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                      {fmtD(getEffectiveCalendarDate(item))}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">{item.notificationRef}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* UPGRADED INCOME TAX IMPORT DETAILS MODAL */}
      {detailModalLog && (() => {
        const linkedClient =
          clients.find((c) => c.code === detailModalLog.code) ||
          clients.find((c) => detailModalLog.pan && c.pan === detailModalLog.pan);
        const linkedDeductor =
          deductors.find((d) => d.code === detailModalLog.code) ||
          deductors.find((d) => detailModalLog.pan && d.pan === detailModalLog.pan);
        const resolvedCode = detailModalLog.code || linkedClient?.code || linkedDeductor?.code || '';
        const resolvedFy = detailModalLog.fy || ui.fy;
        const linkedItr =
          itrFilings.find((i) => i.code === resolvedCode && i.fy === resolvedFy) ||
          itrFilings.find((i) => detailModalLog.pan && i.pan === detailModalLog.pan && i.fy === resolvedFy);
        const linkedComp =
          taxComputations.find((c) => c.code === resolvedCode && c.fy === resolvedFy) ||
          taxComputations.find((c) => detailModalLog.pan && c.pan === detailModalLog.pan && c.fy === resolvedFy);

        const pd = detailModalLog.parsedDetails;
        const pi = pd?.personalInfo;
        const inc = pd?.incomeBreakdown || (linkedComp
          ? {
              salary: linkedComp.salaryIncome,
              houseProperty: linkedComp.housePropertyIncome,
              businessProfession: linkedComp.businessIncome,
              capitalGains: linkedComp.capitalGains,
              otherSources: linkedComp.otherSources,
              exemptIncome: 0,
              grossTotalIncome:
                (linkedComp.salaryIncome || 0) +
                (linkedComp.housePropertyIncome || 0) +
                (linkedComp.businessIncome || 0) +
                (linkedComp.capitalGains || 0) +
                (linkedComp.otherSources || 0),
            }
          : undefined);
        const ded = pd?.deductionsBreakdown || (linkedComp
          ? {
              sec80C: linkedComp.deductions80C,
              sec80D: linkedComp.deductions80D,
              sec80CCD: 0,
              sec80G: 0,
              otherChapVIA: linkedComp.deductionsOther,
              totalChapVIA:
                (linkedComp.deductions80C || 0) +
                (linkedComp.deductions80D || 0) +
                (linkedComp.deductionsOther || 0),
            }
          : undefined);
        const taxSum = pd?.taxSummary || (linkedComp
          ? {
              itrForm: linkedItr?.itrForm,
              detectedFy: linkedComp.fy,
              ay: detailModalLog.ay,
              recommendedRegime: linkedComp.recommendedRegime,
              oldTaxableIncome: linkedItr?.totalIncome || 0,
              newTaxableIncome: linkedItr?.totalIncome || 0,
              oldTotalTax: linkedComp.oldRegimeTax,
              newTotalTax: linkedComp.newRegimeTax,
              savings: Math.abs((linkedComp.oldRegimeTax || 0) - (linkedComp.newRegimeTax || 0)),
              tdsAndAdvanceTax: linkedComp.tdsAndAdvanceTax,
              advanceTaxPaid: linkedComp.advanceTaxPaid || 0,
              selfAssessmentTax: linkedComp.selfAssessmentTax || 0,
              netPayableOrRefund:
                (linkedComp.recommendedRegime === 'New' ? linkedComp.newRegimeTax : linkedComp.oldRegimeTax) -
                (linkedComp.tdsAndAdvanceTax || 0),
            }
          : undefined);
        const tdsRows = pd?.tdsSchedule || [];
        const bankRows = pd?.bankAccounts || [];
        const filteredUnmapped = (detailModalLog.unmappedData || []).filter((u) => {
          const q = unmappedSearch.trim().toLowerCase();
          if (!q) return true;
          return u.keyPath.toLowerCase().includes(q) || u.valuePreview.toLowerCase().includes(q);
        });

        const totalTdsGross = tdsRows.reduce((s, r) => s + (r.grossAmount || 0), 0);
        const totalTdsTax = tdsRows.reduce((s, r) => s + (r.tdsAmount || 0), 0);

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800">
              {/* Modal Header */}
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#0f2145] text-white text-[10.5px] font-bold">
                      {detailModalLog.docType}
                    </span>
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                      {pi?.assesseeName || linkedClient?.name || detailModalLog.pan || detailModalLog.fileName}
                    </h3>
                    {resolvedCode && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10.5px] font-bold">
                        Client {resolvedCode}
                      </span>
                    )}
                    {(pi?.pan || detailModalLog.pan) && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10.5px] font-bold text-slate-700">
                        PAN: {pi?.pan || detailModalLog.pan}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10.5px] font-bold">
                      AY {detailModalLog.ay} · FY {resolvedFy}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    File: <span className="font-semibold text-slate-700">{detailModalLog.fileName}</span> · Imported{' '}
                    {new Date(detailModalLog.timestamp).toLocaleString()}
                  </div>
                </div>
                <button
                  onClick={() => setDetailModalLog(null)}
                  aria-label="Close Import Details"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Tab Switcher */}
              <div className="px-5 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'profile', label: 'Assessee & Client Profile', icon: <UserCheck className="w-3.5 h-3.5" /> },
                  { id: 'income', label: 'Income & Ch. VI-A Deductions', icon: <Wallet className="w-3.5 h-3.5" /> },
                  { id: 'tax', label: 'Tax & Regime Computation', icon: <Calculator className="w-3.5 h-3.5" /> },
                  { id: 'tds', label: `TDS / 26AS Schedule (${tdsRows.length})`, icon: <ReceiptText className="w-3.5 h-3.5" /> },
                  { id: 'keys', label: `Mapped (${detailModalLog.mappedSummary.length}) & Unmapped (${detailModalLog.unmappedData.length})`, icon: <FileJson className="w-3.5 h-3.5" /> },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setDetailTab(tab.id as any)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                      detailTab === tab.id
                        ? 'bg-[#0f2145] text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                {/* Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">ITR Form &amp; Regime</div>
                    <div className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] mt-0.5">
                      {taxSum?.itrForm || linkedItr?.itrForm || 'ITR-1'} · {taxSum?.recommendedRegime || 'New'} Regime
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Gross Total Income</div>
                    <div className="text-sm font-black text-slate-900 dark:text-slate-100 font-mono mt-0.5">
                      ₹ {(inc?.grossTotalIncome || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">TDS / Adv Tax Credits</div>
                    <div className="text-sm font-black text-emerald-700 font-mono mt-0.5">
                      ₹ {(taxSum?.tdsAndAdvanceTax || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 dark:bg-slate-900/60">
                    <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Net Tax Payable / (Refund)</div>
                    <div className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] font-mono mt-0.5">
                      ₹ {(taxSum?.netPayableOrRefund || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {/* TAB 1: PROFILE & CLIENT */}
                {detailTab === 'profile' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Assessee Name</div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {pi?.assesseeName || linkedClient?.name || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">PAN</div>
                        <div className="font-mono font-bold text-[#0f2145] dark:text-[#f5d061] mt-0.5">
                          {pi?.pan || linkedClient?.pan || detailModalLog.pan || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Client Master Link</div>
                        <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {resolvedCode ? `${resolvedCode} (${linkedClient?.clientId || 'Synced'})` : 'Not Linked'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Constitution / Category</div>
                        <div className="font-semibold text-slate-800 mt-0.5">
                          {pi?.constitution || linkedClient?.constitution || '—'} ({pi?.category || linkedClient?.category || 'Individual / HUF'})
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">DOB / Date of Inc.</div>
                        <div className="font-mono text-slate-800 mt-0.5">
                          {pi?.dobOrDoi || linkedClient?.dateOfIncorporation || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Aadhaar / Enrolment ID</div>
                        <div className="font-mono text-slate-800 mt-0.5">{pi?.aadhaar || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Mobile No</div>
                        <div className="font-mono text-slate-800 mt-0.5">
                          {pi?.mobile || linkedClient?.mobile || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Email Address</div>
                        <div className="text-slate-800 mt-0.5 break-all">
                          {pi?.email || linkedClient?.email || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">IT Ward / Circle / Sec</div>
                        <div className="text-slate-800 mt-0.5">
                          {pi?.wardCircle || linkedClient?.itWardCircle || '—'}
                          {pi?.filingSection ? ` (Sec ${pi.filingSection})` : ''}
                        </div>
                      </div>
                      <div className="sm:col-span-3">
                        <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Address, State &amp; PIN</div>
                        <div className="text-slate-800 mt-0.5">
                          {[
                            pi?.address || linkedClient?.address,
                            pi?.state || linkedClient?.state,
                            pi?.pinCode || linkedClient?.pinCode,
                          ]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </div>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-100 px-3.5 py-2 font-bold text-slate-800 flex items-center gap-1.5 border-b border-slate-200">
                        <Landmark className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                        <span>Bank Accounts Reported in Pre-filled Data ({bankRows.length})</span>
                      </div>
                      {bankRows.length === 0 ? (
                        <div className="p-4 text-center text-slate-500 dark:text-slate-400 overflow-x-auto">No bank account entries present in this import file.</div>
                      ) : (
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px]">
                            <tr>
                              <th className="py-2 px-3">Bank Name</th>
                              <th className="py-2 px-3">IFSC Code</th>
                              <th className="py-2 px-3">Account Number</th>
                              <th className="py-2 px-3">Account Type</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {bankRows.map((b, idx) => (
                              <tr key={idx}>
                                <td className="py-2 px-3 font-semibold">{b.bankName}</td>
                                <td className="py-2 px-3 font-mono">{b.ifsc || '—'}</td>
                                <td className="py-2 px-3 font-mono">{b.accountNo || '—'}</td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{b.accountType || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: INCOME & DEDUCTIONS */}
                {detailTab === 'income' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-[#0f2145] text-white px-3.5 py-2 font-bold">
                        5 Heads of Income Breakdown
                      </div>
                      <div className="divide-y divide-slate-100">
                        {[
                          { label: 'Income under Head Salaries', val: inc?.salary || 0 },
                          { label: 'Income from House Property', val: inc?.houseProperty || 0 },
                          { label: 'Profits & Gains of Business / Profession', val: inc?.businessProfession || 0 },
                          { label: 'Capital Gains (STCG / LTCG)', val: inc?.capitalGains || 0 },
                          { label: 'Income from Other Sources', val: inc?.otherSources || 0 },
                          { label: 'Exempt Income (Schedule EI)', val: inc?.exemptIncome || 0 },
                        ].map((row) => (
                          <div key={row.label} className="px-3.5 py-2.5 flex items-center justify-between">
                            <span className="text-slate-700">{row.label}</span>
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">₹ {row.val.toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                        <div className="px-3.5 py-2.5 flex items-center justify-between bg-slate-50 dark:bg-slate-900/60 font-black text-[#0f2145] dark:text-[#f5d061]">
                          <span>Gross Total Income</span>
                          <span className="font-mono">₹ {(inc?.grossTotalIncome || 0).toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-800 text-white px-3.5 py-2 font-bold">
                        Chapter VI-A Deductions Breakdown
                      </div>
                      <div className="divide-y divide-slate-100">
                        {[
                          { label: 'Section 80C (LIC / PPF / ELSS / PF)', val: ded?.sec80C || 0 },
                          { label: 'Section 80D (Medical Insurance)', val: ded?.sec80D || 0 },
                          { label: 'Section 80CCD (NPS Contributions)', val: ded?.sec80CCD || 0 },
                          { label: 'Section 80G (Eligible Donations)', val: ded?.sec80G || 0 },
                          { label: 'Other Chapter VI-A Deductions', val: ded?.otherChapVIA || 0 },
                        ].map((row) => (
                          <div key={row.label} className="px-3.5 py-2.5 flex items-center justify-between">
                            <span className="text-slate-700">{row.label}</span>
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">₹ {row.val.toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                        <div className="px-3.5 py-2.5 flex items-center justify-between bg-amber-50 font-black text-amber-950">
                          <span>Total Chapter VI-A Deductions</span>
                          <span className="font-mono">₹ {(ded?.totalChapVIA || 0).toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: FULL ICAI TAX & REGIME COMPUTATION */}
                {detailTab === 'tax' && (() => {
                  const info = resolveImportAnalytics(detailModalLog);
                  return (
                    <div className="space-y-4">
                      {/* Populated ITR Return Header Strip */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Populated Return Form</div>
                          <div className="font-black text-[#0f2145] dark:text-[#f5d061] mt-0.5">{info.detectedForm} · Sec {info.pi?.filingSection || '139(1)'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Filing Status &amp; Ack No</div>
                          <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">{info.linkedItr?.status || 'Computation Ready'}</div>
                          <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">{info.linkedItr?.ackNo || 'Pending'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Advance + Self-Asst + TDS</div>
                          <div className="font-mono font-bold text-emerald-700 mt-0.5">₹ {info.tdsAndAdvanceTax.toLocaleString('en-IN')}</div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Adv: ₹ {info.advanceTaxPaid.toLocaleString('en-IN')} · SA: ₹ {info.selfAssessmentTax.toLocaleString('en-IN')}</div>
                        </div>
                        <div className="flex flex-col justify-between">
                          <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Download Dossier</div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <button
                              onClick={() => downloadItrFormAsWord(info.exportPayload)}
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-[11px] cursor-pointer"
                            >
                              Word (.doc)
                            </button>
                            <button
                              onClick={() => downloadItrFormAsPdf(info.exportPayload)}
                              className="px-2.5 py-1 rounded bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-[11px] cursor-pointer"
                            >
                              PDF
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Detailed Line-by-Line ICAI Statement of Computation */}
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="bg-[#0f2145] text-white px-4 py-2 flex items-center justify-between">
                          <span className="font-bold">ICAI Statement of Total Income &amp; Tax Liability (Old vs New 115BAC)</span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500 text-white text-[10.5px] font-bold">
                            Recommended: {info.recommendedRegime} Regime (Saves ₹ {info.calc.savings.toLocaleString('en-IN')})
                          </span>
                        </div>
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-slate-100 border-b border-slate-200 text-[11px] text-slate-700">
                            <tr>
                              <th className="py-2 px-3">Statutory Particular</th>
                              <th className="py-2 px-3 text-right">Old Regime (₹)</th>
                              <th className="py-2 px-3 text-right">New Regime 115BAC (₹)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                            <tr><td className="py-1.5 px-3 font-sans">1. Income from Salaries</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.salary || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.salary || 0).toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">2. Income from House Property</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.houseProperty || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.houseProperty || 0).toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">3. Profits &amp; Gains of Business / Profession</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.businessProfession || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.businessProfession || 0).toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">4. Capital Gains (STCG / LTCG)</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.capitalGains || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.capitalGains || 0).toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">5. Income from Other Sources</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.otherSources || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.inc.otherSources || 0).toLocaleString('en-IN')}</td></tr>
                            <tr className="bg-slate-50 font-bold"><td className="py-1.5 px-3 font-sans">Gross Total Income (GTI)</td><td className="py-1.5 px-3 text-right">₹ {info.calc.grossTotalIncome.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {info.calc.grossTotalIncome.toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">Less: Standard Deduction u/s 16(ia)</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(info.calc.oldStandardDeduction || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {info.calc.newStandardDeduction.toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">Less: Chapter VI-A Deductions</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {(info.calc.oldChapVIA || 0).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right text-slate-400">₹ 0</td></tr>
                            <tr className="bg-slate-50 dark:bg-slate-900/60 font-black text-[#0f2145] dark:text-[#f5d061]"><td className="py-2 px-3 font-sans">Net Taxable Income (u/s 288A)</td><td className="py-2 px-3 text-right">₹ {info.calc.oldTaxableIncome.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹ {info.calc.newTaxableIncome.toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">Tax on Total Income (Slab / Rate)</td><td className="py-1.5 px-3 text-right">₹ {(info.calc.oldBaseTax ?? info.calc.oldSlabTax).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.calc.newBaseTax ?? info.calc.newSlabTax).toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">Less: Rebate u/s 87A</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {info.calc.oldRebate87A.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {info.calc.newRebate87A.toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">Add: Surcharge + 4% H&amp;E Cess</td><td className="py-1.5 px-3 text-right">₹ {((info.calc.oldSurcharge || 0) + info.calc.oldCess).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {((info.calc.newSurcharge || 0) + info.calc.newCess).toLocaleString('en-IN')}</td></tr>
                            <tr className="bg-slate-100 font-bold"><td className="py-1.5 px-3 font-sans">Total Tax Liability (u/s 288B) + Int. 234A/B/C</td><td className="py-1.5 px-3 text-right">₹ {(info.oldTotalTax + info.interestTotal).toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right">₹ {(info.newTotalTax + info.interestTotal).toLocaleString('en-IN')}</td></tr>
                            <tr><td className="py-1.5 px-3 font-sans">Less: Prepaid Taxes (TDS + TCS + Adv + SA)</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {info.tdsAndAdvanceTax.toLocaleString('en-IN')}</td><td className="py-1.5 px-3 text-right text-emerald-700">- ₹ {info.tdsAndAdvanceTax.toLocaleString('en-IN')}</td></tr>
                            <tr className="bg-amber-50 font-black border-t-2 border-slate-300">
                              <td className="py-2 px-3 font-sans">Net Tax Payable / (Refund Receivable)</td>
                              <td className={`py-2 px-3 text-right ${info.oldNetPayable > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {info.oldNetPayable >= 0 ? `₹ ${info.oldNetPayable.toLocaleString('en-IN')}` : `(₹ ${Math.abs(info.oldNetPayable).toLocaleString('en-IN')})`}
                              </td>
                              <td className={`py-2 px-3 text-right ${info.newNetPayable > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {info.newNetPayable >= 0 ? `₹ ${info.newNetPayable.toLocaleString('en-IN')}` : `(₹ ${Math.abs(info.newNetPayable).toLocaleString('en-IN')})`}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {(detailModalLog.icaiNotes || []).length > 0 && (
                        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                          <div className="font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4" />
                            <span>ICAI Compliance &amp; Audit Working Paper Summary</span>
                          </div>
                          <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-950">
                            {detailModalLog.icaiNotes!.map((n, i) => (
                              <li key={i}>{n}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* TAB 4: TDS / 26AS SCHEDULE */}
                {detailTab === 'tds' && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    {tdsRows.length === 0 ? (
                      <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                        No TDS / TCS / AIS / 26AS deductor rows were detected in this uploaded file.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-[#0f2145] text-white text-[11px]">
                            <tr>
                              <th className="py-2 px-3">Deductor / Source Name</th>
                              <th className="py-2 px-3">TAN</th>
                              <th className="py-2 px-3">Section / Code</th>
                              <th className="py-2 px-3">Origin</th>
                              <th className="py-2 px-3 text-right">Gross Paid / Credited</th>
                              <th className="py-2 px-3 text-right">TDS / TCS Claimed</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {tdsRows.map((row, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">{row.deductorName}</td>
                                <td className="py-2 px-3 font-mono">{row.tan || '—'}</td>
                                <td className="py-2 px-3 font-mono text-[#0f2145] dark:text-[#f5d061] font-bold">{row.section}</td>
                                <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{row.source}</td>
                                <td className="py-2 px-3 text-right font-mono">₹ {(row.grossAmount || 0).toLocaleString('en-IN')}</td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">₹ {(row.tdsAmount || 0).toLocaleString('en-IN')}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="bg-slate-100 border-t border-slate-200 font-black">
                            <tr>
                              <td colSpan={4} className="py-2 px-3">Total ({tdsRows.length} entries)</td>
                              <td className="py-2 px-3 text-right font-mono">₹ {totalTdsGross.toLocaleString('en-IN')}</td>
                              <td className="py-2 px-3 text-right font-mono text-emerald-700">₹ {totalTdsTax.toLocaleString('en-IN')}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 5: MAPPED & UNMAPPED KEYS */}
                {detailTab === 'keys' && (
                  <div className="space-y-4">
                    <div className="border border-slate-200 rounded-xl p-3.5">
                      <div className="font-bold text-slate-800 mb-2">
                        Mapped Fields Populated ({detailModalLog.mappedSummary.length})
                      </div>
                      {detailModalLog.mappedSummary.length === 0 ? (
                        <div className="text-slate-500 dark:text-slate-400">No field summary entries recorded.</div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {detailModalLog.mappedSummary.map((m, idx) => (
                            <div key={idx} className="p-2 rounded bg-slate-50 border border-slate-200">
                              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">{m.target}</div>
                              <div className="font-bold text-slate-800">{m.field}</div>
                              <div className="font-mono text-[#0f2145] dark:text-[#f5d061] truncate" title={m.value}>{m.value}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-amber-800">
                          Unmapped Raw JSON Keys ({filteredUnmapped.length} of {detailModalLog.unmappedData.length})
                        </div>
                        <div className="relative w-full sm:w-64">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                          <input
                            type="text"
                            value={unmappedSearch}
                            onChange={(e) => setUnmappedSearch(e.target.value)}
                            placeholder="Filter key path or value..."
                            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                          />
                        </div>
                      </div>
                      {filteredUnmapped.length === 0 ? (
                        <div className="text-slate-500 dark:text-slate-400 py-3 text-center">No matching unmapped keys found.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg font-mono text-[11px]">
                          {filteredUnmapped.map((u, idx) => (
                            <div key={idx} className="px-3 py-1.5 flex items-center justify-between gap-3 hover:bg-slate-50">
                              <span className="font-bold text-slate-800 break-all">{u.keyPath}</span>
                              <span className="text-slate-600 dark:text-slate-300 shrink-0 max-w-[45%] truncate" title={u.valuePreview}>
                                {u.valuePreview}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer Navigation */}
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-500 dark:text-slate-400">
                  Client, Vault Document, ITR Return &amp; Tax Computation records are synchronized.
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onDeleteItImport && (
                    <button
                      onClick={() => setDeleteConfirmLog(detailModalLog)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white font-bold cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Import</span>
                    </button>
                  )}
                  {onOpenClientMaster && resolvedCode && (
                    <button
                      onClick={() => {
                        setDetailModalLog(null);
                        onOpenClientMaster(resolvedCode);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold cursor-pointer"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>View Client Master ({resolvedCode})</span>
                    </button>
                  )}
                  <button
                    onClick={() => navigateToTracker('itr', resolvedCode)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-[#0f2145] text-slate-800 font-bold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                    <span>Open ITR Return</span>
                  </button>
                  <button
                    onClick={() => navigateToTracker('engine', resolvedCode, linkedComp?.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Open Tax Computation Engine</span>
                  </button>
                  <button
                    onClick={() => setDetailModalLog(null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* DELETE PRE-FILLED JSON / IMPORT CONFIRMATION MODAL */}
      {deleteConfirmLog && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-md w-full border-t-4 border-t-rose-600 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-rose-950/30 flex items-center justify-between">
              <div className="font-bold text-sm text-rose-800 dark:text-[#f5d061] flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <span>Delete Uploaded {deleteConfirmLog.docType}</span>
              </div>
              <button onClick={() => setDeleteConfirmLog(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-700 dark:text-slate-300">
                You are deleting <strong className="text-slate-900 dark:text-slate-100">{deleteConfirmLog.fileName}</strong>
                {deleteConfirmLog.code ? ` (Client ${deleteConfirmLog.code})` : ''} · AY {deleteConfirmLog.ay}.
              </p>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 space-y-1">
                <div><strong>Option 1:</strong> Remove only the uploaded import log &amp; archived Vault document, keeping the ITR filing &amp; tax computation sheet.</div>
                <div><strong>Option 2:</strong> Clean rollback — remove the import log, Vault document, AND its auto-created ITR return, tax computation &amp; recon rows.</div>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={() => confirmDeleteImport(false)}
                  className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold cursor-pointer"
                >
                  Delete Import Log &amp; Vault Document Only
                </button>
                <button
                  onClick={() => confirmDeleteImport(true)}
                  className="w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Delete Import + Linked ITR Return, Computation &amp; Recon
                </button>
                <button
                  onClick={() => setDeleteConfirmLog(null)}
                  className="w-full py-1.5 px-3 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE INCOME TAX DOCUMENT CONFIRMATION MODAL */}
      {deleteConfirmDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-sm w-full border-t-4 border-t-rose-600 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 dark:bg-rose-950/30 flex items-center justify-between">
              <div className="font-bold text-sm text-rose-800 dark:text-[#f5d061] flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <span>Delete IT Document</span>
              </div>
              <button onClick={() => setDeleteConfirmDoc(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700 dark:text-slate-300">
                Permanently remove <strong>{deleteConfirmDoc.title}</strong> ({deleteConfirmDoc.fileName || deleteConfirmDoc.refNo}) from the Income Tax Documents repository?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setDeleteConfirmDoc(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (onDeleteDocument) onDeleteDocument(deleteConfirmDoc.id);
                    setDeleteConfirmDoc(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  Delete Document
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD SUPPORTING INCOME TAX DOCUMENT MODAL */}
      {addDocModal && onAddDocument && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-lg w-full border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Add Income Tax Document / ICAI Working Paper</h3>
              <button onClick={() => setAddDocModal(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddDocument({ ...addDocModal, updatedAt: new Date().toISOString() });
                setAddDocModal(null);
              }}
              className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Income Tax Client *</span>
                <select
                  value={addDocModal.code}
                  onChange={(e) => setAddDocModal({ ...addDocModal, code: e.target.value })}
                  className="bg-slate-50 border border-slate-300 rounded p-2"
                >
                  <option value="">{itClients.length > 0 ? 'Select IT Client' : 'General IT Practice'}</option>
                  {itClients.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} - {c.name || c.pan}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Document Category</span>
                <select
                  value={addDocModal.category}
                  onChange={(e) => setAddDocModal({ ...addDocModal, category: e.target.value as DocCategory })}
                  className="bg-slate-50 border border-slate-300 rounded p-2 font-semibold"
                >
                  <option value="ITR JSON / Ack">ITR JSON / Ack</option>
                  <option value="Form 26AS / AIS Extract">Form 26AS / AIS Extract</option>
                  <option value="Form 3CD Working Paper">Form 3CD Working Paper</option>
                  <option value="Audit Report">Audit Report (3CA/3CB-3CD)</option>
                  <option value="MSME 43B(h) Declaration">MSME 43B(h) Declaration</option>
                  <option value="Other Supporting Doc">Other Supporting Doc</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold text-slate-700">Document Title *</span>
                <input
                  type="text"
                  required
                  value={addDocModal.title}
                  onChange={(e) => setAddDocModal({ ...addDocModal, title: e.target.value })}
                  placeholder="e.g. ITR-V Signed Acknowledgement / Tax Audit UDIN Working Paper"
                  className="border border-slate-300 rounded p-2"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Form / Reference No</span>
                <input
                  type="text"
                  value={addDocModal.refNo}
                  onChange={(e) => setAddDocModal({ ...addDocModal, refNo: e.target.value })}
                  placeholder="Ack / UDIN / Ref No"
                  className="border border-slate-300 rounded p-2 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Status</span>
                <select
                  value={addDocModal.status}
                  onChange={(e) => setAddDocModal({ ...addDocModal, status: e.target.value as DocStatus })}
                  className="bg-slate-50 border border-slate-300 rounded p-2 font-bold"
                >
                  <option value="Verified">Verified</option>
                  <option value="Issued / Filed">Issued / Filed</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="Archived">Archived</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold text-slate-700">Remarks / ICAI Working Paper Note</span>
                <input
                  type="text"
                  value={addDocModal.remarks}
                  onChange={(e) => setAddDocModal({ ...addDocModal, remarks: e.target.value })}
                  className="border border-slate-300 rounded p-2"
                />
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setAddDocModal(null)} className="px-4 py-2 rounded border border-slate-300 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded bg-[#0f2145] text-white font-bold cursor-pointer">
                  Save to Repository
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL INTERACTIVE FILLABLE FORM-WISE ITR STUDIO MODAL (ITR-1..7 & ITR-U) */}
      {activeFormModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Interactive ITR Studio: ${activeFormModal}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveFormModal(null);
          }}
        >
          <div className="bg-white dark:bg-slate-950 rounded-2xl shadow-2xl max-w-7xl w-full max-h-[92vh] overflow-hidden flex flex-col border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-[#0f2145] text-white font-black text-xs">
                  {activeFormModal}
                </span>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  Interactive Fillable ITR Studio · {ITR_FORM_METADATA[activeFormModal]?.officialTitle || activeFormModal}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveFormModal(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close Studio</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <ItrFormWiseHub
                state={state}
                initialForm={activeFormModal as CanonicalItrFormId}
                focusSeq={formModalSeq}
                initialClientCode={formClientCode || defaultClient}
                onMutateState={onMutateState}
                onNotify={notify}
                onOpenMasterWorkbook={(code) => {
                  setActiveFormModal(null);
                  navigateToTracker('workbook', code);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
