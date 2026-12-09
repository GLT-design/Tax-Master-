import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AccountGroup,
  AccountingImportBatch,
  AccountingReconEntry,
  AccountingVoucher,
  AppState,
  AppUser,
  CostCentre,
  FixedAssetItem,
  LedgerAccount,
  TallyDatasetKind,
  VoucherEntryNature,
  VoucherLine,
  VoucherType,
} from '../types';
import { BANK_NAMES, fmtD, money, todayISO, uid } from '../utils/tds';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import {
  buildLedgerStatement,
  buildScheduleIIIPresentation,
  computeFinancialStatements,
  exportVouchersToTallyXml,
  seedDefaultChartOfAccounts,
} from '../utils/accountingEngine';
import {
  ACCOUNTING_ENTITY_FRAMEWORKS,
  EntityAccountingFrameworkId,
  deriveVoucherAccountingTreatment,
  evaluate28StepAccountingPipeline,
} from '../utils/accountingTreatmentEngine';
import {
  exportFinancialStatementsToXml,
} from '../utils/xmlFinancialEngine';
import {
  commitErpPayloadAtomic,
  ErpUploadPreferredKind,
  parseErpFileUnified,
} from '../utils/erpUnifiedUploader';
import { resolveOrAutoCreateClientForUpload } from '../utils/clientAutoProvision';
import { validateDoubleEntryVoucher } from '../utils/validationEngine';
import { useUiFeedback } from './UiFeedback';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { AccountingWorkbenchWorkspace } from './accounting/AccountingWorkbenchWorkspace';
import { UniversalConnectivityDashboard } from './accounting/UniversalConnectivityDashboard';
import { getAuraCardProps } from '../utils/aura3d';
import { SmartSuiteDropzone } from './shared/SmartSuiteDropzone';
import {
  archiveSuiteFileToVault,
  unpackSuiteFiles,
  UploadQueueRow,
} from '../utils/suiteUploadKit';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FolderTree,
  Landmark,
  LayoutDashboard,
  Layers,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { SuiteKpiCard, SuiteSectionCard } from './ExecutiveDashboardKit';

interface AccountingSuiteWorkspaceProps {
  state: AppState;
  activeTab: string;
  currentUser?: AppUser | null;
  onChangeTab: (tab: string) => void;
  onAddEntry: (entry: AccountingReconEntry) => void;
  onUpdateEntry: (entry: AccountingReconEntry) => void;
  onDeleteEntry: (id: string) => void;
  onOpenUpdateCenter?: () => void;
  onOpenBankingSuite?: () => void;
  onOpenUniversalImport?: () => void;
  onMutateAccounting?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

const VOUCHER_TYPES: VoucherType[] = [
  'Sales',
  'Purchase',
  'Receipt',
  'Payment',
  'Journal',
  'Contra',
  'Debit Note',
  'Credit Note',
  'Opening Balance',
  'Bank Charges',
];

const VOUCHER_ENTRY_NATURES: VoucherEntryNature[] = [
  'Standard Transaction',
  'Adjustment Entry',
  'Correction / Rectification',
  'Reversal Entry',
  'Provision / Accrual',
  'Depreciation / Amortisation',
  'Impairment Entry',
  'Inventory Valuation',
  'Closing Entry',
];

const ENTITY_FRAMEWORK_LIST: EntityAccountingFrameworkId[] = [
  'Sole Proprietorship',
  'Partnership Firm',
  'LLP',
  'Private Limited Company',
  'Public Limited Company',
  'Trust / Society',
  'Other Entities',
];

export const AccountingSuiteWorkspace: React.FC<AccountingSuiteWorkspaceProps> = ({
  state,
  activeTab,
  currentUser: currentUserObj,
  onChangeTab,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onOpenUpdateCenter,
  onOpenBankingSuite,
  onOpenUniversalImport,
  onMutateAccounting,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const clients = state.clients || [];
  const deductors = state.deductors || [];
  const msmeEntries = state.msmeEntries || [];
  const acctVersion =
    state.suiteVersions?.['Accounting & Bank Reconciliation Suite'] ||
    state.appVersion ||
    '4.2.0';

  const activeClient = state.ui.client || clients[0]?.code || deductors[0]?.code || '';
  const activeFy = state.ui.fy;
  const currentUser = currentUserObj?.name || state.appUsers?.[0]?.name || 'Principal Partner';

  const groups = useMemo(
    () => (state.accountGroups || []).filter((g) => !activeClient || g.code === activeClient),
    [state.accountGroups, activeClient]
  );
  const ledgers = useMemo(
    () => (state.ledgerAccounts || []).filter((l) => !activeClient || l.code === activeClient),
    [state.ledgerAccounts, activeClient]
  );
  const costCentres = useMemo(
    () => (state.costCentres || []).filter((c) => !activeClient || c.code === activeClient),
    [state.costCentres, activeClient]
  );
  const vouchers = useMemo(
    () =>
      (state.accountingVouchers || []).filter(
        (v) => v.fy === activeFy && (!activeClient || v.code === activeClient)
      ),
    [state.accountingVouchers, activeFy, activeClient]
  );
  const importBatches = useMemo(
    () => (state.accountingImports || []).filter((b) => !activeClient || b.code === activeClient),
    [state.accountingImports, activeClient]
  );
  const legacyEntries = useMemo(
    () =>
      (state.accountingEntries || []).filter(
        (e) => e.fy === activeFy && (!activeClient || e.code === activeClient)
      ),
    [state.accountingEntries, activeFy, activeClient]
  );

  const financials = useMemo(
    () =>
      computeFinancialStatements({
        ledgers: state.ledgerAccounts || [],
        groups: state.accountGroups || [],
        vouchers: state.accountingVouchers || [],
        fy: activeFy,
        clientCode: activeClient || undefined,
      }),
    [state.ledgerAccounts, state.accountGroups, state.accountingVouchers, activeFy, activeClient]
  );

  const scheduleIII = useMemo(() => buildScheduleIIIPresentation(financials), [financials]);
  const activeClientObj = useMemo(
    () => clients.find((c) => c.code === activeClient) || null,
    [clients, activeClient]
  );
  const latestImportBatch = importBatches[0] || null;
  const showCaEmblemBanner = importBatches.length > 0 || ledgers.length > 0;

  const [selectedLedgerId, setSelectedLedgerId] = useState<string>('');
  const [statementView, setStatementView] = useState<'tb' | 'pl' | 'bs' | 'schedules' | 'cf' | 'ageing'>('bs');
  const [focusedNoteNo, setFocusedNoteNo] = useState<number | null>(null);
  const [expandedScheduleNotes, setExpandedScheduleNotes] = useState<Record<number, boolean>>({});
  const [voucherFilterType, setVoucherFilterType] = useState<string>('all');
  const [expandedVoucherDossierId, setExpandedVoucherDossierId] = useState<string | null>(null);
  const [show28StepChecklist, setShow28StepChecklist] = useState<boolean>(false);
  const [modalVoucherOpen, setModalVoucherOpen] = useState(false);
  const [editingVoucherId, setEditingVoucherId] = useState<string | null>(null);
  const [modalLedgerOpen, setModalLedgerOpen] = useState(false);
  const [editingLedgerId, setEditingLedgerId] = useState<string | null>(null);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [modalCostCentreOpen, setModalCostCentreOpen] = useState(false);
  const [legacyModalEntry, setLegacyModalEntry] = useState<AccountingReconEntry | null>(null);
  const [entityFormat, setEntityFormat] = useState<EntityAccountingFrameworkId>('Private Limited Company');
  const [bookRegisterFilter, setBookRegisterFilter] = useState<'All' | 'Cash' | 'Bank' | 'Sales' | 'Purchase' | 'Debit Note' | 'Credit Note'>('All');
  const [disallowance40a, setDisallowance40a] = useState<number>(0);
  const [caLogoError, setCaLogoError] = useState(false);
  const [xmlUploadFeedback, setXmlUploadFeedback] = useState<{
    status: 'PROCESSING' | 'VALIDATED' | 'WARNING' | 'ERROR';
    source: string;
    fileName: string;
    detail: string;
  } | null>(null);

  const entityFrameworkMeta = ACCOUNTING_ENTITY_FRAMEWORKS[entityFormat];

  const assetDepResolution = useMemo(
    () => determineGoverningTaxAct({ fy: activeFy, yearMode: state.ui.yearMode || 'fy', ty: state.ui.ty }),
    [activeFy, state.ui.yearMode, state.ui.ty]
  );

  const fixedAssets = useMemo(
    () => (state.fixedAssets || []).filter((a) => a.fy === activeFy && (!activeClient || a.code === activeClient)),
    [state.fixedAssets, activeFy, activeClient]
  );

  const bankLinesForClient = useMemo(
    () => (state.bankStatementLines || []).filter((b) => (!activeClient || b.code === activeClient) && b.fy === activeFy),
    [state.bankStatementLines, activeClient, activeFy]
  );

  const pipeline28 = useMemo(
    () =>
      evaluate28StepAccountingPipeline({
        ledgers,
        groups,
        vouchers,
        fixedAssets,
        msmeEntries: msmeEntries.filter((m) => !activeClient || m.code === activeClient),
        bankLines: bankLinesForClient,
        legacyRecon: legacyEntries,
        financials,
        importCount: importBatches.length,
      }),
    [ledgers, groups, vouchers, fixedAssets, msmeEntries, activeClient, bankLinesForClient, legacyEntries, financials, importBatches.length]
  );

  const [assetDraft, setAssetDraft] = useState<Partial<FixedAssetItem>>({
    assetName: '',
    blockCategory: 'Plant & Machinery (15%)',
    putToUseDate: todayISO(),
    openingWdvBooks: 500000,
    openingWdvTax: 500000,
    additions180Plus: 0,
    additionsUnder180: 0,
    deletions: 0,
    bookDepRatePct: 18.1,
    taxDepRatePct: 15,
  });

  // Ledger Form State (Create & Edit)
  const [newLedger, setNewLedger] = useState<Partial<LedgerAccount>>({
    name: '',
    groupId: '',
    nature: 'Expense',
    openingBalance: 0,
    openingType: 'Dr',
    gstin: '',
    pan: '',
    isBankLedger: false,
    isMsmeSupplier: false,
    creditLimitDays: 45,
  });

  // New Cost Centre State
  const [newCostCentre, setNewCostCentre] = useState<{ name: string; category: CostCentre['category'] }>({
    name: '',
    category: 'Branch',
  });

  // New Voucher Draft State
  const [voucherDraft, setVoucherDraft] = useState<{
    voucherType: VoucherType;
    voucherNo: string;
    voucherDate: string;
    referenceNo: string;
    narration: string;
    entryNature: VoucherEntryNature;
    supportingDocRef: string;
    applicableStandard: string;
    gstTreatment: string;
    tdsTcsImplication: string;
    taxDeductibility: string;
    financialImpactNote: string;
    treatmentExplanation: string;
    isRecurring: boolean;
    recurringFreq: 'Monthly' | 'Quarterly';
    lines: VoucherLine[];
  }>({
    voucherType: 'Journal',
    voucherNo: `VCH-${String((state.accountingVouchers?.length || 0) + 1).padStart(4, '0')}`,
    voucherDate: todayISO(),
    referenceNo: '',
    narration: '',
    entryNature: 'Standard Transaction',
    supportingDocRef: '',
    applicableStandard: '',
    gstTreatment: '',
    tdsTcsImplication: '',
    taxDeductibility: '',
    financialImpactNote: '',
    treatmentExplanation: '',
    isRecurring: false,
    recurringFreq: 'Monthly',
    lines: [
      { id: 'l1', ledgerId: '', ledgerName: '', drCr: 'Dr', amount: 0 },
      { id: 'l2', ledgerId: '', ledgerName: '', drCr: 'Cr', amount: 0 },
    ],
  });

  const handleSeedCoa = () => {
    if (!onMutateAccounting) return;
    const autoProvision = resolveOrAutoCreateClientForUpload({
      state,
      preferredClientCode: activeClient || undefined,
      companyNameHint: activeClient ? undefined : 'Default Practice Entity',
      suiteKey: 'accounting',
      actor: currentUser,
    });
    const targetCode = autoProvision.resolvedCode;
    const clientLedgers = (state.ledgerAccounts || []).filter((l) => l.code === targetCode);
    if (clientLedgers.length > 0) {
      notify('Chart of Accounts already exists for this client', 'info');
      return;
    }
    const { groups: seededGroups, ledgers: seededLedgers } = seedDefaultChartOfAccounts(targetCode);
    onMutateAccounting(
      (prev) => ({
        ...prev,
        clients: autoProvision.clients,
        deductors: autoProvision.deductors,
        ui: { ...prev.ui, client: targetCode },
        accountGroups: [...(prev.accountGroups || []), ...seededGroups],
        ledgerAccounts: [...(prev.ledgerAccounts || []), ...seededLedgers],
      }),
      `Initialized Schedule III Chart of Accounts (${seededLedgers.length} ledgers) for ${targetCode}`
    );
    notify(
      'Schedule III Chart of Accounts initialized',
      'success',
      `${seededLedgers.length} standard ledgers created for ${autoProvision.client.name} (${targetCode}).`
    );
  };

  const openNewLedgerModal = () => {
    setEditingLedgerId(null);
    setNewLedger({
      name: '',
      groupId: groups[0]?.id || '',
      nature: 'Expense',
      openingBalance: 0,
      openingType: 'Dr',
      gstin: '',
      pan: '',
      isBankLedger: false,
      isMsmeSupplier: false,
      creditLimitDays: 45,
    });
    setModalLedgerOpen(true);
  };

  const openEditLedgerModal = (l: LedgerAccount) => {
    setEditingLedgerId(l.id);
    setNewLedger({
      name: l.name,
      groupId: l.groupId,
      nature: l.nature,
      openingBalance: l.openingBalance,
      openingType: l.openingType,
      gstin: l.gstin || '',
      pan: l.pan || '',
      isBankLedger: Boolean(l.isBankLedger),
      isMsmeSupplier: Boolean(l.isMsmeSupplier),
      creditLimitDays: l.creditLimitDays || 45,
    });
    setModalLedgerOpen(true);
  };

  const handleSaveLedger = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLedger.name?.trim() || !onMutateAccounting) {
      notify('Ledger Name is required', 'error');
      return;
    }
    if (editingLedgerId) {
      const existing = (state.ledgerAccounts || []).find((l) => l.id === editingLedgerId);
      const clientGroups = (state.accountGroups || []).filter((g) => g.code === (existing?.code || activeClient));
      const chosenGroup =
        clientGroups.find((g) => g.id === newLedger.groupId) ||
        clientGroups.find((g) => g.nature === newLedger.nature);
      const updatedName = newLedger.name.trim();
      onMutateAccounting(
        (prev) => ({
          ...prev,
          ledgerAccounts: (prev.ledgerAccounts || []).map((l) =>
            l.id === editingLedgerId
              ? {
                  ...l,
                  name: updatedName,
                  groupId: chosenGroup?.id || l.groupId,
                  nature: newLedger.nature || chosenGroup?.nature || l.nature,
                  openingBalance: Math.abs(Number(newLedger.openingBalance || 0)),
                  openingType: newLedger.openingType || l.openingType,
                  gstin: (newLedger.gstin || '').toUpperCase().trim(),
                  pan: (newLedger.pan || '').toUpperCase().trim(),
                  isBankLedger: Boolean(newLedger.isBankLedger),
                  isMsmeSupplier: Boolean(newLedger.isMsmeSupplier),
                  creditLimitDays: Number(newLedger.creditLimitDays || 45),
                }
              : l
          ),
        }),
        `Updated ledger "${updatedName}" (${newLedger.nature})`
      );
      setModalLedgerOpen(false);
      setEditingLedgerId(null);
      notify('Ledger details updated', 'success', `${updatedName} · Financial Statements recalculated`);
      return;
    }

    const autoProvision = resolveOrAutoCreateClientForUpload({
      state,
      preferredClientCode: activeClient || undefined,
      suiteKey: 'accounting',
      actor: currentUser,
    });
    const targetCode = autoProvision.resolvedCode;
    const chosenGroup =
      groups.find((g) => g.id === newLedger.groupId) || groups.find((g) => g.nature === newLedger.nature);
    const created: LedgerAccount = {
      id: `ldg-${uid()}`,
      code: targetCode,
      name: newLedger.name.trim(),
      groupId: chosenGroup?.id || '',
      nature: newLedger.nature || chosenGroup?.nature || 'Expense',
      openingBalance: Math.abs(Number(newLedger.openingBalance || 0)),
      openingType:
        newLedger.openingType ||
        (newLedger.nature === 'Asset' || newLedger.nature === 'Expense' ? 'Dr' : 'Cr'),
      gstin: (newLedger.gstin || '').toUpperCase().trim(),
      pan: (newLedger.pan || '').toUpperCase().trim(),
      isBankLedger: Boolean(newLedger.isBankLedger),
      isMsmeSupplier: Boolean(newLedger.isMsmeSupplier),
      udyamNo: (newLedger.udyamNo || '').toUpperCase().trim(),
      creditLimitDays: Number(newLedger.creditLimitDays || 45),
      active: true,
    };
    onMutateAccounting(
      (prev) => ({
        ...prev,
        clients: autoProvision.clients,
        deductors: autoProvision.deductors,
        ui: { ...prev.ui, client: targetCode },
        ledgerAccounts: [created, ...(prev.ledgerAccounts || [])],
      }),
      `Created ledger ${created.name} (${created.nature}) for ${targetCode}`
    );
    setModalLedgerOpen(false);
    setNewLedger({
      name: '',
      nature: 'Expense',
      openingBalance: 0,
      openingType: 'Dr',
      gstin: '',
      pan: '',
      isBankLedger: false,
      isMsmeSupplier: false,
      creditLimitDays: 45,
    });
    notify('Ledger account saved', 'success', created.name);
  };

  const handleDeleteLedger = async (l: LedgerAccount) => {
    if (!onMutateAccounting) return;
    const ok = await confirmAction({
      title: `Delete Ledger "${l.name}"?`,
      message: 'This removes the ledger account from Chart of Accounts and recalculates Trial Balance, P&L, and Balance Sheet.',
      confirmLabel: 'Delete Ledger',
      danger: true,
    });
    if (!ok) return;
    onMutateAccounting(
      (prev) => ({
        ...prev,
        ledgerAccounts: (prev.ledgerAccounts || []).filter((x) => x.id !== l.id),
      }),
      `Deleted ledger ${l.name}`
    );
    notify('Ledger removed', 'info', l.name);
  };

  const handleCreateCostCentre = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient || !newCostCentre.name.trim() || !onMutateAccounting) return;
    const item: CostCentre = {
      id: `cc-${uid()}`,
      code: activeClient,
      name: newCostCentre.name.trim(),
      category: newCostCentre.category,
      active: true,
    };
    onMutateAccounting(
      (prev) => ({ ...prev, costCentres: [item, ...(prev.costCentres || [])] }),
      `Added Cost Centre ${item.name}`
    );
    setModalCostCentreOpen(false);
    setNewCostCentre({ name: '', category: 'Branch' });
    notify('Cost centre created', 'success');
  };

  const openNewVoucherModal = () => {
    setEditingVoucherId(null);
    setVoucherDraft({
      voucherType: 'Journal',
      voucherNo: `VCH-${String((state.accountingVouchers?.length || 0) + 1).padStart(4, '0')}`,
      voucherDate: todayISO(),
      referenceNo: '',
      narration: '',
      entryNature: 'Standard Transaction',
      supportingDocRef: '',
      applicableStandard: '',
      gstTreatment: '',
      tdsTcsImplication: '',
      taxDeductibility: '',
      financialImpactNote: '',
      treatmentExplanation: '',
      isRecurring: false,
      recurringFreq: 'Monthly',
      lines: [
        { id: 'l1', ledgerId: '', ledgerName: '', drCr: 'Dr', amount: 0 },
        { id: 'l2', ledgerId: '', ledgerName: '', drCr: 'Cr', amount: 0 },
      ],
    });
    setModalVoucherOpen(true);
  };

  const openEditVoucherModal = (v: AccountingVoucher) => {
    setEditingVoucherId(v.id);
    setVoucherDraft({
      voucherType: v.voucherType,
      voucherNo: v.voucherNo,
      voucherDate: v.voucherDate,
      referenceNo: v.referenceNo || '',
      narration: v.narration,
      entryNature: v.entryNature || 'Standard Transaction',
      supportingDocRef: v.supportingDocRef || '',
      applicableStandard: v.applicableStandard || '',
      gstTreatment: v.gstTreatment || '',
      tdsTcsImplication: v.tdsTcsImplication || '',
      taxDeductibility: v.taxDeductibility || '',
      financialImpactNote: v.financialImpactNote || '',
      treatmentExplanation: v.treatmentExplanation || '',
      isRecurring: Boolean(v.isRecurring),
      recurringFreq: v.recurringFreq || 'Monthly',
      lines: v.lines.map((ln) => ({ ...ln })),
    });
    setModalVoucherOpen(true);
  };

  const handleSaveVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onMutateAccounting) return;
    const targetCode = activeClient || clients[0]?.code || 'C001';
    const cleanLines = voucherDraft.lines.map((ln) => {
      const matched = ledgers.find((l) => l.id === ln.ledgerId || l.name === ln.ledgerName);
      return {
        ...ln,
        ledgerId: matched?.id || ln.ledgerId || ln.ledgerName,
        ledgerName: matched?.name || ln.ledgerName,
        amount: Number(ln.amount || 0),
      };
    });
    const validation = validateDoubleEntryVoucher({
      lines: cleanLines,
      voucherDate: voucherDraft.voucherDate,
      narration: voucherDraft.narration,
    });
    if (!validation.valid) {
      notify('Double-Entry Validation Failed', 'error', validation.message);
      return;
    }
    const totalDebit = cleanLines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
    const totalCredit = cleanLines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);

    const treatmentFields = {
      entryNature: voucherDraft.entryNature,
      supportingDocRef: voucherDraft.supportingDocRef.trim() || undefined,
      applicableStandard: voucherDraft.applicableStandard.trim() || undefined,
      gstTreatment: voucherDraft.gstTreatment.trim() || undefined,
      tdsTcsImplication: voucherDraft.tdsTcsImplication.trim() || undefined,
      taxDeductibility: voucherDraft.taxDeductibility.trim() || undefined,
      financialImpactNote: voucherDraft.financialImpactNote.trim() || undefined,
      treatmentExplanation: voucherDraft.treatmentExplanation.trim() || undefined,
    };

    if (editingVoucherId) {
      onMutateAccounting(
        (prev) => ({
          ...prev,
          accountingVouchers: (prev.accountingVouchers || []).map((v) =>
            v.id === editingVoucherId
              ? {
                  ...v,
                  voucherType: voucherDraft.voucherType,
                  voucherNo: voucherDraft.voucherNo.trim() || v.voucherNo,
                  voucherDate: voucherDraft.voucherDate,
                  referenceNo: voucherDraft.referenceNo.trim(),
                  narration: voucherDraft.narration.trim() || `${voucherDraft.voucherType} entry`,
                  lines: cleanLines,
                  totalDebit,
                  totalCredit,
                  ...treatmentFields,
                  isRecurring: voucherDraft.isRecurring,
                  recurringFreq: voucherDraft.isRecurring ? voucherDraft.recurringFreq : undefined,
                  auditNotes: `Edited by ${currentUser} on ${todayISO()}`,
                }
              : v
          ),
        }),
        `Updated ${voucherDraft.voucherType} voucher ${voucherDraft.voucherNo} (${money(totalDebit)})`
      );
      setModalVoucherOpen(false);
      setEditingVoucherId(null);
      notify('Voucher updated', 'success', `${voucherDraft.voucherNo} · Dr = Cr = ${money(totalDebit)}`);
      return;
    }

    const newVoucher: AccountingVoucher = {
      id: `vch-${uid()}`,
      code: targetCode,
      fy: activeFy,
      voucherNo: voucherDraft.voucherNo.trim() || `VCH-${uid()}`,
      voucherType: voucherDraft.voucherType,
      voucherDate: voucherDraft.voucherDate,
      referenceNo: voucherDraft.referenceNo.trim(),
      narration: voucherDraft.narration.trim() || `${voucherDraft.voucherType} entry`,
      lines: cleanLines,
      totalDebit,
      totalCredit,
      ...treatmentFields,
      status: 'Approved',
      isRecurring: voucherDraft.isRecurring,
      recurringFreq: voucherDraft.isRecurring ? voucherDraft.recurringFreq : undefined,
      createdBy: currentUser,
      createdAt: new Date().toISOString(),
    };

    onMutateAccounting(
      (prev) => ({
        ...prev,
        accountingVouchers: [newVoucher, ...(prev.accountingVouchers || [])],
      }),
      `Posted balanced ${newVoucher.voucherType} voucher ${newVoucher.voucherNo} (${money(totalDebit)})`
    );
    setModalVoucherOpen(false);
    notify('Balanced voucher posted', 'success', `${newVoucher.voucherNo} · Dr = Cr = ${money(totalDebit)}`);
  };

  const handleToggleVoucherStatus = async (v: AccountingVoucher, nextStatus: AccountingVoucher['status']) => {
    if (!onMutateAccounting) return;
    if (nextStatus === 'Cancelled') {
      const ok = await confirmAction({
        title: `Cancel Voucher ${v.voucherNo}?`,
        message: 'Cancelled vouchers remain in the audit trail but are excluded from Trial Balance, P&L, and Balance Sheet.',
        confirmLabel: 'Cancel Voucher',
        danger: true,
      });
      if (!ok) return;
    }
    onMutateAccounting(
      (prev) => ({
        ...prev,
        accountingVouchers: (prev.accountingVouchers || []).map((x) =>
          x.id === v.id
            ? { ...x, status: nextStatus, auditNotes: `Status changed to ${nextStatus} by ${currentUser} on ${todayISO()}` }
            : x
        ),
      }),
      `Voucher ${v.voucherNo} marked ${nextStatus}`
    );
    notify(`Voucher ${v.voucherNo} updated`, 'info', `Status: ${nextStatus}`);
  };

  const handleSmartAccountingFileUpload = async (
    file: File,
    preferredKind?: 'tb' | 'xml' | 'zoho' | 'sap'
  ) => {
    if (!onMutateAccounting) return;
    setXmlUploadFeedback({
      status: 'PROCESSING',
      source: preferredKind ? preferredKind.toUpperCase() : 'ERP Upload',
      fileName: file.name,
      detail: 'Reading file encoding and extracting Tally / Zoho / SAP accounting entries...',
    });
    try {
      const mappedPref: ErpUploadPreferredKind =
        preferredKind === 'sap'
          ? 'sap_b1'
          : preferredKind === 'zoho'
          ? 'zoho'
          : preferredKind === 'xml'
          ? 'xml'
          : preferredKind === 'tb'
          ? 'tb'
          : 'auto';

      const parsed = await parseErpFileUnified({
        file,
        preferredKind: mappedPref,
        clientCodeHint: activeClient || undefined,
        fyHint: activeFy,
      });

      if (
        parsed.ledgers.length === 0 &&
        parsed.vouchers.length === 0 &&
        parsed.fixedAssets.length === 0
      ) {
        const msg = `No recognized ledgers, vouchers, or financial records found in "${file.name}".`;
        setXmlUploadFeedback({ status: 'WARNING', source: parsed.sourceSoftware, fileName: file.name, detail: msg });
        notify('No Accounting Records Found', 'warning', msg);
        return;
      }

      const previewOutcome = commitErpPayloadAtomic(state, {
        parsed,
        preferredClientCode: activeClient || state.ui?.client || undefined,
        actor: currentUser,
      });
      onMutateAccounting((prev) => {
        const committed = commitErpPayloadAtomic(prev, {
          parsed,
          preferredClientCode: activeClient || prev.ui?.client || undefined,
          actor: currentUser,
        });
        return committed.nextState;
      }, `${parsed.sourceSoftware} Import (${file.name})`);

      const okMsg = `${previewOutcome.ledgersAdded} new ledger(s) & ${previewOutcome.vouchersAdded} voucher(s) synced to ${previewOutcome.resolvedCode} (FY ${previewOutcome.resolvedFy}) · Company: ${previewOutcome.clientName}${
        parsed.warnings.length > 0 ? ` · ${parsed.warnings.length} validation note(s)` : ''
      }.`;
      setXmlUploadFeedback({
        status: 'VALIDATED',
        source: parsed.sourceSoftware,
        fileName: file.name,
        detail: okMsg,
      });
      notify(
        `${parsed.sourceSoftware} Imported${previewOutcome.autoCreated ? ` · Client ${previewOutcome.clientName} Auto-Created` : ''}`,
        'success',
        okMsg
      );
      if (activeTab !== 'integrations' && activeTab !== 'statements') {
        setStatementView('bs');
        onChangeTab('statements');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Unable to parse uploaded document';
      setXmlUploadFeedback({ status: 'ERROR', source: 'Upload Error', fileName: file.name, detail: errMsg });
      notify('Document Upload / Parse Error', 'error', errMsg);
    }
  };

  const [acctUploadBusy, setAcctUploadBusy] = useState(false);
  const [acctUploadQueue, setAcctUploadQueue] = useState<UploadQueueRow[]>([]);

  const updateAcctQueueRow = (id: string, patch: Partial<UploadQueueRow>) => {
    setAcctUploadQueue((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleSmartAccountingBatchUpload = async (
    fileList: File[],
    preferredKind?: 'xml' | 'zoho' | 'sap' | 'tb'
  ) => {
    if (!fileList || fileList.length === 0) return;
    setAcctUploadBusy(true);
    try {
      const { items, skipped } = await unpackSuiteFiles(fileList, {
        allowedExtensions: ['xml', 'json', 'csv', 'tsv', 'txt', 'xls', 'xlsx', 'xlsm'],
        unpackZip: true,
      });
      const skipRows: UploadQueueRow[] = skipped.map((s) => ({
        id: `acct-skip-${uid()}`,
        fileName: s.fileName,
        sizeBytes: 0,
        stage: 'error',
        stageLabel: 'Skipped',
        detail: s.reason,
        vaultStatus: 'skipped',
      }));
      for (const s of skipped) notify(`Skipped ${s.fileName}`, 'warning', s.reason);
      if (items.length === 0) {
        if (skipRows.length > 0) setAcctUploadQueue((prev) => [...skipRows, ...prev].slice(0, 40));
        return;
      }
      const rows: UploadQueueRow[] = items.map((it, i) => ({
        id: `acct-q-${Date.now()}-${i}-${uid()}`,
        fileName: it.originalFileName,
        sizeBytes: it.sizeBytes,
        archivedFromZip: it.archivedFromZip,
        stage: 'queued',
        stageLabel: 'Queued',
      }));
      setAcctUploadQueue([...rows, ...skipRows]);

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const rowId = rows[i].id;
        updateAcctQueueRow(rowId, { stage: 'vaulting', stageLabel: 'Archiving to Vault...' });
        const vRes = await archiveSuiteFileToVault({
          item,
          suite: 'Accounting',
          clientCode: activeClient || state.ui?.client || 'GENERAL',
          fy: activeFy,
        });
        updateAcctQueueRow(rowId, {
          stage: 'parsing',
          stageLabel: 'Parsing ERP / TB...',
          vaultFileId: vRes.meta?.fileId,
          vaultStatus: vRes.ok ? 'stored' : 'failed',
        });
        await handleSmartAccountingFileUpload(item.file, preferredKind);
        updateAcctQueueRow(rowId, {
          stage: 'done',
          stageLabel: 'Processed',
          detail: `Synced to ${activeClient || 'Auto-Client'} · FY ${activeFy}`,
          vaultFileId: vRes.meta?.fileId,
          vaultStatus: vRes.ok ? 'stored' : 'failed',
        });
      }
    } finally {
      setAcctUploadBusy(false);
    }
  };

  const handleTallyXmlUpload = async (file: File) => handleSmartAccountingFileUpload(file, 'xml');
  const handleZohoImportUpload = async (file: File) => handleSmartAccountingFileUpload(file, 'zoho');
  const handleSapImportUpload = async (file: File) => handleSmartAccountingFileUpload(file, 'sap');
  const handleTrialBalanceUpload = async (file: File) => handleSmartAccountingFileUpload(file, 'tb');

  const handleExportTallyXml = () => {
    const clientObj = clients.find((c) => c.code === activeClient);
    const xml = exportVouchersToTallyXml({
      companyName: clientObj?.name || activeClient || 'TAXMASTER CLIENT',
      vouchers,
      ledgers,
    });
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TallyPrime_Export_${activeClient || 'All'}_${activeFy}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('TallyPrime XML Exported', 'success', `${vouchers.length} vouchers exported`);
  };

  const handleExportFinancialStatementsXml = () => {
    const clientObj = clients.find((c) => c.code === activeClient);
    const xml = exportFinancialStatementsToXml({
      companyName: clientObj?.name || activeClient || 'TAXMASTER CLIENT',
      clientCode: activeClient || 'ALL',
      fy: activeFy,
      act: assetDepResolution.governingAct,
      ledgers,
      fixedAssets,
      financials,
    });
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Financial_Statements_${activeClient || 'All'}_${activeFy}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('Financial Statements XML Exported', 'success', `FY ${activeFy} TB · P&L · Balance Sheet · Cash Flow exported`);
  };

  const handleExportStatementsExcel = () => {
    const wb = XLSX.utils.book_new();
    const tbRows = [
      ['Ledger Name', 'Group', 'Nature', 'Opening Dr', 'Opening Cr', 'Period Dr', 'Period Cr', 'Closing Dr', 'Closing Cr'],
      ...financials.trialBalance.map((r) => [
        r.ledgerName,
        r.groupName,
        r.nature,
        r.openingDr,
        r.openingCr,
        r.periodDr,
        r.periodCr,
        r.closingDr,
        r.closingCr,
      ]),
      ['TOTAL', '', '', financials.totalOpeningDr, financials.totalOpeningCr, financials.totalPeriodDr, financials.totalPeriodCr, financials.totalClosingDr, financials.totalClosingCr],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tbRows), 'Trial_Balance');

    const plRows = [
      ['Profit & Loss Summary', `FY ${activeFy}`],
      ['Total Revenue / Income', financials.totalIncome],
      ['Total Expenses', financials.totalExpense],
      ['Net Profit / (Loss)', financials.netProfitLoss],
      [],
      ['Balance Sheet Summary', `As at FY ${activeFy} Close`],
      ['Total Assets', financials.totalAssets],
      ['Total Liabilities & Equity (incl. P&L)', financials.totalLiabilitiesAndEquity],
      ['Balanced', financials.balanceSheetBalanced ? 'Yes' : 'Check Variance'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(plRows), 'PL_and_Balance_Sheet');
    XLSX.writeFile(wb, `Financial_Statements_${activeClient || 'All'}_${activeFy}.xlsx`);
    notify('Financial Statements Exported (XLSX)', 'success');
  };

  const activeLedgerObj = useMemo(
    () => ledgers.find((l) => l.id === selectedLedgerId) || ledgers[0] || null,
    [ledgers, selectedLedgerId]
  );

  const ledgerStatement = useMemo(
    () =>
      activeLedgerObj
        ? buildLedgerStatement({ ledger: activeLedgerObj, vouchers: state.accountingVouchers || [], fy: activeFy })
        : [],
    [activeLedgerObj, state.accountingVouchers, activeFy]
  );

  const tabs = [
    { id: 'dashboard', label: 'Accounting Overview', icon: LayoutDashboard },
    { id: 'masters', label: 'Chart of Accounts & Masters', icon: FolderTree },
    { id: 'vouchers', label: `Vouchers (${vouchers.length})`, icon: BookOpen },
    { id: 'ledger', label: 'General Ledger', icon: Layers },
    { id: 'statements', label: 'Financial Statements', icon: Scale },
    { id: 'workbench', label: 'Data Prep Workbench', icon: Layers },
    { id: 'assets_dep', label: `Assets & Tax Dep (${fixedAssets.length})`, icon: FileSpreadsheet },
    { id: 'proforma_books', label: 'Day Books & Entity Formats', icon: Landmark },
    { id: 'integrations', label: 'TallyPrime / Zoho / SAP Sync', icon: RefreshCw },
    { id: 'legacy', label: `Legacy Recon (${legacyEntries.length})`, icon: Landmark },
  ];

  const draftDr = voucherDraft.lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + Number(l.amount || 0), 0);
  const draftCr = voucherDraft.lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + Number(l.amount || 0), 0);

  return (
    <div className="aura-stage space-y-5">
      {/* Header Banner */}
      <div
        {...getAuraCardProps(2, -1)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
      >
        <div className="aura-card-content">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold text-amber-700 dark:text-amber-400">SUITE 4 · ACCOUNTING & FINANCIALS</span>
            <span>·</span>
            <span>v{acctVersion}</span>
            <span>·</span>
            <span>Client: <strong className="text-slate-800 dark:text-slate-100">{activeClient || 'All'}</strong></span>
            <span>·</span>
            <span>FY {activeFy}</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
            Double-Entry Books, Schedule III Financial Statements & Tally/Zoho Bridge
          </h2>
        </div>

        <div className="aura-card-content flex flex-wrap items-center gap-2">
          {onOpenBankingSuite && (
            <button
              type="button"
              onClick={onOpenBankingSuite}
              className="px-3 py-1.5 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 text-cyan-800 dark:text-cyan-200 text-xs font-semibold hover:bg-cyan-100 dark:hover:bg-cyan-900 flex items-center gap-1.5 cursor-pointer"
            >
              <Landmark className="w-3.5 h-3.5" /> Open Suite 5: Banking & BRS
            </button>
          )}
          {onOpenUpdateCenter && (
            <button
              type="button"
              onClick={onOpenUpdateCenter}
              className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-xs font-semibold hover:bg-indigo-100 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5" /> ICAI Updates
            </button>
          )}
          <button
            type="button"
            onClick={openNewVoucherModal}
            className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" /> New Voucher
          </button>
        </div>
      </div>

      {/* CA Emblem & Statutory Financial Report Header (Displayed when Tally XML / Zoho / TB / Ledgers exist) */}
      {showCaEmblemBanner && (
        <div className="bg-[#090d16] text-white rounded-xl border border-[#d4af37]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3.5 min-w-0">
            {!caLogoError ? (
              <img
                src="/assets/aistudio/image_2_cbf667d6.jpg"
                alt="Chartered Accountants Practice Emblem"
                referrerPolicy="no-referrer"
                onError={() => setCaLogoError(true)}
                className="w-16 h-14 rounded-lg object-cover border border-[#d4af37]/60 shrink-0 bg-[#05080f]"
              />
            ) : (
              <div className="w-16 h-14 rounded-lg border border-[#d4af37]/70 bg-[#111827] flex items-center justify-center font-serif font-black text-xl text-[#d4af37] shrink-0">
                CA
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#f5d061]">
                <span>Chartered Accountants · Financial Statements Report</span>
                {latestImportBatch && (
                  <span className="text-emerald-300 font-mono">
                    · Source: {latestImportBatch.sourceSoftware}
                  </span>
                )}
              </div>
              <div className="text-base font-bold text-white truncate mt-0.5">
                {activeClientObj?.name || activeClient || 'Practice Entity'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-300 font-mono tabular-nums mt-0.5">
                <span>Code: {activeClient || 'AUTO'}</span>
                {activeClientObj?.pan && <span>PAN: {activeClientObj.pan}</span>}
                {activeClientObj?.gstin && <span>GSTIN: {activeClientObj.gstin}</span>}
                <span>FY {activeFy}</span>
                <span>Framework: {entityFrameworkMeta.shortLabel}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <label className="px-3 py-1.5 rounded-lg bg-[#d4af37] text-[#090d16] text-xs font-extrabold hover:bg-[#f5d061] cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Trial Balance (CSV/XLS/ZIP)
              <input
                type="file"
                multiple
                accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,.xml,.json,.zip"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length > 0) void handleSmartAccountingBatchUpload(files, 'tb');
                }}
              />
            </label>
            <label className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white/15 cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-[#f5d061]" /> Tally / Fin XML
              <input
                type="file"
                multiple
                accept=".xml,.XML,.xls,.xlsx,.csv,.json,.zip,text/xml,application/xml"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length > 0) void handleSmartAccountingBatchUpload(files, 'xml');
                }}
              />
            </label>
            <label className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white/15 cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-sky-300" /> Zoho / SAP Upload
              <input
                type="file"
                multiple
                accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,.zip,text/xml,application/xml,application/json,text/csv"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length > 0) void handleSmartAccountingBatchUpload(files);
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* Live Inline ERP / XML Upload Status Banner (TDS-Suite Pattern) */}
      {xmlUploadFeedback && (
        <div
          className={`rounded-xl border p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs ${
            xmlUploadFeedback.status === 'VALIDATED'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
              : xmlUploadFeedback.status === 'ERROR'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
              : xmlUploadFeedback.status === 'WARNING'
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100'
              : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-100'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`px-2.5 py-1 rounded font-bold shrink-0 ${
                xmlUploadFeedback.status === 'VALIDATED'
                  ? 'bg-emerald-700 text-white'
                  : xmlUploadFeedback.status === 'ERROR'
                  ? 'bg-rose-700 text-white'
                  : xmlUploadFeedback.status === 'WARNING'
                  ? 'bg-amber-600 text-white'
                  : 'bg-[#0f2145] text-white'
              }`}
            >
              {xmlUploadFeedback.status}
            </span>
            <div className="min-w-0">
              <div className="font-mono font-bold truncate">
                {xmlUploadFeedback.fileName} · {xmlUploadFeedback.source}
              </div>
              <div className="text-[11px] opacity-90">{xmlUploadFeedback.detail}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {xmlUploadFeedback.status === 'VALIDATED' && activeTab !== 'statements' && (
              <button
                type="button"
                onClick={() => {
                  setStatementView('bs');
                  onChangeTab('statements');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <span>Open Schedule III Statements</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setXmlUploadFeedback(null)}
              className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss upload banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <SuiteSubTabStrip
        ariaLabel="Accounting Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={tabs.map((t) => {
          const Icon = t.icon;
          return {
            id: t.id,
            label: t.label,
            icon: <Icon className="w-3.5 h-3.5" />,
          };
        })}
      />

      {/* TAB 1: DASHBOARD — Rich Forest Emerald (#16835B) & Soft Sage Green (#83C9A6) */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <SuiteKpiCard
              label="Total Ledgers & Trial Balance"
              value={ledgers.length}
              sublabel={`${groups.length} Schedule III Groups`}
              accentColor="#16835B"
              icon={<FolderTree className="w-4 h-4" />}
              onClick={() => onChangeTab('masters')}
            />
            <SuiteKpiCard
              label="Revenue & Financial Statements"
              value={money(financials.totalIncome)}
              sublabel={`Expense: ${money(financials.totalExpense)}`}
              accentColor="#83C9A6"
              icon={<ArrowUpRight className="w-4 h-4" />}
              onClick={() => onChangeTab('statements')}
            />
            <SuiteKpiCard
              label="Net Profit / (Loss)"
              value={money(financials.netProfitLoss)}
              sublabel={`${vouchers.filter((v) => v.status !== 'Cancelled').length} active vouchers`}
              accentColor={financials.netProfitLoss >= 0 ? '#16835B' : '#963D59'}
              icon={<Scale className="w-4 h-4" />}
              onClick={() => onChangeTab('statements')}
            />
            <SuiteKpiCard
              label="Trial Balance & GL Health"
              value={financials.trialBalanced ? 'Balanced' : 'Mismatch'}
              sublabel={`Closing Dr: ${money(financials.totalClosingDr)}`}
              accentColor={financials.trialBalanced ? '#16835B' : '#963D59'}
              icon={financials.trialBalanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            />
            <SuiteKpiCard
              label="MSME 43B(h) & Dep Watch"
              value={msmeEntries.filter((m) => !activeClient || m.code === activeClient).length}
              sublabel="15/45-day ageing & ERP bridge"
              accentColor="#B17A27"
              icon={<BookOpen className="w-4 h-4" />}
            />
          </div>

          {/* ERP Bridge, Financial Statements & Audit Trail Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#16835B] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#16835B]">Tally / Zoho / SAP Bridge</div>
                <div className="font-semibold text-[#18243A] mt-0.5">
                  {(state.importHistory || []).filter((i) => i.suite === 'Accounting' || i.format === 'XML').length} ERP import batch(es)
                </div>
              </div>
              <button type="button" onClick={() => onChangeTab('cloud_sync')} className="px-2.5 py-1 rounded-lg bg-[#EEF9F4] text-[#16835B] font-bold cursor-pointer">
                Bridge →
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#16835B] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#16835B]">Financial Statements &amp; Dep.</div>
                <div className="font-semibold text-[#18243A] mt-0.5">
                  Schedule III P&amp;L, BS &amp; Fixed Asset Sch.
                </div>
              </div>
              <button type="button" onClick={() => onChangeTab('statements')} className="px-2.5 py-1 rounded-lg bg-[#EEF9F4] text-[#16835B] font-bold cursor-pointer">
                Statements →
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#16835B] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#16835B]">Audit Trail &amp; Cash/Bank</div>
                <div className="font-semibold text-[#18243A] mt-0.5">
                  {vouchers.filter((v) => v.status !== 'Cancelled').length} posted voucher(s) · Edit Log Active
                </div>
              </div>
              <button type="button" onClick={() => onChangeTab('audit_trail')} className="px-2.5 py-1 rounded-lg bg-[#EEF9F4] text-[#16835B] font-bold cursor-pointer">
                Audit Trail →
              </button>
            </div>
          </div>

          {/* Interactive 28-Step Financial Preparation Sequence */}
          <div
            {...getAuraCardProps(1.8, -2, 1.002)}
            className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-[#DCE3EC] dark:border-slate-800 p-4 space-y-3 shadow-xs"
          >
            <div className="aura-card-content flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#16835B] dark:text-[#83C9A6]">
                  28-Step Statutory Books Closure &amp; Final Accounts Pipeline
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {pipeline28.completedCount} of {pipeline28.totalSteps} mandatory steps completed ({pipeline28.completionPct}%) · Framework: {entityFrameworkMeta.governingStatute}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShow28StepChecklist((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {show28StepChecklist ? 'Hide 28-Step Matrix' : 'Inspect All 28 Steps'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('statements')}
                  className="px-3 py-1.5 rounded-lg bg-[#16835B] text-white text-xs font-bold hover:bg-[#116848] cursor-pointer"
                >
                  Open Final Statements →
                </button>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#16835B] dark:bg-[#83C9A6] transition-all"
                style={{ width: `${pipeline28.completionPct}%` }}
              />
            </div>

            {show28StepChecklist && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2 pt-2">
                {pipeline28.steps.map((step) => (
                  <button
                    key={step.stepNo}
                    type="button"
                    onClick={() => onChangeTab(step.targetTab)}
                    className="text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-[#16835B] dark:hover:border-[#83C9A6] bg-slate-50/60 dark:bg-slate-950/40 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums">
                      <span className="font-bold text-[#16835B] dark:text-[#83C9A6]">
                        Step {String(step.stepNo).padStart(2, '0')}
                      </span>
                      <span
                        className={`font-semibold ${
                          step.status === 'Complete'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : step.status === 'In Progress'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {step.status}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
                      {step.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">{step.liveMetric}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <SuiteSectionCard
            title={`Schedule III Financial Snapshot — FY ${activeFy}`}
            subtitle={`Double-entry ledger totals for ${activeClient || 'All Clients'} · Revenue vs Expense vs Assets vs Liabilities`}
            accentColor="#16835B"
          >
            {ledgers.length === 0 ? (
              <div className="h-44 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-center text-xs text-slate-500">
                Initialize Chart of Accounts or post vouchers to visualize Revenue, Expenses &amp; Balance Sheet totals.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Revenue', amount: Math.round(financials.totalIncome || 0), fill: '#16835B' },
                      { name: 'Expenses', amount: Math.round(financials.totalExpense || 0), fill: '#B17A27' },
                      {
                        name: 'Net Surplus',
                        amount: Math.round(financials.netProfitLoss || 0),
                        fill: financials.netProfitLoss >= 0 ? '#102B60' : '#963D59',
                      },
                      { name: 'Total Assets', amount: Math.round(financials.totalAssets || 0), fill: '#83C9A6' },
                      { name: 'Total Liabilities', amount: Math.round(financials.totalLiabilitiesAndEquity || 0), fill: '#426A91' },
                    ]}
                    margin={{ top: 8, right: 16, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fontWeight: 600 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: any) => [money(Number(v) || 0), 'Amount (₹)']} />
                    <Bar dataKey="amount" radius={[4, 4, 0, 0]} barSize={36}>
                      {[
                        '#16835B',
                        '#B17A27',
                        financials.netProfitLoss >= 0 ? '#102B60' : '#963D59',
                        '#83C9A6',
                        '#426A91',
                      ].map((color, idx) => (
                        <Cell key={idx} fill={color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </SuiteSectionCard>

          {ledgers.length === 0 && (
            <div
              {...getAuraCardProps(1.8, -2, 1.003)}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const f = e.dataTransfer?.files?.[0];
                if (f) void handleSmartAccountingFileUpload(f);
              }}
              className="aura-suite-card backdrop-blur-md bg-amber-50/95 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
            >
              <div className="aura-card-content">
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                  Start Books: Drop or Upload Any Tally, Zoho, SAP XML or Trial Balance
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                  Drag &amp; drop or browse any Trial Balance (CSV/XLS/XLSX), TallyPrime XML (UTF-8/UTF-16/Display Reports), Zoho Books (XML/JSON/CSV/XLSX), or SAP Business One / S/4HANA (XML/OData JSON/CSV) — the client &amp; deductor master is auto-created seamlessly.
                </p>
              </div>
              <div className="aura-card-content flex flex-wrap items-center gap-2 shrink-0">
                <label className="px-3.5 py-2 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#f5d061]" /> Upload Trial Balance
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,.xml,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleTrialBalanceUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <label className="px-3.5 py-2 rounded-lg bg-[#1d4ed8] text-white text-xs font-bold hover:bg-[#1e40af] cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Upload Tally XML
                  <input
                    type="file"
                    accept=".xml,.XML,.xls,.xlsx,.csv,.json,text/xml,application/xml"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleTallyXmlUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <label className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Zoho XML / JSON / CSV
                  <input
                    type="file"
                    accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,text/xml,application/xml,application/json,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleZohoImportUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <label className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> SAP XML / JSON
                  <input
                    type="file"
                    accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,text/xml,application/xml,application/json,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleSapImportUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSeedCoa}
                  className="px-3.5 py-2 rounded-lg bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 cursor-pointer"
                >
                  Seed Standard COA
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              Recent Approved Accounting Vouchers
            </h3>
            {vouchers.length === 0 ? (
              <p className="text-xs text-slate-500">No vouchers posted yet for {activeClient || 'this selection'} in FY {activeFy}.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Voucher No</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Narration</th>
                      <th className="py-2 pr-3 text-right">Amount (Dr = Cr)</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vouchers.slice(0, 8).map((v) => (
                      <tr key={v.id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 pr-3 font-mono tabular-nums">{fmtD(v.voucherDate)}</td>
                        <td className="py-2 pr-3 font-semibold">{v.voucherNo}</td>
                        <td className="py-2 pr-3">{v.voucherType}</td>
                        <td className="py-2 pr-3 max-w-xs truncate">{v.narration}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums font-semibold">{money(v.totalDebit)}</td>
                        <td className="py-2">
                          <span className={`text-[11px] font-semibold ${v.status === 'Cancelled' ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                            {v.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MASTERS (CHART OF ACCOUNTS & COST CENTRES) */}
      {activeTab === 'masters' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Chart of Accounts & Cost Centres ({activeClient || 'All Clients'})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Double-entry ledgers mapped to ICAI Schedule III groups with GSTIN, PAN, and MSME 43B(h) supplier flags.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {ledgers.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedCoa}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                >
                  Seed Standard COA
                </button>
              )}
              <button
                type="button"
                onClick={() => setModalCostCentreOpen(true)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                + Cost Centre ({costCentres.length})
              </button>
              <button
                type="button"
                onClick={openNewLedgerModal}
                className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] cursor-pointer"
              >
                + New Ledger
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400">
                  <th className="p-3">Ledger Name</th>
                  <th className="p-3">Nature</th>
                  <th className="p-3">Schedule III Group</th>
                  <th className="p-3">Tags (Bank / MSME / Tax ID)</th>
                  <th className="p-3 text-right">Opening Balance</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {ledgers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-500">
                      No ledgers created yet. Click &ldquo;Seed Standard COA&rdquo;, &ldquo;+ New Ledger&rdquo;, or upload Trial Balance / XML.
                    </td>
                  </tr>
                ) : (
                  ledgers.map((l) => {
                    const grp = groups.find((g) => g.id === l.groupId);
                    return (
                      <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">{l.name}</td>
                        <td className="p-3">{l.nature}</td>
                        <td className="p-3 text-slate-600 dark:text-slate-400">{grp?.name || l.nature}</td>
                        <td className="p-3 text-[11px] text-slate-600 dark:text-slate-400">
                          {[
                            l.isBankLedger ? 'Bank Ledger' : '',
                            l.isMsmeSupplier ? `MSME (${l.creditLimitDays || 45}d)` : '',
                            l.gstin ? `GSTIN ${l.gstin}` : '',
                            l.pan ? `PAN ${l.pan}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Standard'}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums">
                          {money(l.openingBalance)} {l.openingType}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditLedgerModal(l)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold mr-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteLedger(l)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: VOUCHERS */}
      {activeTab === 'vouchers' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={voucherFilterType}
                onChange={(e) => setVoucherFilterType(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="all">All Voucher Types</option>
                {VOUCHER_TYPES.map((vt) => (
                  <option key={vt} value={vt}>{vt}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={openNewVoucherModal}
              className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Record Voucher
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400">
                  <th className="p-3">Date</th>
                  <th className="p-3">Voucher No</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Debit / Credit Breakdown</th>
                  <th className="p-3 text-right">Debit</th>
                  <th className="p-3 text-right">Credit</th>
                  <th className="p-3">Status & Audit</th>
                </tr>
              </thead>
              <tbody>
                {vouchers
                  .filter((v) => voucherFilterType === 'all' || v.voucherType === voucherFilterType)
                  .map((v) => {
                    const isExpanded = expandedVoucherDossierId === v.id;
                    const dossier = deriveVoucherAccountingTreatment({
                      voucher: v,
                      ledgers,
                      groups,
                      entityFramework: entityFormat,
                    });
                    return (
                      <React.Fragment key={v.id}>
                        <tr className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="p-3 font-mono tabular-nums whitespace-nowrap">{fmtD(v.voucherDate)}</td>
                          <td className="p-3 font-semibold whitespace-nowrap">
                            <div>{v.voucherNo}</div>
                            <div className="text-[10.5px] font-normal text-slate-500">{dossier.entryNature}</div>
                          </td>
                          <td className="p-3 whitespace-nowrap">{v.voucherType}</td>
                          <td className="p-3">
                            <div className="font-medium text-slate-800 dark:text-slate-200">{v.narration}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {v.lines.map((l) => `${l.drCr}: ${l.ledgerName} (${money(l.amount)})`).join(' | ')}
                            </div>
                            {dossier.cashThreshold40A3Alert && (
                              <div className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-400 mt-0.5">
                                Sec 40A(3) Cash &gt; ₹10,000 Disallowance Alert
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums font-semibold">{money(v.totalDebit)}</td>
                          <td className="p-3 text-right font-mono tabular-nums font-semibold">{money(v.totalCredit)}</td>
                          <td className="p-3">
                            <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
                              <span className={`font-semibold ${v.status === 'Cancelled' ? 'text-rose-600' : v.status === 'Draft' ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                                {v.status}
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedVoucherDossierId(isExpanded ? null : v.id)}
                                className="text-[11px] px-2 py-0.5 rounded border border-[#0f2145]/30 text-[#0f2145] dark:text-[#f5d061] hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                              >
                                {isExpanded ? 'Hide Treatment' : 'Accounting Treatment'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditVoucherModal(v)}
                                className="text-[11px] text-[#0f2145] dark:text-[#f5d061] hover:underline font-semibold cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <Pencil className="w-3 h-3" /> Edit
                              </button>
                              {v.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleVoucherStatus(v, 'Cancelled')}
                                  className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                              {v.status === 'Draft' && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleVoucherStatus(v, 'Approved')}
                                  className="text-[11px] text-emerald-700 hover:underline cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
                            <td colSpan={7} className="p-4">
                              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                                <div className="lg:col-span-5 space-y-2">
                                  <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wide text-[11px]">
                                    Formal Double-Entry Journal Presentation
                                  </div>
                                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11.5px] space-y-1">
                                    {dossier.journalFormattedLines.map((jl, idx) => (
                                      <div key={idx} className={jl.startsWith('    To') ? 'pl-4 text-slate-700 dark:text-slate-300' : 'font-semibold text-slate-900 dark:text-white'}>
                                        {jl}
                                      </div>
                                    ))}
                                    <div className="pt-1.5 mt-1.5 border-t border-slate-200 dark:border-slate-800 text-[11px] font-sans text-slate-500">
                                      (Being {dossier.description} · Ref: {dossier.supportingDocRef})
                                    </div>
                                  </div>
                                  <div className="text-[11px] text-slate-700 dark:text-slate-300">
                                    <strong>Accounting Treatment Note:</strong> {dossier.treatmentExplanation}
                                  </div>
                                </div>
                                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11.5px]">
                                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                    <div className="text-[10px] uppercase font-bold text-slate-500">Classification &amp; Group</div>
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{dossier.ledgerClassifications.join(' · ')}</div>
                                    <div className="text-slate-500 mt-0.5">Groups: {dossier.accountingGroups.join(', ')}</div>
                                  </div>
                                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                    <div className="text-[10px] uppercase font-bold text-slate-500">Applicable Standard</div>
                                    <div className="font-semibold text-[#0f2145] dark:text-[#f5d061] mt-0.5">{dossier.applicableStandard}</div>
                                    <div className="text-slate-500 mt-0.5">FS Impact: {dossier.financialStatementImpact}</div>
                                  </div>
                                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                    <div className="text-[10px] uppercase font-bold text-slate-500">GST &amp; Input Credit Impact</div>
                                    <div className="text-slate-800 dark:text-slate-200 mt-0.5">{dossier.gstTreatment}</div>
                                  </div>
                                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                    <div className="text-[10px] uppercase font-bold text-slate-500">TDS / TCS &amp; Income-tax Deductibility</div>
                                    <div className="text-slate-800 dark:text-slate-200 mt-0.5">{dossier.tdsTcsImplication}</div>
                                    <div className={`mt-1 font-semibold ${dossier.cashThreshold40A3Alert ? 'text-rose-700 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}>
                                      {dossier.taxDeductibility}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                {vouchers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      No vouchers recorded for FY {activeFy}. Click &ldquo;+ Record Voucher&rdquo; or import from TallyPrime / Zoho / Bank Statement.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: GENERAL LEDGER */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Select Ledger:</label>
              <select
                value={activeLedgerObj?.id || ''}
                onChange={(e) => setSelectedLedgerId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold min-w-[240px]"
              >
                {ledgers.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({l.nature})</option>
                ))}
              </select>
            </div>
            {activeLedgerObj && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>
                  Opening Balance: <strong>{money(activeLedgerObj.openingBalance)} {activeLedgerObj.openingType}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => openEditLedgerModal(activeLedgerObj)}
                  className="font-sans px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" /> Edit Ledger Master
                </button>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400">
                  <th className="p-3">Date</th>
                  <th className="p-3">Voucher No</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Narration</th>
                  <th className="p-3 text-right">Debit (₹)</th>
                  <th className="p-3 text-right">Credit (₹)</th>
                  <th className="p-3 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledgerStatement.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      No movements recorded for this ledger in FY {activeFy}.
                    </td>
                  </tr>
                ) : (
                  ledgerStatement.map((row, idx) => (
                    <tr key={`${row.voucherId}-${idx}`} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="p-3 font-mono tabular-nums">{fmtD(row.date)}</td>
                      <td className="p-3 font-semibold">{row.voucherNo}</td>
                      <td className="p-3">{row.voucherType}</td>
                      <td className="p-3">{row.narration}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{row.dr > 0 ? money(row.dr) : '—'}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{row.cr > 0 ? money(row.cr) : '—'}</td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold">
                        {money(row.runningBalance)} {row.balanceType}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: FINANCIAL STATEMENTS (MAIN SHEET + PARTICULAR SCHEDULE LIST + INLINE UPDATION) */}
      {activeTab === 'statements' && (() => {
        const jumpToScheduleNote = (noteNo: number) => {
          setFocusedNoteNo(noteNo);
          const el = document.getElementById(`schedule-note-${noteNo}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        };

        const renderParticularSchedules = (notes: typeof scheduleIII.allSchedules, heading: string) => (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{heading}</h4>
                <p className="text-[11px] text-slate-500">
                  Detailed ledger-level schedules linked to each Note on the Main Sheet. Click Edit to modify any head or opening balance live.
                </p>
              </div>
              {focusedNoteNo !== null && (
                <button
                  type="button"
                  onClick={() => setFocusedNoteNo(null)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Clear Note Highlight
                </button>
              )}
            </div>

            {notes.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No detailed ledger balances found for these schedules yet. Upload a Trial Balance / XML / Zoho file or seed ledgers.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {notes.map((note) => {
                  const isHighlighted = focusedNoteNo === note.noteNo;
                  return (
                    <div
                      key={note.noteNo}
                      id={`schedule-note-${note.noteNo}`}
                      className={`rounded-xl border p-3.5 transition ${
                        isHighlighted
                          ? 'border-[#d4af37] bg-amber-50/40 dark:bg-amber-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wide text-[#881337] dark:text-[#f5d061]">
                            Note {note.noteNo} · {note.subCategory}
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{note.title}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] uppercase text-slate-500">Schedule Total</div>
                          <div className="font-mono tabular-nums font-bold text-xs text-slate-900 dark:text-white">
                            {money(note.totalAmount)}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        {note.items.map((item) => {
                          const linkedLedger = ledgers.find((l) => l.id === item.ledgerId);
                          return (
                            <div
                              key={`${note.noteNo}-${item.ledgerId}`}
                              className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800/60 last:border-b-0"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{item.ledgerName}</div>
                                <div className="text-[10.5px] text-slate-500 truncate">{item.groupName}</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {Math.max(item.openingDr, item.openingCr) > 0 && (
                                  <span className="font-mono tabular-nums text-[10.5px] text-slate-500">
                                    Op: {money(Math.max(item.openingDr, item.openingCr))} {item.openingDr >= item.openingCr ? 'Dr' : 'Cr'}
                                  </span>
                                )}
                                <span className="font-mono tabular-nums font-semibold">
                                  {money(item.amount)}
                                </span>
                                {linkedLedger && (
                                  <button
                                    type="button"
                                    onClick={() => openEditLedgerModal(linkedLedger)}
                                    title="Edit Ledger Details"
                                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10.5px] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );

        const renderScheduleMainNoteRow = (note: (typeof scheduleIII.allSchedules)[number]) => {
          const isExpanded = Boolean(expandedScheduleNotes[note.noteNo]);
          const visibleItems = isExpanded ? note.items : note.items.slice(0, 6);
          const remainingCount = note.items.length - visibleItems.length;
          const totalOpening = note.items.reduce(
            (s, it) => s + Math.max(it.openingDr || 0, it.openingCr || 0),
            0
          );

          return (
            <div key={note.noteNo} className="py-2 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {note.title}
                    <span className="ml-1.5 text-[11px] font-mono text-slate-500">(Note {note.noteNo})</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-mono tabular-nums font-bold">{money(note.totalAmount)}</span>
                  {totalOpening > 0 && (
                    <div className="text-[10px] font-mono tabular-nums text-slate-500">
                      Op: {money(totalOpening)}
                    </div>
                  )}
                </div>
              </div>

              {visibleItems.length > 0 && (
                <div className="pl-2.5 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
                  {visibleItems.map((it) => {
                    const opAmt = Math.max(it.openingDr || 0, it.openingCr || 0);
                    return (
                      <div
                        key={`${note.noteNo}-inline-${it.ledgerId}`}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        <span className="truncate font-medium">{it.ledgerName}</span>
                        <span className="font-mono tabular-nums shrink-0 text-slate-700 dark:text-slate-200">
                          {opAmt > 0 && (
                            <span className="text-[10px] text-slate-400 mr-1.5">
                              (Op {money(opAmt)})
                            </span>
                          )}
                          {money(it.amount)}
                        </span>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    {(remainingCount > 0 || isExpanded) && note.items.length > 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedScheduleNotes((prev) => ({
                            ...prev,
                            [note.noteNo]: !isExpanded,
                          }))
                        }
                        className="text-[10.5px] font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
                      >
                        {isExpanded ? 'Show fewer ledgers' : `Show all ${note.items.length} ledgers (+${remainingCount})`}
                      </button>
                    )}
                    {note.hasMultipleDetails && (
                      <button
                        type="button"
                        onClick={() => jumpToScheduleNote(note.noteNo)}
                        className="text-[10.5px] text-[#1d4ed8] dark:text-[#f5d061] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        Note {note.noteNo} Schedule List ({note.items.length}) <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        };

        const suspenseCount = financials.suspenseLedgersCount || 0;
        const unmappedCount = financials.unmappedVoucherLines?.length || 0;
        const bsVariance = Math.abs(financials.totalAssets - financials.totalLiabilitiesAndEquity);
        const tbVariance = Math.abs(financials.totalClosingDr - financials.totalClosingCr);
        const showValidationAlert =
          suspenseCount > 0 || unmappedCount > 0 || !financials.trialBalanced || !financials.balanceSheetBalanced;

        return (
          <div className="space-y-4">
            {showValidationAlert && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 p-3.5 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3 no-print">
                <div className="space-y-0.5">
                  <div className="font-bold flex items-center gap-1.5 text-amber-900 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Schedule III / Suspense &amp; Mapping Validation Notice</span>
                  </div>
                  <div className="text-[11px] text-amber-800 dark:text-amber-200 space-x-2">
                    {suspenseCount > 0 && <span>{suspenseCount} active Suspense / ungrouped ledger(s) require classification.</span>}
                    {unmappedCount > 0 && (
                      <span>
                        {unmappedCount} voucher line(s) could not match Chart of Accounts ({financials.unmappedVoucherLines?.slice(0, 3).map((u) => u.ledgerName).join(', ')}).
                      </span>
                    )}
                    {!financials.trialBalanced && <span>Trial Balance out of balance by {money(tbVariance)}.</span>}
                    {!financials.balanceSheetBalanced && <span>Balance Sheet variance: {money(bsVariance)}.</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatementView('tb')}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-[11px] cursor-pointer shrink-0"
                >
                  Review Trial Balance &amp; Ledgers
                </button>
              </div>
            )}
            {/* Entity Accounting Framework & Statement Toolbar */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">Entity Framework:</span>
                  <select
                    aria-label="Entity Accounting Framework"
                    value={entityFormat}
                    onChange={(e) => setEntityFormat(e.target.value as EntityAccountingFrameworkId)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                  >
                    {ENTITY_FRAMEWORK_LIST.map((ef) => (
                      <option key={ef} value={ef}>{ef}</option>
                    ))}
                  </select>
                  <span className="text-[11px] text-slate-500">
                    {entityFrameworkMeta.governingStatute} · 28-Step Closure: {pipeline28.completedCount}/{pipeline28.totalSteps}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShow28StepChecklist((s) => !s)}
                  className="text-[11px] font-bold text-[#0f2145] dark:text-[#f5d061] hover:underline cursor-pointer"
                >
                  {show28StepChecklist ? 'Hide 28-Step Sequence' : 'Show 28-Step Preparation Sequence'}
                </button>
              </div>

              {show28StepChecklist && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 pt-1">
                  {pipeline28.steps.map((st) => (
                    <button
                      key={st.stepNo}
                      type="button"
                      onClick={() => onChangeTab(st.targetTab)}
                      title={`${st.requirement} (${st.liveMetric})`}
                      className="text-left p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-[#0f2145] cursor-pointer text-[10.5px]"
                    >
                      <div className="flex justify-between font-mono font-bold">
                        <span>#{st.stepNo}</span>
                        <span className={st.status === 'Complete' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                          {st.status === 'Complete' ? 'OK' : 'WIP'}
                        </span>
                      </div>
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate mt-0.5">{st.title}</div>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'bs', label: 'Balance Sheet (Main + Notes)' },
                    { id: 'pl', label: 'Trading & Profit & Loss A/c' },
                    { id: 'schedules', label: `Notes, Policies & Schedules (${scheduleIII.allSchedules.length})` },
                    { id: 'tb', label: 'Trial Balance (Editable)' },
                    { id: 'cf', label: 'Cash Flow Statement (AS-3 Indirect)' },
                    { id: 'ageing', label: 'Ageing & MSME 43B(h)' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStatementView(st.id as any)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        statementView === st.id
                          ? 'bg-[#0f2145] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={openNewLedgerModal}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Ledger Head
                  </button>
                  <button
                    type="button"
                    onClick={openNewVoucherModal}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Pass Adjustment J.V.
                  </button>
                  <button
                    type="button"
                    onClick={handleExportStatementsExcel}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFinancialStatementsXml}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#881337]" /> Financial XML
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#091326] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / PDF
                  </button>
                </div>
              </div>
            </div>

            {statementView === 'tb' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400">
                      <th className="p-3">Ledger Account</th>
                      <th className="p-3">Group / Nature</th>
                      <th className="p-3 text-right">Opening Dr</th>
                      <th className="p-3 text-right">Opening Cr</th>
                      <th className="p-3 text-right">Period Dr</th>
                      <th className="p-3 text-right">Period Cr</th>
                      <th className="p-3 text-right">Closing Dr</th>
                      <th className="p-3 text-right">Closing Cr</th>
                      <th className="p-3 text-right no-print">Update</th>
                    </tr>
                  </thead>
                  <tbody>
                    {financials.trialBalance.map((row) => {
                      const linkedLedger = ledgers.find((l) => l.id === row.ledgerId);
                      return (
                        <tr key={row.ledgerId} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="p-3 font-semibold">{row.ledgerName}</td>
                          <td className="p-3 text-slate-500">{row.groupName} · {row.nature}</td>
                          <td className="p-3 text-right font-mono tabular-nums">{money(row.openingDr)}</td>
                          <td className="p-3 text-right font-mono tabular-nums">{money(row.openingCr)}</td>
                          <td className="p-3 text-right font-mono tabular-nums">{money(row.periodDr)}</td>
                          <td className="p-3 text-right font-mono tabular-nums">{money(row.periodCr)}</td>
                          <td className="p-3 text-right font-mono tabular-nums font-bold">{money(row.closingDr)}</td>
                          <td className="p-3 text-right font-mono tabular-nums font-bold">{money(row.closingCr)}</td>
                          <td className="p-3 text-right no-print">
                            {linkedLedger && (
                              <button
                                type="button"
                                onClick={() => openEditLedgerModal(linkedLedger)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t-2 border-slate-300 dark:border-slate-600">
                      <td colSpan={2} className="p-3">GRAND TOTAL ({financials.trialBalanced ? 'BALANCED' : 'VARIANCE CHECK REQUIRED'})</td>
                      <td className="p-3 text-right font-mono tabular-nums">{money(financials.totalOpeningDr)}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{money(financials.totalOpeningCr)}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{money(financials.totalPeriodDr)}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{money(financials.totalPeriodCr)}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{money(financials.totalClosingDr)}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{money(financials.totalClosingCr)}</td>
                      <td className="p-3 no-print" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {statementView === 'pl' && (
              <div className="space-y-5">
                {/* PART A: TRADING ACCOUNT (COGS & GROSS PROFIT) */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Part A · Trading Account &amp; Cost of Goods Sold (FY {activeFy})
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeClientObj?.name || activeClient || 'Practice Entity'} · {entityFrameworkMeta.shortLabel}
                      </h3>
                    </div>
                    <div className={`px-3 py-1 rounded-lg font-mono text-xs font-bold ${financials.grossProfitLoss >= 0 ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-rose-50 text-rose-800'}`}>
                      Gross {financials.grossProfitLoss >= 0 ? 'Profit c/d' : 'Loss c/d'}: {money(Math.abs(financials.grossProfitLoss))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                    <div className="space-y-1.5">
                      <div className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1">
                        Dr. Direct Costs &amp; COGS Particulars
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>To Opening Stock / Inventory</span>
                        <span className="font-mono tabular-nums font-semibold">{money(financials.openingStock)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>To Purchases (Net of Returns)</span>
                        <span className="font-mono tabular-nums font-semibold">{money(financials.purchasesAndDirectCosts)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>To Direct Manufacturing / Freight Inward Expenses</span>
                        <span className="font-mono tabular-nums font-semibold">{money(financials.directExpenses)}</span>
                      </div>
                      <div className="flex justify-between py-1.5 font-bold text-slate-900 dark:text-white">
                        <span>Cost of Goods Sold (Op Stock + Purch + Direct - Cl Stock)</span>
                        <span className="font-mono tabular-nums">{money(financials.costOfGoodsSold)}</span>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1">
                        Cr. Sales Revenue &amp; Closing Inventory
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>By Gross Sales / Operating Service Receipts</span>
                        <span className="font-mono tabular-nums font-semibold">{money(financials.grossSalesRevenue)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span>By Closing Stock (Valued at Cost or NRV per AS-2)</span>
                        <span className="font-mono tabular-nums font-semibold">{money(financials.closingStock)}</span>
                      </div>
                      <div className="flex justify-between py-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                        <span>Gross {financials.grossProfitLoss >= 0 ? 'Profit' : 'Loss'} Transferred to P&amp;L A/c</span>
                        <span className="font-mono tabular-nums">{money(financials.grossProfitLoss)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* PART B: MAIN SHEET PROFIT & LOSS ACCOUNT */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Part B · {entityFrameworkMeta.statementFormatTitle} (FY {activeFy})
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeClientObj?.name || activeClient || 'Practice Entity'}
                      </h3>
                    </div>
                    <div className={`px-3 py-1 rounded-lg font-mono text-xs font-bold ${financials.netProfitLoss >= 0 ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-[#f5d061]'}`}>
                      Net {financials.netProfitLoss >= 0 ? 'Profit' : 'Loss'}: {money(Math.abs(financials.netProfitLoss))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                    {/* INCOME MAIN SHEET */}
                    <div className="space-y-2">
                      <h4 className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                        I. Income &amp; Revenue Heads
                      </h4>
                      {scheduleIII.plRevenue.map((note) => renderScheduleMainNoteRow(note))}
                      <div className="flex justify-between pt-2 font-bold text-sm">
                        <span>Total Revenue (I)</span>
                        <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{money(financials.totalIncome)}</span>
                      </div>
                    </div>

                    {/* EXPENSES MAIN SHEET */}
                    <div className="space-y-2">
                      <h4 className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                        II. Expenses Summary Heads
                      </h4>
                      {scheduleIII.plExpenses.map((note) => renderScheduleMainNoteRow(note))}
                      <div className="flex justify-between pt-2 font-bold text-sm">
                        <span>Total Expenses (II)</span>
                        <span className="font-mono tabular-nums">{money(financials.totalExpense)}</span>
                      </div>
                    </div>
                  </div>

                  {/* PART C: ENTITY APPROPRIATION & TRANSFER NOTE */}
                  <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div className="font-bold text-[#0f2145] dark:text-[#f5d061] mb-1.5">
                      Part C · Entity Profit Appropriation ({entityFrameworkMeta.surplusTransferTitle})
                    </div>
                    <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                      {entityFrameworkMeta.appropriationLabels.map((lbl, i) => (
                        <li key={i} className="p-2 rounded bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                          {lbl}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* PARTICULAR SCHEDULE LIST FOR P&L */}
                {renderParticularSchedules(
                  [...scheduleIII.plRevenue, ...scheduleIII.plExpenses],
                  'Particular Schedule List — Profit & Loss Notes (Notes 12–18)'
                )}
              </div>
            )}

            {statementView === 'bs' && (
              <div className="space-y-5">
                {/* MAIN SHEET: BALANCE SHEET */}
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Main Sheet · Balance Sheet as at Close of FY {activeFy}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeClientObj?.name || activeClient || 'Practice Entity'}
                      </h3>
                    </div>
                    <span className={`px-3 py-1 rounded-lg text-xs font-bold ${financials.balanceSheetBalanced ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-amber-50 text-amber-800'}`}>
                      {financials.balanceSheetBalanced
                        ? 'Assets = Equity & Liabilities (Balanced)'
                        : `Variance: ${money(Math.abs(financials.totalAssets - financials.totalLiabilitiesAndEquity))}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                    {/* EQUITY & LIABILITIES MAIN SHEET */}
                    <div className="space-y-2">
                      <h4 className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                        I. Equity &amp; Liabilities
                      </h4>
                      {scheduleIII.bsEquityLiabilities.map((note) => renderScheduleMainNoteRow(note))}
                      <div className="flex justify-between pt-2 font-bold text-sm">
                        <span>Total Equity &amp; Liabilities</span>
                        <span className="font-mono tabular-nums">{money(financials.totalLiabilitiesAndEquity)}</span>
                      </div>
                    </div>

                    {/* ASSETS MAIN SHEET */}
                    <div className="space-y-2">
                      <h4 className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                        II. Assets
                      </h4>
                      {scheduleIII.bsAssets.map((note) => renderScheduleMainNoteRow(note))}
                      <div className="flex justify-between pt-2 font-bold text-sm">
                        <span>Total Assets</span>
                        <span className="font-mono tabular-nums">{money(financials.totalAssets)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* PARTICULAR SCHEDULE LIST FOR BALANCE SHEET */}
                {renderParticularSchedules(
                  [...scheduleIII.bsEquityLiabilities, ...scheduleIII.bsAssets],
                  'Particular Schedule List — Balance Sheet Notes (Notes 1–11)'
                )}
              </div>
            )}

            {statementView === 'schedules' && (
              <div className="space-y-5">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#0f2145] dark:text-[#f5d061]">
                        Notes to Accounts, Significant Accounting Policies &amp; Supporting Schedules
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {entityFrameworkMeta.id} · {entityFrameworkMeta.accountingStandards}
                      </h4>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      FY {activeFy} · {fixedAssets.length} Asset Blocks · {msmeEntries.filter((m) => !activeClient || m.code === activeClient).length} MSME Parties
                    </span>
                  </div>

                  {/* Supporting Schedules Mandatory Coverage Strip */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {entityFrameworkMeta.mandatorySchedules.map((ms, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                        <div className="text-[10.5px] font-bold text-[#0f2145] dark:text-[#f5d061]">Supporting Schedule {idx + 1}</div>
                        <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">{ms}</div>
                      </div>
                    ))}
                  </div>

                  {/* Significant Accounting Policies & Contingent Liabilities */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                    <div className="space-y-1.5">
                      <div className="font-bold text-slate-900 dark:text-slate-100">Significant Accounting Policies</div>
                      <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
                        {entityFrameworkMeta.significantAccountingPolicies.map((pol, i) => (
                          <li key={i}>{pol}</li>
                        ))}
                      </ol>
                    </div>
                    <div className="space-y-1.5">
                      <div className="font-bold text-slate-900 dark:text-slate-100">Contingent Liabilities &amp; Statutory Commitments (AS-29 / Ind AS 37)</div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
                        <div>• Disputed Income Tax / GST Demands pending in appeal: Nil / Tracked in Suite 2 &amp; 3 Notice Registers.</div>
                        <div>• MSME Principal/Interest overdue &gt; 15/45 days u/s 22 MSMED &amp; Sec 43B(h): {msmeEntries.filter((m) => (!activeClient || m.code === activeClient) && !m.paymentDate).length} open vendor bill(s).</div>
                        <div>• Capital Commitments remaining on contracts: Verified against Fixed Assets Register ({fixedAssets.length} block(s)).</div>
                      </div>
                    </div>
                  </div>
                </div>

                {renderParticularSchedules(
                  scheduleIII.allSchedules,
                  `Complete Particular Schedule List & Linked Ledgers (Notes 1–18 · FY ${activeFy})`
                )}
              </div>
            )}

          {statementView === 'cf' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Cash Flow Statement — AS-3 Indirect Method &amp; Direct Bank Reconciliation (FY {activeFy})
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Reconciles Net Profit Before Tax to Operating Cash via Non-Cash Depreciation &amp; Working Capital Changes alongside Voucher Bank/Cash Flows.
                  </p>
                </div>
                <span className="font-mono font-bold text-xs text-[#0f2145] dark:text-[#f5d061]">
                  Closing Cash &amp; Bank: {money(financials.closingCashAndBank)}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* INDIRECT METHOD */}
                <div className="space-y-1.5">
                  <div className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1">
                    A. AS-3 Indirect Method Operating Working
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>Net Profit / (Loss) Before Tax (from P&amp;L)</span>
                    <span className="font-mono tabular-nums font-semibold">{money(financials.netProfitLoss)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>Add: Non-Cash Depreciation &amp; Amortisation</span>
                    <span className="font-mono tabular-nums font-semibold">{money(financials.depreciationExpenseTotal)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>Working Capital: (Inc)/Dec in Trade Receivables</span>
                    <span className="font-mono tabular-nums">{money(financials.workingCapitalChanges.debtorsChange)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>Working Capital: (Inc)/Dec in Inventories</span>
                    <span className="font-mono tabular-nums">{money(financials.workingCapitalChanges.inventoryChange)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>Working Capital: Inc/(Dec) in Payables &amp; Statutory Dues</span>
                    <span className="font-mono tabular-nums">{money(financials.workingCapitalChanges.payablesAndStatutoryChange)}</span>
                  </div>
                  <div className="flex justify-between py-2 font-bold text-[#0f2145] dark:text-[#f5d061]">
                    <span>Cash Generated from Operations (Indirect Method)</span>
                    <span className="font-mono tabular-nums">{money(financials.indirectOperatingCashFlow)}</span>
                  </div>
                </div>

                {/* DIRECT VOUCHER RECONCILIATION */}
                <div className="space-y-1.5">
                  <div className="font-bold uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-1">
                    B. Cash &amp; Bank Movement Summary (Direct Cash Reconciliation)
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>1. Cash Flows from Operating Vouchers</span>
                    <span className="font-mono tabular-nums font-semibold">{money(financials.operatingCashFlow)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>2. Cash Flows from Investing (PPE / Machinery)</span>
                    <span className="font-mono tabular-nums font-semibold">{money(financials.investingCashFlow)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>3. Cash Flows from Financing (Capital / Loans)</span>
                    <span className="font-mono tabular-nums font-semibold">{money(financials.financingCashFlow)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 font-semibold">
                    <span>Net Increase / (Decrease) in Cash &amp; Equivalents</span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{money(financials.netCashMovement)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>Add: Opening Cash &amp; Bank Balance</span>
                    <span className="font-mono tabular-nums">{money(financials.openingCashAndBank)}</span>
                  </div>
                  <div className="flex justify-between py-2 font-bold text-sm text-[#0f2145] dark:text-white">
                    <span>Closing Cash &amp; Bank Balance</span>
                    <span className="font-mono tabular-nums">{money(financials.closingCashAndBank)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {statementView === 'ageing' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 overflow-x-auto">
              <h4 className="text-sm font-bold mb-3">MSME Sec 43B(h) Creditor & Receivables Ageing</h4>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2">Vendor / Ledger</th>
                    <th className="py-2">Udyam / Agreement</th>
                    <th className="py-2">Due Date</th>
                    <th className="py-2 text-right">Amount (₹)</th>
                    <th className="py-2">43B(h) Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {msmeEntries
                    .filter((m) => !activeClient || m.code === activeClient)
                    .map((m) => {
                      const unpaid = !m.paymentDate;
                      const overdue = unpaid && m.dueDate && m.dueDate < todayISO();
                      return (
                        <tr key={m.id} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="py-2 font-semibold">{m.vendorName}</td>
                          <td className="py-2">{m.udyamNo} · {m.enterpriseType}</td>
                          <td className="py-2 font-mono tabular-nums">{fmtD(m.dueDate)}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{money(m.amount)}</td>
                          <td className="py-2">
                            <span className={`font-semibold ${overdue ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                              {overdue ? 'Disallowable Risk u/s 43B(h)' : m.paymentDate ? 'Paid on Time' : 'Within Limit'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  {msmeEntries.filter((m) => !activeClient || m.code === activeClient).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        No MSME 43B(h) creditor ageing entries recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          </div>
        );
      })()}

      {/* TAB 5B: ADVANCED ACCOUNTING DATA PREPARATION WORKBENCH */}
      {activeTab === 'workbench' && (
        <AccountingWorkbenchWorkspace
          state={state}
          activeClient={activeClient}
          activeFy={activeFy}
          actorName={currentUser}
          currentUser={currentUserObj}
          groups={groups}
          ledgers={ledgers}
          costCentres={costCentres}
          financials={financials}
          onMutateAccounting={(updater, auditSummary) =>
            onMutateAccounting?.(updater, auditSummary)
          }
          onOpenBankingSuite={onOpenBankingSuite}
        />
      )}

      {/* TAB 6: TALLYPRIME XML, ZOHO BOOKS, MICROSOFT 365 & SAP ERP INTEGRATIONS */}
      {activeTab === 'integrations' && (
        <div className="space-y-5">
          <UniversalConnectivityDashboard
            state={state}
            actorName={currentUser}
            onMutateAccounting={(updater, auditSummary) =>
              onMutateAccounting?.(updater, auditSummary)
            }
            onOpenStatements={() => {
              setStatementView('bs');
              onChangeTab('statements');
            }}
            onOpenLedgers={() => onChangeTab('masters')}
            onImportNormalizedErpData={({
              sourceSoftware,
              companyName,
              fyDetected,
              groups: normGroups,
              ledgers: normLedgers,
              vouchers: normVouchers,
              fixedAssets: normAssets,
              fileSizeKb: normFileSizeKb,
              warnings: normWarnings,
              detectedDatasets,
              fileName,
            }: {
              sourceSoftware: string;
              companyName: string;
              fyDetected?: string;
              groups: AccountGroup[];
              ledgers: LedgerAccount[];
              vouchers: AccountingVoucher[];
              fixedAssets?: FixedAssetItem[];
              fileSizeKb?: number;
              warnings?: string[];
              detectedDatasets?: TallyDatasetKind[];
              fileName: string;
            }) => {
              if (!onMutateAccounting) return;
              const connectorFamily: 'tally' | 'zoho' | 'sap' | 'tb' = sourceSoftware.toLowerCase().includes('sap')
                ? 'sap'
                : sourceSoftware.toLowerCase().includes('zoho')
                ? 'zoho'
                : sourceSoftware.toLowerCase().includes('trial')
                ? 'tb'
                : 'tally';
              const mappedSourceSoftware: AccountingImportBatch['sourceSoftware'] =
                sourceSoftware === 'SAP S/4HANA XML'
                  ? 'SAP S/4HANA XML'
                  : sourceSoftware === 'SAP Business One XML'
                  ? 'SAP Business One XML'
                  : sourceSoftware.includes('SAP S/4HANA')
                  ? 'SAP S/4HANA'
                  : sourceSoftware.includes('SAP')
                  ? 'SAP Business One'
                  : sourceSoftware.includes('Tally')
                  ? 'TallyPrime XML'
                  : sourceSoftware === 'Zoho Books XML'
                  ? 'Zoho Books XML'
                  : sourceSoftware.includes('Zoho')
                  ? 'Zoho Books JSON'
                  : sourceSoftware.includes('Trial')
                  ? 'Trial Balance Spreadsheet'
                  : sourceSoftware.includes('Excel')
                  ? 'Excel Ledger'
                  : 'Generic Accounting XML';

              const erpParsedPayload = {
                sourceSoftware: mappedSourceSoftware,
                connectorFamily,
                companyName,
                fyDetected,
                detectedDatasets: detectedDatasets || [],
                groups: normGroups,
                ledgers: normLedgers,
                vouchers: normVouchers,
                fixedAssets: (normAssets || []) as FixedAssetItem[],
                fileName,
                fileSizeKb: normFileSizeKb || 1,
                detailSummary: `${normLedgers.length} ledgers, ${normVouchers.length} vouchers`,
                warnings: normWarnings || ([] as string[]),
              };
              const previewOutcome = commitErpPayloadAtomic(state, {
                parsed: erpParsedPayload,
                preferredClientCode: state.ui?.client || undefined,
                actor: currentUser,
              });
              onMutateAccounting((prev) => {
                const committed = commitErpPayloadAtomic(prev, {
                  parsed: erpParsedPayload,
                  preferredClientCode: prev.ui?.client || undefined,
                  actor: currentUser,
                });
                return committed.nextState;
              }, `${sourceSoftware} Sync (${fileName})`);

              const okMsg = `${previewOutcome.ledgersAdded} ledgers & ${previewOutcome.vouchersAdded} vouchers mapped to ${previewOutcome.resolvedCode} (${previewOutcome.clientName} · FY ${previewOutcome.resolvedFy}).`;
              setXmlUploadFeedback({
                status: 'VALIDATED',
                source: sourceSoftware,
                fileName,
                detail: okMsg,
              });
              notify(`${sourceSoftware} Synced`, 'success', okMsg);
            }}
          />

          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>
              <strong>Zero-Prompt Auto Client Creation:</strong> Uploading any Trial Balance, TallyPrime XML, Financial Statements XML, or Zoho Books JSON/CSV automatically creates the matching Client &amp; Deductor profile if not already present and opens the CA Emblem Financial Report.
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const f = e.dataTransfer?.files?.[0];
              if (f) void handleSmartAccountingFileUpload(f);
            }}
            className="border-2 border-dashed border-[#0b3266]/35 hover:border-[#0b3266] dark:border-blue-400/30 rounded-xl p-4 bg-[#f0f5fb] dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="text-xs text-slate-700 dark:text-slate-200">
              <div className="font-bold text-[#0b3266] dark:text-blue-300">
                Universal Dropzone — Drag &amp; Drop Any Tally, Zoho, SAP, or Financial Document Here
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Supports TallyPrime XML (UTF-8 / UTF-16LE / Display Reports / SpreadsheetML), Zoho Books (XML / JSON / CSV / XLSX), SAP B1 / S/4HANA (XML / OData JSON / CSV), Financial Statements XML, and Trial Balances.
              </div>
            </div>
            <label className="px-4 py-2 rounded-lg bg-[#0b3266] hover:bg-[#0f2145] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0">
              <Upload className="w-3.5 h-3.5 text-[#f5d061]" /> Browse Any ERP / Tally / Zoho / SAP File
              <input
                type="file"
                accept=".xml,.XML,.json,.csv,.tsv,.txt,.xls,.xlsx,.xlsm,text/xml,application/xml,application/json,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSmartAccountingFileUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-3">
              <SmartSuiteDropzone
                title="Unified Multi-ERP & Trial Balance Dropzone (TallyPrime · Zoho Books · SAP B1/S4 · Excel · ZIP)"
                description="Drop one or multiple XML, JSON, CSV, Excel, or ZIP export files from any accounting software. Auto-detects format, enforces XXE protection, archives source files to the Server Document Vault, and posts ledgers & vouchers sequentially."
                accept=".xml,.XML,.json,.csv,.tsv,.txt,.xls,.xlsx,.xlsm,.zip"
                multiple
                busy={acctUploadBusy}
                buttonLabel="Select Accounting Files / ZIP"
                scopeContext={`Client: ${activeClient || 'Auto-Detect'} · FY ${activeFy}`}
                supportedLabel="TallyPrime XML · Zoho Books JSON/CSV · SAP B1/S4 · Trial Balance XLS/CSV · ZIP archives"
                onFilesSelected={(files) => handleSmartAccountingBatchUpload(files)}
                queueRows={acctUploadQueue}
                onClearQueue={() => setAcctUploadQueue([])}
                compact
              />
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Trial Balance &amp; SAP Bridge</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Upload any Trial Balance spreadsheet (<code>.csv</code>, <code>.xls</code>, <code>.xlsx</code>, UTF-16 CSV, XML, or <code>.zip</code>) OR SAP Business One / S/4HANA XML &amp; OData JSON. Auto-classifies Schedule III heads and auto-provisions Client Master.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <label className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Import Trial Balance
                  <input
                    type="file"
                    multiple
                    accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,.xml,.json,.zip"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (files.length > 0) void handleSmartAccountingBatchUpload(files, 'tb');
                    }}
                  />
                </label>
                <label className="px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#091326] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#f5d061]" /> Import SAP XML / JSON
                  <input
                    type="file"
                    multiple
                    accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,.zip,text/xml,application/xml,application/json,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (files.length > 0) void handleSmartAccountingBatchUpload(files, 'sap');
                    }}
                  />
                </label>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Safe TallyPrime &amp; Financial Statements XML</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Import TallyPrime Daybook/Masters/Display Report XML, SpreadsheetML, Financial Statements XML, or ZIP bundles with strict XXE blocking, UTF-16 decoding, and Dr=Cr verification.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <label className="px-3.5 py-2 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Import Tally / Financial XML
                  <input
                    type="file"
                    multiple
                    accept=".xml,.XML,.xls,.xlsx,.csv,.json,.zip,text/xml,application/xml"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (files.length > 0) void handleSmartAccountingBatchUpload(files, 'xml');
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleExportFinancialStatementsXml}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#881337]" /> Export Financial XML
                </button>
                <button
                  type="button"
                  onClick={handleExportTallyXml}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Tally XML
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Zoho Books XML / JSON / CSV / Excel Import</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Upload Zoho Books Journals, Invoices, Bills, Expenses, or Chart of Accounts in XML, JSON, CSV, Excel, or ZIP format to map directly into the client General Ledger without duplicating prior entries.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <label className="px-3.5 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Import Zoho XML / JSON / CSV
                  <input
                    type="file"
                    multiple
                    accept=".xml,.XML,.json,.csv,.tsv,.xls,.xlsx,.zip,text/xml,application/xml,application/json,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (files.length > 0) void handleSmartAccountingBatchUpload(files, 'zoho');
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">Accounting Import History</h4>
            {importBatches.length === 0 ? (
              <p className="text-xs text-slate-500">No TallyPrime or Zoho Books batches imported yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {importBatches.map((b) => (
                  <div key={b.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-bold">{b.sourceSoftware}</span> · <span>{b.fileName}</span>
                      <div className="text-slate-500 text-[11px]">{b.summary}</div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">{fmtD(b.timestamp.slice(0, 10))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6B: FIXED ASSETS, BOOK VS IT ACT DEPRECIATION & DEFERRED TAX */}
      {activeTab === 'assets_dep' && (() => {
        const assetRows = fixedAssets.map((a) => {
          const bookBase = Math.max(0, a.openingWdvBooks + a.additions180Plus + a.additionsUnder180 - a.deletions);
          const bookDep = Math.round((bookBase * a.bookDepRatePct) / 100);
          const closingBooks = Math.max(0, bookBase - bookDep);

          const taxFullBase = Math.max(0, a.openingWdvTax + a.additions180Plus - a.deletions);
          const taxDepFull = (taxFullBase * a.taxDepRatePct) / 100;
          const taxDepHalf = (a.additionsUnder180 * a.taxDepRatePct * 0.5) / 100;
          const taxDep = Math.round(taxDepFull + taxDepHalf);
          const closingTax = Math.max(0, a.openingWdvTax + a.additions180Plus + a.additionsUnder180 - a.deletions - taxDep);
          return { ...a, bookDep, closingBooks, taxDep, closingTax };
        });

        const totalBookDep = assetRows.reduce((s, r) => s + r.bookDep, 0);
        const totalTaxDep = assetRows.reduce((s, r) => s + r.taxDep, 0);
        const msmeDisallowed = msmeEntries
          .filter((m) => (!activeClient || m.code === activeClient) && (!m.paymentDate || m.paymentDate > m.dueDate))
          .reduce((s, m) => s + (m.amount || 0), 0);
        const timingDiff = totalTaxDep - totalBookDep;
        const deferredTaxLiabAsset = Math.round(Math.abs(timingDiff) * 0.25168);
        const adjustedBusinessProfit = Math.max(0, financials.netProfitLoss + totalBookDep - totalTaxDep + msmeDisallowed + disallowance40a);
        const estTaxProvision = Math.round(adjustedBusinessProfit * 0.25168);

        return (
          <div className="space-y-4 text-xs">
            <div className="bg-gradient-to-r from-[#fffdf7] via-white to-[#f8fafc] text-slate-900 rounded-xl border border-amber-200 border-b-2 border-b-[#d4af37] p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div>
                <div className="font-extrabold text-[#9a6b06] uppercase tracking-wider">
                  Fixed Asset Register · Dual Book vs IT Act Depreciation ({assetDepResolution.governingAct === 'ACT_2025' ? 'IT Act 2025 Cl. 33' : 'IT Act 1961 Sec 32'})
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Automatically applies 50% half-rate on additions put to use &lt; 180 days, computes AS-22 Deferred Tax Timing Difference &amp; 43B(h) / 40(a) Current Tax Provision.
                </p>
              </div>
              <div className="font-mono text-right">
                <div className="text-[10.5px] text-slate-500">Governing Provision</div>
                <div className="font-bold text-[#1e3a8a]">{assetDepResolution.actTitle}</div>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!onMutateAccounting || !assetDraft.assetName?.trim()) return;
                if (editingAssetId) {
                  onMutateAccounting(
                    (prev) => ({
                      ...prev,
                      fixedAssets: (prev.fixedAssets || []).map((fa) =>
                        fa.id === editingAssetId
                          ? {
                              ...fa,
                              assetName: assetDraft.assetName!.trim(),
                              blockCategory: (assetDraft.blockCategory as any) || fa.blockCategory,
                              putToUseDate: assetDraft.putToUseDate || fa.putToUseDate,
                              openingWdvBooks: Number(assetDraft.openingWdvBooks) || 0,
                              openingWdvTax: Number(assetDraft.openingWdvTax) || 0,
                              additions180Plus: Number(assetDraft.additions180Plus) || 0,
                              additionsUnder180: Number(assetDraft.additionsUnder180) || 0,
                              deletions: Number(assetDraft.deletions) || 0,
                              bookDepRatePct: Number(assetDraft.bookDepRatePct) || 15,
                              taxDepRatePct: Number(assetDraft.taxDepRatePct) || 15,
                            }
                          : fa
                      ),
                    }),
                    `Updated Fixed Asset ${assetDraft.assetName.trim()}`
                  );
                  setEditingAssetId(null);
                  setAssetDraft((d) => ({ ...d, assetName: '', additions180Plus: 0, additionsUnder180: 0 }));
                  notify('Fixed Asset Block Updated', 'success');
                  return;
                }
                const targetCode = activeClient || clients[0]?.code || 'C001';
                const item: FixedAssetItem = {
                  id: `fa-${uid()}`,
                  code: targetCode,
                  fy: activeFy,
                  assetName: assetDraft.assetName.trim(),
                  blockCategory: (assetDraft.blockCategory as any) || 'Plant & Machinery (15%)',
                  putToUseDate: assetDraft.putToUseDate || todayISO(),
                  openingWdvBooks: Number(assetDraft.openingWdvBooks) || 0,
                  openingWdvTax: Number(assetDraft.openingWdvTax) || 0,
                  additions180Plus: Number(assetDraft.additions180Plus) || 0,
                  additionsUnder180: Number(assetDraft.additionsUnder180) || 0,
                  deletions: Number(assetDraft.deletions) || 0,
                  bookDepRatePct: Number(assetDraft.bookDepRatePct) || 15,
                  taxDepRatePct: Number(assetDraft.taxDepRatePct) || 15,
                  governingAct: assetDepResolution.governingAct,
                };
                onMutateAccounting(
                  (prev) => ({ ...prev, fixedAssets: [item, ...(prev.fixedAssets || [])] }),
                  `Added Fixed Asset ${item.assetName} (${item.blockCategory})`
                );
                setAssetDraft((d) => ({ ...d, assetName: '', additions180Plus: 0, additionsUnder180: 0 }));
                notify('Fixed Asset Block Saved', 'success');
              }}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="font-bold text-[#0f2145] dark:text-[#f5d061] uppercase">
                  {editingAssetId ? 'Edit Fixed Asset / IT Block' : 'Add Fixed Asset / IT Block'}
                </div>
                {editingAssetId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAssetId(null);
                      setAssetDraft((d) => ({ ...d, assetName: '', additions180Plus: 0, additionsUnder180: 0 }));
                    }}
                    className="text-xs text-slate-500 hover:underline cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-semibold">Asset / Block Name *</span>
                  <input
                    required
                    value={assetDraft.assetName || ''}
                    onChange={(e) => setAssetDraft({ ...assetDraft, assetName: e.target.value })}
                    placeholder="CNC Machine / Servers"
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-semibold">IT Block Category</span>
                  <select
                    value={assetDraft.blockCategory}
                    onChange={(e) => {
                      const blk = e.target.value as FixedAssetItem['blockCategory'];
                      const rate = blk.includes('40%') ? 40 : blk.includes('25%') ? 25 : blk.includes('10%') ? 10 : 15;
                      setAssetDraft({ ...assetDraft, blockCategory: blk, taxDepRatePct: rate });
                    }}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 bg-white dark:bg-slate-800"
                  >
                    <option value="Building (10%)">Building (10%)</option>
                    <option value="Furniture & Fittings (10%)">Furniture &amp; Fittings (10%)</option>
                    <option value="Plant & Machinery (15%)">Plant &amp; Machinery (15%)</option>
                    <option value="Computers & Software (40%)">Computers &amp; Software (40%)</option>
                    <option value="Vehicles (15%)">Vehicles (15%)</option>
                    <option value="Intangibles (25%)">Intangibles (25%)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Op WDV (IT Tax)</span>
                  <input
                    type="number"
                    value={assetDraft.openingWdvTax || 0}
                    onChange={(e) => setAssetDraft({ ...assetDraft, openingWdvTax: Number(e.target.value) || 0, openingWdvBooks: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Add ≥180d</span>
                  <input
                    type="number"
                    value={assetDraft.additions180Plus || 0}
                    onChange={(e) => setAssetDraft({ ...assetDraft, additions180Plus: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Add &lt;180d (Half)</span>
                  <input
                    type="number"
                    value={assetDraft.additionsUnder180 || 0}
                    onChange={(e) => setAssetDraft({ ...assetDraft, additionsUnder180: Number(e.target.value) || 0 })}
                    className="border border-slate-300 dark:border-slate-700 rounded px-2 py-1.5 font-mono bg-white dark:bg-slate-800"
                  />
                </label>
                <div className="flex items-end">
                  <button type="submit" className="w-full py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                    {editingAssetId ? 'Update Asset' : '+ Add Asset'}
                  </button>
                </div>
              </div>
            </form>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                  <tr>
                    <th className="py-2 px-3">Asset &amp; Block</th>
                    <th className="py-2 px-3 text-right">Op WDV (Tax)</th>
                    <th className="py-2 px-3 text-right">Add ≥180d / &lt;180d</th>
                    <th className="py-2 px-3 text-right">Book Dep (Sch II)</th>
                    <th className="py-2 px-3 text-right">IT Dep ({assetDepResolution.governingAct === 'ACT_2025' ? 'Cl. 33' : 'Sec 32'})</th>
                    <th className="py-2 px-3 text-right">Closing WDV (Tax)</th>
                    <th className="py-2 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {assetRows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-sans">
                        <div className="font-bold">{r.assetName}</div>
                        <div className="text-[11px] text-slate-500">{r.blockCategory} · Book {r.bookDepRatePct}% / Tax {r.taxDepRatePct}%</div>
                      </td>
                      <td className="py-2 px-3 text-right">{money(r.openingWdvTax)}</td>
                      <td className="py-2 px-3 text-right">{money(r.additions180Plus)} / {money(r.additionsUnder180)}</td>
                      <td className="py-2 px-3 text-right">{money(r.bookDep)}</td>
                      <td className="py-2 px-3 text-right font-bold text-[#0f2145] dark:text-[#f5d061]">{money(r.taxDep)}</td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">{money(r.closingTax)}</td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAssetId(r.id);
                            setAssetDraft({ ...r });
                          }}
                          className="text-slate-600 hover:text-[#0f2145] mr-2 cursor-pointer"
                          title="Edit Asset"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onMutateAccounting?.((prev) => ({
                              ...prev,
                              fixedAssets: (prev.fixedAssets || []).filter((x) => x.id !== r.id),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Delete Asset"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {assetRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center font-sans text-slate-500">
                        Add fixed asset blocks above to calculate dual Book vs Income-tax Depreciation &amp; Deferred Tax.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Deferred Tax & Statutory Tax Provision Working */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                  AS-22 / Ind AS 12 Deferred Tax Timing Difference
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Book Depreciation (Sch II)</span>
                  <span className="font-mono font-bold">{money(totalBookDep)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>IT Act Depreciation ({assetDepResolution.governingAct === 'ACT_2025' ? 'Cl. 33' : 'Sec 32'})</span>
                  <span className="font-mono font-bold">{money(totalTaxDep)}</span>
                </div>
                <div className="flex justify-between py-1 font-bold text-[#0f2145] dark:text-[#f5d061]">
                  <span>{timingDiff >= 0 ? 'Deferred Tax Liability (DTL @ 25.17%)' : 'Deferred Tax Asset (DTA @ 25.17%)'}</span>
                  <span className="font-mono">{money(deferredTaxLiabAsset)}</span>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                  Current Tax Provision Working ({assetDepResolution.governingAct === 'ACT_2025' ? 'IT Act 2025' : 'IT Act 1961'})
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>MSME 43B(h) / Cl. 37(g) Overdue Disallowance</span>
                  <span className="font-mono font-bold text-rose-700">{money(msmeDisallowed)}</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Sec 40(a) / Cl. 35 TDS Default Disallowance (₹)</span>
                  <input
                    type="number"
                    value={disallowance40a}
                    onChange={(e) => setDisallowance40a(Number(e.target.value) || 0)}
                    className="w-28 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-right font-mono bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="flex justify-between py-1 font-bold">
                  <span>Taxable Business Income &amp; Est. Provision (25.17%)</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    {money(adjustedBusinessProfit)} → Tax {money(estTaxProvision)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 6C: DAY BOOKS & ENTITY-SPECIFIC FINANCIAL PROFORMAS */}
      {activeTab === 'proforma_books' && (() => {
        const filteredBookVouchers = vouchers.filter((v) => {
          if (bookRegisterFilter === 'All') return true;
          if (bookRegisterFilter === 'Cash') return v.lines.some((l) => l.ledgerName.toLowerCase().includes('cash'));
          if (bookRegisterFilter === 'Bank') return v.lines.some((l) => l.ledgerName.toLowerCase().includes('bank'));
          return v.voucherType === bookRegisterFilter;
        });

        const partnersCapital = financials.trialBalance
          .filter((r) => r.nature === 'Equity')
          .reduce((s, r) => s + (r.closingCr - r.closingDr), 0);

        return (
          <div className="space-y-4 text-xs">
            {/* Entity Financial Statement Format Switcher */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                    Entity-Specific ICAI &amp; Statutory Presentation Formats
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Switch between Schedule III (Companies), Non-Corporate ICAI Format (Firm/LLP Capital &amp; Current A/c), Proprietorship, or Trust/NPO (Income &amp; Exp + Receipts &amp; Payments).
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ENTITY_FRAMEWORK_LIST.map((ef) => (
                    <button
                      key={ef}
                      type="button"
                      onClick={() => setEntityFormat(ef)}
                      className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                        entityFormat === ef
                          ? 'bg-[#0f2145] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {ACCOUNTING_ENTITY_FRAMEWORKS[ef].shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[10.5px] uppercase font-bold text-slate-500">
                    {entityFormat === 'Trust / Society' ? 'Gross Voluntary & Grant Receipts' : 'Revenue from Operations'}
                  </div>
                  <div className="text-lg font-black font-mono text-[#0f2145] dark:text-[#f5d061] mt-0.5">
                    {money(financials.totalIncome)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase font-bold text-slate-500">
                    {entityFormat === 'Trust / Society' ? 'Charitable Application & Exp.' : entityFormat === 'Partnership Firm' || entityFormat === 'LLP' ? 'Partners Capital + Current Balance' : 'Total Operating Expenses'}
                  </div>
                  <div className="text-lg font-black font-mono text-slate-900 dark:text-white mt-0.5">
                    {entityFormat === 'Partnership Firm' || entityFormat === 'LLP' ? money(partnersCapital + financials.netProfitLoss) : money(financials.totalExpense)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase font-bold text-slate-500">
                    {entityFormat === 'Trust / Society' ? 'Net Surplus / (Deficit)' : entityFrameworkMeta.surplusTransferTitle}
                  </div>
                  <div className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {money(financials.netProfitLoss)}
                  </div>
                </div>
              </div>
            </div>

            {/* Day Book Registers */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                  Statutory Day Books &amp; Sub-Registers (FY {activeFy})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'Cash', 'Bank', 'Sales', 'Purchase', 'Debit Note', 'Credit Note'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setBookRegisterFilter(r)}
                      className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                        bookRegisterFilter === r
                          ? 'bg-[#0f2145] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {r === 'All' ? 'All Books' : `${r} Book`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-[#d4af37]/60 text-[11px] font-bold">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Voucher</th>
                      <th className="py-2 px-3">Book / Type</th>
                      <th className="py-2 px-3">Particulars</th>
                      <th className="py-2 px-3 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredBookVouchers.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2 px-3 font-mono">{fmtD(v.voucherDate)}</td>
                        <td className="py-2 px-3 font-semibold">{v.voucherNo}</td>
                        <td className="py-2 px-3">{v.voucherType}</td>
                        <td className="py-2 px-3">{v.narration}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold">{money(v.totalDebit)}</td>
                      </tr>
                    ))}
                    {filteredBookVouchers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          No entries in {bookRegisterFilter} register for FY {activeFy}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 7: LEGACY RECON REGISTER (PRESERVES 100% PRIOR DATA) */}
      {activeTab === 'legacy' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap justify-between items-center gap-2">
            <div>
              <h3 className="text-sm font-bold">Legacy Books vs Bank Entries Register</h3>
              <p className="text-xs text-slate-500">Preserves all prior entries from earlier releases cleanly.</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setLegacyModalEntry({
                  id: uid(),
                  code: activeClient,
                  fy: activeFy,
                  accountName: 'Main Current A/c',
                  bankName: BANK_NAMES[0],
                  txnDate: todayISO(),
                  voucherRef: '',
                  particulars: '',
                  booksAmount: 0,
                  bankAmount: 0,
                  txnType: 'Credit',
                  status: 'Pending',
                  remarks: '',
                })
              }
              className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
            >
              + Add Legacy Recon Row
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                  <th className="p-3">Date</th>
                  <th className="p-3">Bank / Account</th>
                  <th className="p-3">Particulars</th>
                  <th className="p-3 text-right">Books (₹)</th>
                  <th className="p-3 text-right">Bank (₹)</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {legacyEntries.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="p-3 font-mono tabular-nums">{fmtD(e.txnDate)}</td>
                    <td className="p-3">{e.bankName} · {e.accountName}</td>
                    <td className="p-3">{e.particulars}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{money(e.booksAmount)}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{money(e.bankAmount)}</td>
                    <td className="p-3 font-semibold">{e.status}</td>
                    <td className="p-3 text-right space-x-2">
                      <button type="button" onClick={() => setLegacyModalEntry(e)} className="text-indigo-600 hover:underline cursor-pointer">Edit</button>
                      <button type="button" onClick={() => onDeleteEntry(e.id)} className="text-rose-600 hover:underline cursor-pointer"><Trash2 className="w-3.5 h-3.5 inline" /></button>
                    </td>
                  </tr>
                ))}
                {legacyEntries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">No legacy reconciliation entries for FY {activeFy}.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: NEW / EDIT VOUCHER */}
      {modalVoucherOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveVoucher}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-3xl w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">
                {editingVoucherId ? 'Modify Double-Entry Voucher & Treatment' : 'Record Balanced Double-Entry Voucher & Treatment'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalVoucherOpen(false);
                  setEditingVoucherId(null);
                }}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Voucher Type</label>
                <select
                  value={voucherDraft.voucherType}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, voucherType: e.target.value as VoucherType })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {VOUCHER_TYPES.map((vt) => <option key={vt} value={vt}>{vt}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Entry Nature</label>
                <select
                  value={voucherDraft.entryNature}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, entryNature: e.target.value as VoucherEntryNature })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {VOUCHER_ENTRY_NATURES.map((en) => <option key={en} value={en}>{en}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Voucher No</label>
                <input
                  value={voucherDraft.voucherNo}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, voucherNo: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Date</label>
                <input
                  type="date"
                  value={voucherDraft.voucherDate}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, voucherDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Ref / Bill No</label>
                <input
                  value={voucherDraft.referenceNo}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, referenceNo: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Ledger Lines (Debit Total Must Equal Credit Total)</span>
                <button
                  type="button"
                  onClick={() =>
                    setVoucherDraft({
                      ...voucherDraft,
                      lines: [...voucherDraft.lines, { id: uid(), ledgerId: '', ledgerName: '', drCr: 'Cr', amount: 0 }],
                    })
                  }
                  className="text-xs font-semibold text-[#0f2145] hover:underline cursor-pointer"
                >
                  + Add Line
                </button>
              </div>
              {voucherDraft.lines.map((ln, idx) => (
                <div key={ln.id} className="grid grid-cols-12 gap-2 items-center text-xs">
                  <select
                    value={ln.drCr}
                    onChange={(e) => {
                      const next = [...voucherDraft.lines];
                      next[idx] = { ...ln, drCr: e.target.value as 'Dr' | 'Cr' };
                      setVoucherDraft({ ...voucherDraft, lines: next });
                    }}
                    className="col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold"
                  >
                    <option value="Dr">Dr</option>
                    <option value="Cr">Cr</option>
                  </select>
                  <select
                    value={ln.ledgerId}
                    onChange={(e) => {
                      const chosen = ledgers.find((l) => l.id === e.target.value);
                      const next = [...voucherDraft.lines];
                      next[idx] = { ...ln, ledgerId: e.target.value, ledgerName: chosen?.name || e.target.value };
                      setVoucherDraft({ ...voucherDraft, lines: next });
                    }}
                    className="col-span-6 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">-- Select Ledger --</option>
                    {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={ln.amount || ''}
                    placeholder="Amount"
                    onChange={(e) => {
                      const next = [...voucherDraft.lines];
                      next[idx] = { ...ln, amount: Number(e.target.value) };
                      setVoucherDraft({ ...voucherDraft, lines: next });
                    }}
                    className="col-span-3 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono"
                  />
                  {voucherDraft.lines.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setVoucherDraft({ ...voucherDraft, lines: voucherDraft.lines.filter((_, i) => i !== idx) })
                      }
                      className="col-span-1 text-rose-600 text-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5 mx-auto" />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex justify-between items-center p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs font-mono">
                <span>Total Dr: <strong>{money(draftDr)}</strong></span>
                <span>Total Cr: <strong>{money(draftCr)}</strong></span>
                <span className={Math.abs(draftDr - draftCr) < 0.01 && draftDr > 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                  {Math.abs(draftDr - draftCr) < 0.01 && draftDr > 0 ? 'BALANCED' : `Diff: ${money(Math.abs(draftDr - draftCr))}`}
                </span>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold mb-1">Narration &amp; Transaction Description</label>
              <input
                value={voucherDraft.narration}
                onChange={(e) => setVoucherDraft({ ...voucherDraft, narration: e.target.value })}
                placeholder="Being payment / receipt / adjustment / depreciation provision..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            {/* Accounting Standard, Supporting Doc, GST, TDS/TCS & Tax Deductibility Dossier */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0f2145] dark:text-[#f5d061]">
                  Accounting Treatment, AS/Ind AS &amp; Statutory Dossier (Optional — Auto-Derived if Blank)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const derived = deriveVoucherAccountingTreatment({
                      voucher: {
                        voucherNo: voucherDraft.voucherNo,
                        voucherType: voucherDraft.voucherType,
                        voucherDate: voucherDraft.voucherDate,
                        referenceNo: voucherDraft.referenceNo,
                        narration: voucherDraft.narration,
                        lines: voucherDraft.lines,
                        totalDebit: draftDr,
                        entryNature: voucherDraft.entryNature,
                      },
                      ledgers,
                      groups,
                      entityFramework: entityFormat,
                    });
                    setVoucherDraft((prev) => ({
                      ...prev,
                      entryNature: derived.entryNature,
                      supportingDocRef: prev.supportingDocRef || derived.supportingDocRef,
                      applicableStandard: derived.applicableStandard,
                      gstTreatment: derived.gstTreatment,
                      tdsTcsImplication: derived.tdsTcsImplication,
                      taxDeductibility: derived.taxDeductibility,
                      financialImpactNote: derived.financialStatementImpact,
                      treatmentExplanation: derived.treatmentExplanation,
                    }));
                  }}
                  className="px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-bold cursor-pointer"
                >
                  Auto-Derive Accounting Treatment
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={voucherDraft.supportingDocRef}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, supportingDocRef: e.target.value })}
                  placeholder="Supporting Doc Ref (Invoice / Bank Advice / Working Paper)"
                  className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  value={voucherDraft.applicableStandard}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, applicableStandard: e.target.value })}
                  placeholder="Applicable Standard (e.g., AS-10 / Ind AS 115 / AS-2)"
                  className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  value={voucherDraft.gstTreatment}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, gstTreatment: e.target.value })}
                  placeholder="GST Treatment (Output / ITC 2B / RCM / Exempt)"
                  className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <input
                  value={voucherDraft.tdsTcsImplication}
                  onChange={(e) => setVoucherDraft({ ...voucherDraft, tdsTcsImplication: e.target.value })}
                  placeholder="TDS / TCS Implication (e.g., 194J / 194C / Challan 281)"
                  className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <input
                value={voucherDraft.taxDeductibility}
                onChange={(e) => setVoucherDraft({ ...voucherDraft, taxDeductibility: e.target.value })}
                placeholder="Tax Deductibility (Sec 37 / 40A(3) >10k Cash / 43B(h) MSME / CapEx u/s 32)"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalVoucherOpen(false);
                  setEditingVoucherId(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] cursor-pointer">
                {editingVoucherId ? 'Update Voucher' : 'Post Voucher'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE / EDIT LEDGER */}
      {modalLedgerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveLedger} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-lg w-full p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold">
                {editingLedgerId ? 'Update Ledger Account & Opening Balance' : 'Create Ledger Account'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalLedgerOpen(false);
                  setEditingLedgerId(null);
                }}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Ledger Name *</label>
              <input
                required
                value={newLedger.name || ''}
                onChange={(e) => setNewLedger({ ...newLedger, name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Nature</label>
                <select
                  value={newLedger.nature}
                  onChange={(e) => setNewLedger({ ...newLedger, nature: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Asset">Asset</option>
                  <option value="Liability">Liability</option>
                  <option value="Equity">Equity</option>
                  <option value="Income">Income</option>
                  <option value="Expense">Expense</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Opening Balance</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newLedger.openingBalance || 0}
                  onChange={(e) => setNewLedger({ ...newLedger, openingBalance: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Dr / Cr</label>
                <select
                  value={newLedger.openingType || 'Dr'}
                  onChange={(e) => setNewLedger({ ...newLedger, openingType: e.target.value as 'Dr' | 'Cr' })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold"
                >
                  <option value="Dr">Dr (Debit)</option>
                  <option value="Cr">Cr (Credit)</option>
                </select>
              </div>
            </div>
            {groups.length > 0 && (
              <div>
                <label className="block font-semibold mb-1">Schedule III Group</label>
                <select
                  value={newLedger.groupId || ''}
                  onChange={(e) => {
                    const g = groups.find((x) => x.id === e.target.value);
                    setNewLedger({
                      ...newLedger,
                      groupId: e.target.value,
                      nature: g ? g.nature : newLedger.nature,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">-- Match by Nature --</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.scheduleIIIHead})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Party GSTIN (Optional)</label>
                <input
                  value={newLedger.gstin || ''}
                  onChange={(e) => setNewLedger({ ...newLedger, gstin: e.target.value.toUpperCase() })}
                  placeholder="27AAAAA0000A1Z5"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Party PAN (Optional)</label>
                <input
                  value={newLedger.pan || ''}
                  onChange={(e) => setNewLedger({ ...newLedger, pan: e.target.value.toUpperCase() })}
                  placeholder="AAAAA0000A"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(newLedger.isBankLedger)}
                  onChange={(e) => setNewLedger({ ...newLedger, isBankLedger: e.target.checked })}
                />
                <span>Bank / Cash Account</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(newLedger.isMsmeSupplier)}
                  onChange={(e) => setNewLedger({ ...newLedger, isMsmeSupplier: e.target.checked })}
                />
                <span>Track as MSME 43B(h) Supplier</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalLedgerOpen(false);
                  setEditingLedgerId(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                {editingLedgerId ? 'Update Ledger' : 'Save Ledger'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: COST CENTRE */}
      {modalCostCentreOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateCostCentre} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-sm w-full p-5 space-y-3 text-xs shadow-2xl">
            <h3 className="text-sm font-bold">Add Cost / Profit Centre</h3>
            <input required placeholder="Branch / Project / Department Name" value={newCostCentre.name} onChange={(e) => setNewCostCentre({ ...newCostCentre, name: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
            <select value={newCostCentre.category} onChange={(e) => setNewCostCentre({ ...newCostCentre, category: e.target.value as any })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="Branch">Branch</option>
              <option value="Project">Project</option>
              <option value="Department">Department</option>
              <option value="Location">Location</option>
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalCostCentreOpen(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold">Add</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: LEGACY ENTRY */}
      {legacyModalEntry && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 space-y-3 text-xs shadow-2xl">
            <h3 className="text-sm font-bold">Legacy Recon Entry</h3>
            <input placeholder="Bank Name" value={legacyModalEntry.bankName} onChange={(e) => setLegacyModalEntry({ ...legacyModalEntry, bankName: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
            <input placeholder="Particulars" value={legacyModalEntry.particulars} onChange={(e) => setLegacyModalEntry({ ...legacyModalEntry, particulars: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" placeholder="Books Amount" value={legacyModalEntry.booksAmount} onChange={(e) => setLegacyModalEntry({ ...legacyModalEntry, booksAmount: Number(e.target.value) })} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              <input type="number" placeholder="Bank Amount" value={legacyModalEntry.bankAmount} onChange={(e) => setLegacyModalEntry({ ...legacyModalEntry, bankAmount: Number(e.target.value) })} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLegacyModalEntry(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const exists = (state.accountingEntries || []).some((x) => x.id === legacyModalEntry.id);
                  if (exists) onUpdateEntry(legacyModalEntry);
                  else onAddEntry(legacyModalEntry);
                  setLegacyModalEntry(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
