import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  AccountAggregatorConsentRecord,
  AccountingVoucher,
  AppState,
  BankAccountRecord,
  BankCategory,
  BankImportStagingBatch,
  BankStatementLine,
  PortalDiagnosticLog,
} from '../types';
import { fmtD, money, todayISO, uid } from '../utils/tds';
import { BankStatementUploadMetadata } from '../types';
import {
  autoMatchBankWithVouchers,
  parseBankStatementArrayBuffer,
} from '../utils/accountingEngine';
import {
  applyBankStatementUploadMode,
  extractBankStatementFromPdfStages,
  parseBankStatementBufferUnified,
} from '../utils/enterpriseAccountingEngine';
import { BankReconciliationCentre } from './accounting/BankReconciliationCentre';
import {
  ACCOUNT_AGGREGATOR_FIPS,
  INDIAN_BANK_DIRECTORY,
  IndianBankSpec,
  classifyTransactionModeAndCategory,
  detectBankFromStatementText,
  findBankSpec,
  validateBankStatementIntegrity,
} from '../utils/indianBankDirectory';
import { assertSafeHttpsUrl, maskLoginIdentifier } from '../utils/govPortalDirectory';
import { aiExtractBankStatement } from '../utils/sync';
import { validateIfsc } from '../utils/validationEngine';
import { useUiFeedback } from './UiFeedback';
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import { determineGoverningTaxAct } from '../utils/statutoryTaxEngine';
import { getAuraCardProps } from '../utils/aura3d';
import { SmartSuiteDropzone } from './shared/SmartSuiteDropzone';
import {
  archiveSuiteFileToVault,
  bytesToBase64Chunked,
  unpackSuiteFiles,
  UploadQueueRow,
} from '../utils/suiteUploadKit';
import { registerRecognizedUploadIntoState } from '../utils/documentRepositoryEngine';
import {
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Link2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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

interface BankingSuiteWorkspaceProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onMutateBanking: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onOpenAccountingSuite?: () => void;
}

function maskAccountNumber(acc: string, show: boolean): string {
  if (show || !acc || acc.length <= 4) return acc;
  return `${'•'.repeat(Math.max(4, acc.length - 4))}${acc.slice(-4)}`;
}

function resolveMatchTier(line: BankStatementLine): 'Matched' | 'Partially Matched' | 'Unmatched' {
  if (line.matchTier) return line.matchTier;
  if (line.reconStatus === 'Matched (Exact)' || line.reconStatus === 'Manual Match' || line.reconStatus === 'Bank Charge Posted') {
    return 'Matched';
  }
  if (line.reconStatus === 'Matched (Fuzzy)') {
    return 'Partially Matched';
  }
  return 'Unmatched';
}

export const BankingSuiteWorkspace: React.FC<BankingSuiteWorkspaceProps> = ({
  state,
  activeTab,
  onChangeTab,
  onMutateBanking,
  onOpenAccountingSuite,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const activeClient =
    state.ui.client || state.clients?.[0]?.code || state.deductors?.[0]?.code || '';
  const activeFy = state.ui.fy;
  const currentUser = state.appUsers?.[0]?.name || 'Principal Partner';

  const accounts = useMemo(
    () => (state.bankAccounts || []).filter((a) => !activeClient || a.code === activeClient),
    [state.bankAccounts, activeClient]
  );

  const [selectedBankId, setSelectedBankId] = useState<string>(accounts[0]?.id || '');
  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === selectedBankId)) {
      setSelectedBankId(accounts[0].id);
    } else if (accounts.length === 0 && selectedBankId) {
      setSelectedBankId('');
    }
  }, [accounts, selectedBankId]);

  const activeBank = useMemo(
    () => accounts.find((a) => a.id === selectedBankId) || accounts[0] || null,
    [accounts, selectedBankId]
  );

  const lines = useMemo(
    () =>
      (state.bankStatementLines || []).filter(
        (l) =>
          l.fy === activeFy &&
          (!activeClient || l.code === activeClient) &&
          (!activeBank || l.bankAccountId === activeBank.id)
      ),
    [state.bankStatementLines, activeFy, activeClient, activeBank]
  );

  const clientVouchers = useMemo(
    () =>
      (state.accountingVouchers || []).filter(
        (v) => v.status !== 'Cancelled' && v.fy === activeFy && (!activeClient || v.code === activeClient)
      ),
    [state.accountingVouchers, activeFy, activeClient]
  );

  const ledgers = useMemo(
    () => (state.ledgerAccounts || []).filter((l) => !activeClient || l.code === activeClient),
    [state.ledgerAccounts, activeClient]
  );

  const customBanks = state.customBanks || [];

  const allBankDirectory = useMemo<IndianBankSpec[]>(() => {
    const customSpecs: IndianBankSpec[] = customBanks.map((cb) => ({
      id: cb.id,
      bankName: cb.bankName,
      shortCode: cb.bankName.slice(0, 8).toUpperCase(),
      category: cb.category,
      retailUrl: assertSafeHttpsUrl(cb.retailUrl || '') || 'https://www.rbi.org.in/',
      corporateUrl: assertSafeHttpsUrl(cb.corporateUrl || '') || 'https://www.rbi.org.in/',
      ifscPrefixes: [],
      statementFormats: ['PDF', 'CSV', 'Excel (.xls/.xlsx)'],
      retailDownloadGuide: [cb.notes || 'Download periodic CSV/Excel/PDF statement from bank netbanking.'],
      corporateDownloadGuide: [cb.notes || 'Download corporate account statement in Excel/CSV/PDF format.'],
    }));
    return [...INDIAN_BANK_DIRECTORY, ...customSpecs];
  }, [customBanks]);

  const [showMaskedAccounts, setShowMaskedAccounts] = useState(false);
  const [modalAddAccount, setModalAddAccount] = useState(false);
  const [modalAddCustomBank, setModalAddCustomBank] = useState(false);
  const [bankDirSearch, setBankDirSearch] = useState('');
  const [bankDirCategory, setBankDirCategory] = useState<'All' | BankCategory>('All');
  const [showAllDirectoryBanks, setShowAllDirectoryBanks] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [bankUploadQueue, setBankUploadQueue] = useState<UploadQueueRow[]>([]);
  const [detectedBanner, setDetectedBanner] = useState<{
    fileName: string;
    detectedBankName: string | null;
    detectedIfsc: string | null;
    detectedPeriod: string | null;
    passwordHint?: string;
    stageUsed?: string;
    uploadMeta?: BankStatementUploadMetadata;
    totalRows?: number;
    totalDebit?: number;
    totalCredit?: number;
    closingBalance?: number;
    autoCreatedBankName?: string;
  } | null>(null);
  const [brsFilter, setBrsFilter] = useState<'all' | 'reconciled' | 'partial' | 'unmatched'>('all');
  const [uploadMode, setUploadMode] = useState<'New' | 'Replace Existing' | 'Merge'>('New');
  const [stagingPage, setStagingPage] = useState(1);
  const [stagingSearch, setStagingSearch] = useState('');
  const [pendingPdfUnlock, setPendingPdfUnlock] = useState<{
    file: File;
    errorMessage?: string;
  } | null>(null);
  const [pdfPasswordInput, setPdfPasswordInput] = useState('');

  const [newAcc, setNewAcc] = useState<Partial<BankAccountRecord>>({
    accountHolderName: '',
    bankName: INDIAN_BANK_DIRECTORY[0].bankName,
    bankCategory: 'Public Sector',
    branchName: '',
    branchAddress: '',
    accountNumber: '',
    accountType: 'Current',
    ifscCode: '',
    customerId: '',
    bankingChannel: 'Corporate',
    portalUrl: INDIAN_BANK_DIRECTORY[0].corporateUrl,
    authorizedSignatory: '',
    statementFrequency: 'Monthly',
    assignedAccountant: currentUser,
    openingBalance: 0,
    openingBalanceDate: `${activeFy.slice(0, 4)}-04-01`,
  });

  const [newCustomBank, setNewCustomBank] = useState<{
    bankName: string;
    category: BankCategory;
    retailUrl: string;
    corporateUrl: string;
    notes: string;
  }>({
    bankName: '',
    category: 'Foreign & Custom',
    retailUrl: 'https://',
    corporateUrl: 'https://',
    notes: '',
  });

  const [aaForm, setAaForm] = useState<{
    fipId: string;
    accountId: string;
    purpose: string;
    frequencyUnit: AccountAggregatorConsentRecord['frequencyUnit'];
    fetchRangeMonths: number;
    dataLifeDays: number;
  }>({
    fipId: ACCOUNT_AGGREGATOR_FIPS[0].fipId,
    accountId: '',
    purpose: 'Tax Audit & Automated Bank Reconciliation (CA Practice)',
    frequencyUnit: 'MONTHLY',
    fetchRangeMonths: 12,
    dataLifeDays: 180,
  });

  const filteredDirectory = useMemo(() => {
    const q = bankDirSearch.trim().toLowerCase();
    return allBankDirectory.filter((b) => {
      if (bankDirCategory !== 'All' && b.category !== bankDirCategory) return false;
      if (!q) return true;
      return (
        b.bankName.toLowerCase().includes(q) ||
        b.shortCode.toLowerCase().includes(q) ||
        b.ifscPrefixes.some((p) => p.toLowerCase().includes(q)) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [allBankDirectory, bankDirSearch, bankDirCategory]);

  const stats = useMemo(() => {
    const valid = lines.filter((l) => l.reviewStatus !== 'Rejected');
    const pendingReview = valid.filter((l) => l.reviewStatus === 'Pending Review').length;
    const matched = valid.filter((l) => resolveMatchTier(l) === 'Matched').length;
    const partial = valid.filter((l) => resolveMatchTier(l) === 'Partially Matched').length;
    const unmatched = valid.filter((l) => resolveMatchTier(l) === 'Unmatched').length;
    const totalCredits = valid.reduce((s, l) => s + (l.credit || 0), 0);
    const totalDebits = valid.reduce((s, l) => s + (l.debit || 0), 0);
    const bankCharges = valid
      .filter((l) => (l.suggestedCategory || '').includes('Bank Charges'))
      .reduce((s, l) => s + (l.debit || 0), 0);
    const closingBankBal =
      (activeBank?.openingBalance || 0) + totalCredits - totalDebits;

    const modeDistribution = new Map<string, number>();
    valid.forEach((l) => {
      const m = classifyTransactionModeAndCategory(l.narration, l.debit, l.credit).mode;
      modeDistribution.set(m, (modeDistribution.get(m) || 0) + 1);
    });

    return {
      total: valid.length,
      pendingReview,
      matched,
      partial,
      unmatched,
      totalCredits,
      totalDebits,
      bankCharges,
      closingBankBal,
      modeSummary: Array.from(modeDistribution.entries()).map(([mode, count]) => ({ mode, count })),
    };
  }, [lines, activeBank]);

  const integrityReport = useMemo(
    () =>
      validateBankStatementIntegrity(
        lines.filter((l) => l.reviewStatus !== 'Rejected'),
        activeBank?.openingBalance
      ),
    [lines, activeBank]
  );

  const clientAaConsents = useMemo(
    () =>
      (state.aaConsents || []).filter((c) => !activeClient || c.clientCode === activeClient),
    [state.aaConsents, activeClient]
  );

  const bankPortalAuditLogs = useMemo(
    () =>
      (state.portalLogs || []).filter(
        (l) =>
          (!activeClient || !l.clientCode || l.clientCode === activeClient) &&
          (l.portalId?.startsWith('bank:') || l.portal.toLowerCase().includes('bank'))
      ),
    [state.portalLogs, activeClient]
  );

  const openPrefilledAddAccount = (spec: IndianBankSpec) => {
    setNewAcc((prev) => ({
      ...prev,
      bankName: spec.bankName,
      bankCategory: spec.category,
      ifscCode: spec.ifscPrefixes[0] ? `${spec.ifscPrefixes[0]}0` : '',
      portalUrl: prev.bankingChannel === 'Retail' ? spec.retailUrl : spec.corporateUrl,
    }));
    setModalAddAccount(true);
  };

  const handleSaveBankAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient) {
      notify('Select or create a client first', 'warning');
      return;
    }
    const ifscRes = validateIfsc(newAcc.ifscCode || '', true);
    if (!ifscRes.valid) {
      notify('Invalid IFSC Code', 'error', ifscRes.message);
      return;
    }
    if (!newAcc.accountNumber || newAcc.accountNumber.trim().length < 6) {
      notify('Enter a valid Bank Account Number (minimum 6 digits)', 'error');
      return;
    }
    const matchedSpec = findBankSpec(newAcc.bankName, newAcc.ifscCode, customBanks);
    const channel = newAcc.bankingChannel || 'Corporate';
    const resolvedPortalUrl =
      assertSafeHttpsUrl(newAcc.portalUrl || '') ||
      (matchedSpec
        ? channel === 'Retail'
          ? matchedSpec.retailUrl
          : matchedSpec.corporateUrl
        : '');

    const bankLedger = ledgers.find((l) => l.isBankLedger);
    const created: BankAccountRecord = {
      id: `bnk-${uid()}`,
      code: activeClient,
      accountHolderName: newAcc.accountHolderName?.trim() || activeClient,
      bankName: newAcc.bankName || INDIAN_BANK_DIRECTORY[0].bankName,
      bankCategory: newAcc.bankCategory || matchedSpec?.category || 'Foreign & Custom',
      branchName: newAcc.branchName?.trim() || 'Main Branch',
      branchAddress: newAcc.branchAddress?.trim() || '',
      accountNumber: newAcc.accountNumber.trim(),
      accountType: newAcc.accountType || 'Current',
      ifscCode: (newAcc.ifscCode || '').toUpperCase().trim(),
      customerId: newAcc.customerId?.trim() || '',
      bankingChannel: channel,
      portalUrl: resolvedPortalUrl || undefined,
      authorizedSignatory: newAcc.authorizedSignatory?.trim() || '',
      statementFrequency: newAcc.statementFrequency || 'Monthly',
      assignedAccountant: newAcc.assignedAccountant?.trim() || currentUser,
      openingBalance: Number(newAcc.openingBalance || 0),
      openingBalanceDate: newAcc.openingBalanceDate || todayISO(),
      linkedLedgerId: bankLedger?.id,
      active: true,
    };

    onMutateBanking(
      (prev) => ({ ...prev, bankAccounts: [created, ...(prev.bankAccounts || [])] }),
      `Registered ${created.bankName} (${created.ifscCode}, ${channel}) for ${activeClient}`
    );
    setSelectedBankId(created.id);
    setModalAddAccount(false);
    setNewAcc({
      accountHolderName: '',
      bankName: INDIAN_BANK_DIRECTORY[0].bankName,
      bankCategory: 'Public Sector',
      branchName: '',
      branchAddress: '',
      accountNumber: '',
      accountType: 'Current',
      ifscCode: '',
      customerId: '',
      bankingChannel: 'Corporate',
      portalUrl: INDIAN_BANK_DIRECTORY[0].corporateUrl,
      authorizedSignatory: '',
      statementFrequency: 'Monthly',
      assignedAccountant: currentUser,
      openingBalance: 0,
      openingBalanceDate: `${activeFy.slice(0, 4)}-04-01`,
    });
    notify('Bank Account Registered', 'success', `${created.bankName} (${created.ifscCode})`);
  };

  const handleSaveCustomBank = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCustomBank.bankName.trim();
    if (!name) {
      notify('Enter a Bank Name', 'error');
      return;
    }
    const retailSafe = assertSafeHttpsUrl(newCustomBank.retailUrl);
    const corpSafe = assertSafeHttpsUrl(newCustomBank.corporateUrl);
    if (!retailSafe && !corpSafe) {
      notify('Provide at least one valid HTTPS portal URL (https://...)', 'error');
      return;
    }
    const entry = {
      id: `cbnk-${uid()}`,
      bankName: name,
      category: newCustomBank.category,
      retailUrl: retailSafe || undefined,
      corporateUrl: corpSafe || undefined,
      notes: newCustomBank.notes.trim() || undefined,
    };
    onMutateBanking(
      (prev) => ({
        ...prev,
        customBanks: [entry, ...(prev.customBanks || [])],
      }),
      `Added custom bank "${name}" to Indian Bank Directory`
    );
    setModalAddCustomBank(false);
    setNewCustomBank({
      bankName: '',
      category: 'Foreign & Custom',
      retailUrl: 'https://',
      corporateUrl: 'https://',
      notes: '',
    });
    notify('Custom Bank Added to Directory', 'success', name);
  };

  const handleLogBankPortalLaunch = (account: BankAccountRecord, channel: 'Retail' | 'Corporate', url: string) => {
    const entry: PortalDiagnosticLog = {
      id: `plog-${uid()}`,
      timestamp: new Date().toISOString(),
      portal: `${account.bankName} (${channel})`,
      portalId: `bank:${account.id}`,
      clientCode: activeClient,
      actor: currentUser,
      action: 'Portal Launch',
      url,
      status: 'Launched',
      message: `Opened ${channel} NetBanking for A/c ${maskAccountNumber(account.accountNumber, false)}`,
    };
    onMutateBanking(
      (prev) => ({
        ...prev,
        portalLogs: [entry, ...(prev.portalLogs || [])].slice(0, 200),
      }),
      `Opened official ${account.bankName} ${channel} portal for ${activeClient}`
    );
  };

  const createAutoBankRecord = (
    detectedBankName?: string | null,
    detectedIfsc?: string | null,
    fileName?: string
  ): BankAccountRecord => {
    const cleanBank =
      detectedBankName ||
      fileName?.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 36) ||
      'Primary Bank Account';
    return {
      id: `bank-${uid()}`,
      code: activeClient || state.clients?.[0]?.code || 'CL001',
      accountHolderName:
        state.clients?.find((c) => c.code === activeClient)?.name || activeClient || 'Client Entity',
      bankName: cleanBank,
      bankCategory: 'Private Sector',
      branchName: 'Main Branch',
      accountNumber: `AC-${(activeClient || '01').slice(0, 8)}-01`,
      accountType: 'Current',
      ifscCode: detectedIfsc || '',
      bankingChannel: 'Corporate',
      active: true,
      openingBalance: 0,
      openingBalanceDate: `${activeFy.slice(0, 4)}-04-01`,
      lastImportDate: todayISO(),
    };
  };

  const handleCsvExcelUpload = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      let sampleText = '';
      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt') || lower.endsWith('.ofx') || lower.endsWith('.mt940') || lower.endsWith('.sta')) {
        sampleText = new TextDecoder('utf-8', { fatal: false }).decode(buffer.slice(0, 6000));
      } else {
        const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
        sampleText = wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\n').slice(0, 6000);
      }
      const detection = detectBankFromStatementText(`${file.name}\n${sampleText}`, customBanks);

      let autoCreatedBank: BankAccountRecord | null = null;
      const targetBank =
        activeBank ||
        (autoCreatedBank = createAutoBankRecord(
          detection.detectedBankName,
          detection.detectedIfsc,
          file.name
        ));

      const targetClientCode = activeClient || targetBank.code;
      const batchId = `bat-${uid()}`;
      const clientRules = (state.clientLedgerMappingRules || []).filter((r) => r.code === targetClientCode);
      const parsed = parseBankStatementBufferUnified({
        buffer,
        fileName: file.name,
        clientCode: targetClientCode,
        fy: activeFy,
        bankAccountId: targetBank.id,
        batchId,
        existingLines: state.bankStatementLines || [],
        clientRules,
      });

      let enrichedLines = parsed.lines;
      let dupCount = parsed.duplicatesDetected;
      let sourceMethod: BankImportStagingBatch['sourceMethod'] = parsed.sourceMethod;

      if (enrichedLines.length === 0) {
        // Backward-compatible spreadsheet fallback
        const fallback = parseBankStatementArrayBuffer({
          buffer,
          clientCode: targetClientCode,
          fy: activeFy,
          bankAccountId: targetBank.id,
          batchId,
          existingLines: state.bankStatementLines || [],
        });
        enrichedLines = fallback.lines.map((ln) => ({ ...ln, originalNarration: ln.originalNarration || ln.narration }));
        dupCount = fallback.duplicatesDetected;
      }

      if (enrichedLines.length === 0) {
        notify('No transaction rows detected in file', 'warning');
        return;
      }

      const modeRes = applyBankStatementUploadMode({
        mode: uploadMode,
        newLines: enrichedLines,
        existingLines: state.bankStatementLines || [],
        bankAccountId: targetBank.id,
        fy: activeFy,
        clientCode: targetClientCode,
      });

      const uploadMeta: BankStatementUploadMetadata = {
        ...parsed.metadata,
        uploadMode,
        bankName: parsed.metadata.bankName !== 'Unknown / Custom Bank' ? parsed.metadata.bankName : targetBank.bankName,
        uploadedBy: currentUser,
      };

      setDetectedBanner({
        fileName: file.name,
        ...detection,
        stageUsed: `${parsed.metadata.fileFormat} · Mode: ${uploadMode}`,
        uploadMeta,
        totalRows: enrichedLines.length,
        totalDebit: uploadMeta.totalDebits,
        totalCredit: uploadMeta.totalCredits,
        closingBalance: uploadMeta.closingBalance,
        autoCreatedBankName: autoCreatedBank ? autoCreatedBank.bankName : undefined,
      });

      const batch: BankImportStagingBatch = {
        id: batchId,
        timestamp: new Date().toISOString(),
        code: targetClientCode,
        fy: activeFy,
        bankAccountId: targetBank.id,
        fileName: file.name,
        sourceMethod,
        uploadMode,
        totalLines: modeRes.addedCount,
        duplicatesDetected: dupCount,
        status: 'Staged for Review',
        notes: `${modeRes.addedCount} rows (${uploadMode}) · ${modeRes.skippedDuplicateCount} skipped/dup · ${
          uploadMeta.balanceEquationValid ? 'Balance math verified' : `Delta variance ₹${uploadMeta.balanceVariance}`
        }`,
      };

      if (autoCreatedBank) {
        setSelectedBankId(autoCreatedBank.id);
      }

      setStagingPage(1);
      onMutateBanking(
        (prev) => ({
          ...prev,
          bankStatementLines: modeRes.mergedAllLines,
          bankImportBatches: [batch, ...(prev.bankImportBatches || [])],
          bankUploadMetas: [uploadMeta, ...(prev.bankUploadMetas || [])],
          bankAccounts: autoCreatedBank
            ? [autoCreatedBank, ...(prev.bankAccounts || [])]
            : (prev.bankAccounts || []).map((b) =>
                b.id === targetBank.id ? { ...b, lastImportDate: todayISO() } : b
              ),
        }),
        `Staged ${modeRes.addedCount} statement lines (${uploadMode}) from ${file.name}`
      );
      notify('Statement Staged for Human Review', 'success', batch.notes);
      onChangeTab('import');
    } catch (err: any) {
      notify('Statement Parse Failed', 'error', err?.message || 'Unable to parse spreadsheet/statement');
    }
  };

  const handleAiPdfImageUpload = async (file: File, password?: string) => {
    setAiBusy(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const isPdf = file.name.toLowerCase().endsWith('.pdf');
      const targetBankPre = activeBank || createAutoBankRecord(undefined, undefined, file.name);
      const targetClientCode = activeClient || targetBankPre.code;
      const clientRules = (state.clientLedgerMappingRules || []).filter((r) => r.code === targetClientCode);
      const batchId = `aibat-${uid()}`;

      if (isPdf) {
        const pdfResult = await extractBankStatementFromPdfStages({
          buffer: arrayBuf,
          fileName: file.name,
          clientCode: targetClientCode,
          fy: activeFy,
          bankAccountId: targetBankPre.id,
          batchId,
          existingLines: state.bankStatementLines || [],
          clientRules,
          password,
          onStageBOcrFallback: async () => {
            const base64Data = bytesToBase64Chunked(bytes);
            const res = await aiExtractBankStatement({
              base64Data,
              mimeType: 'application/pdf',
              bankName: targetBankPre.bankName || 'Indian Bank Statement',
            });
            if (!res.success || !res.transactions) {
              throw new Error(res.error || 'Gemini Vision OCR extraction failed.');
            }
            return {
              lines: res.transactions.map((t) => ({
                txnDate: t.txnDate || todayISO(),
                narration: t.narration || '',
                referenceNo: t.referenceNo || '',
                debit: Number(t.debit || 0),
                credit: Number(t.credit || 0),
                closingBalance: Number(t.closingBalance || 0),
              })),
            };
          },
        });

        if (pdfResult.status === 'password_required' || pdfResult.status === 'incorrect_password') {
          setPendingPdfUnlock({
            file,
            errorMessage: pdfResult.errorMessage,
          });
          notify('PDF Password Required', 'warning', pdfResult.errorMessage || 'Enter password to unlock PDF.');
          return { ok: false, error: pdfResult.errorMessage, rowsCount: 0 };
        }

        if (pdfResult.status !== 'ok' || pdfResult.lines.length === 0) {
          notify('PDF Extraction Notice', 'error', pdfResult.errorMessage || 'No transactions found in PDF.');
          return { ok: false, error: pdfResult.errorMessage || 'No transactions found', rowsCount: 0 };
        }

        setPendingPdfUnlock(null);
        setPdfPasswordInput('');

        const detection = detectBankFromStatementText(
          `${file.name} ${pdfResult.metadata?.bankName || ''} ${pdfResult.lines.slice(0, 6).map((l) => l.narration).join(' ')}`,
          customBanks
        );

        let autoCreatedBank: BankAccountRecord | null = null;
        const targetBank =
          activeBank ||
          (autoCreatedBank = {
            ...targetBankPre,
            bankName: detection.detectedBankName || pdfResult.metadata?.bankName || targetBankPre.bankName,
            ifscCode: detection.detectedIfsc || pdfResult.metadata?.ifscCode || targetBankPre.ifscCode,
          });

        const fixedLines = pdfResult.lines.map((l) => ({ ...l, bankAccountId: targetBank.id }));
        const modeRes = applyBankStatementUploadMode({
          mode: uploadMode,
          newLines: fixedLines,
          existingLines: state.bankStatementLines || [],
          bankAccountId: targetBank.id,
          fy: activeFy,
          clientCode: targetClientCode,
        });

        const uploadMeta: BankStatementUploadMetadata = {
          ...(pdfResult.metadata as BankStatementUploadMetadata),
          bankAccountId: targetBank.id,
          uploadMode,
          uploadedBy: currentUser,
        };

        setDetectedBanner({
          fileName: file.name,
          ...detection,
          stageUsed: `${pdfResult.stageUsed} · ${pdfResult.pageCount} page(s) · Mode: ${uploadMode}`,
          uploadMeta,
          totalRows: modeRes.addedCount,
          totalDebit: uploadMeta.totalDebits,
          totalCredit: uploadMeta.totalCredits,
          closingBalance: uploadMeta.closingBalance,
          autoCreatedBankName: autoCreatedBank ? autoCreatedBank.bankName : undefined,
        });

        const batch: BankImportStagingBatch = {
          id: batchId,
          timestamp: new Date().toISOString(),
          code: targetClientCode,
          fy: activeFy,
          bankAccountId: targetBank.id,
          fileName: file.name,
          sourceMethod:
            pdfResult.stageUsed === 'Stage A (PDF.js Native Text)'
              ? 'PDF.js Native Text'
              : 'Gemini AI PDF/Image OCR',
          uploadMode,
          totalLines: modeRes.addedCount,
          duplicatesDetected: pdfResult.duplicatesDetected,
          status: 'Staged for Review',
          notes: `${pdfResult.stageUsed} extracted ${modeRes.addedCount} line(s) across ${pdfResult.pageCount} page(s)`,
        };

        if (autoCreatedBank) setSelectedBankId(autoCreatedBank.id);
        setStagingPage(1);

        onMutateBanking(
          (prev) => ({
            ...prev,
            bankStatementLines: modeRes.mergedAllLines,
            bankImportBatches: [batch, ...(prev.bankImportBatches || [])],
            bankUploadMetas: [uploadMeta, ...(prev.bankUploadMetas || [])],
            bankAccounts: autoCreatedBank
              ? [autoCreatedBank, ...(prev.bankAccounts || [])]
              : (prev.bankAccounts || []).map((b) =>
                  b.id === targetBank.id ? { ...b, lastImportDate: todayISO() } : b
                ),
          }),
          `Extracted ${modeRes.addedCount} bank lines from ${file.name} via ${pdfResult.stageUsed}`
        );
        notify('PDF Statement Extracted', 'success', batch.notes);
        onChangeTab('import');
        return { ok: true, rowsCount: modeRes.addedCount };
      }

      // Image OCR path
      const base64Data = bytesToBase64Chunked(bytes);
      const mimeType = file.type || 'image/png';
      const res = await aiExtractBankStatement({
        base64Data,
        mimeType,
        bankName: activeBank?.bankName || 'Indian Bank Statement',
      });

      if (!res.success || !res.transactions) {
        const errText = res.error || 'Ensure GEMINI_API_KEY is configured for image OCR.';
        notify('Image OCR Extraction Notice', 'error', errText);
        return { ok: false, error: errText, rowsCount: 0 };
      }

      const detection = detectBankFromStatementText(
        `${file.name} ${res.summary || ''} ${res.transactions.map((t) => t.narration).slice(0, 6).join(' ')}`,
        customBanks
      );
      let autoCreatedBank: BankAccountRecord | null = null;
      const targetBank =
        activeBank ||
        (autoCreatedBank = createAutoBankRecord(detection.detectedBankName, detection.detectedIfsc, file.name));

      const staged: BankStatementLine[] = res.transactions.map((tx) => {
        const debitVal = Number(tx.debit || 0);
        const creditVal = Number(tx.credit || 0);
        const orig = tx.narration || '';
        const cls = classifyTransactionModeAndCategory(orig, debitVal, creditVal);
        return {
          id: `bsl-ai-${uid()}`,
          code: targetClientCode,
          fy: activeFy,
          bankAccountId: targetBank.id,
          batchId,
          txnDate: tx.txnDate || todayISO(),
          narration: orig,
          originalNarration: orig,
          aiInterpretation: `${cls.mode} · ${cls.category}`,
          referenceNo: tx.referenceNo || '',
          debit: debitVal,
          credit: creditVal,
          closingBalance: Number(tx.closingBalance || 0),
          suggestedLedger: tx.suggestedLedger || cls.suggestedLedger,
          suggestedCategory: tx.suggestedCategory || `${cls.mode} · ${cls.category}`,
          aiConfidence: tx.confidence ?? cls.confidence,
          classificationStatus: (tx.confidence ?? cls.confidence) >= 0.9 ? 'Automatically Classified – High Confidence' : 'Suggested – Review Required',
          reviewStatus: 'Pending Review',
          reconStatus: 'Unmatched',
          reconStatus14: 'Unmatched (Bank Only)',
          remarks: 'Extracted via Vision OCR — Review before posting',
        };
      });

      const modeRes = applyBankStatementUploadMode({
        mode: uploadMode,
        newLines: staged,
        existingLines: state.bankStatementLines || [],
        bankAccountId: targetBank.id,
        fy: activeFy,
        clientCode: targetClientCode,
      });

      if (autoCreatedBank) setSelectedBankId(autoCreatedBank.id);
      setStagingPage(1);

      const batch: BankImportStagingBatch = {
        id: batchId,
        timestamp: new Date().toISOString(),
        code: targetClientCode,
        fy: activeFy,
        bankAccountId: targetBank.id,
        fileName: file.name,
        sourceMethod: 'Gemini AI PDF/Image OCR',
        uploadMode,
        totalLines: modeRes.addedCount,
        duplicatesDetected: modeRes.skippedDuplicateCount,
        status: 'Staged for Review',
        notes: res.summary || `OCR extracted ${modeRes.addedCount} transactions`,
      };

      onMutateBanking(
        (prev) => ({
          ...prev,
          bankStatementLines: modeRes.mergedAllLines,
          bankImportBatches: [batch, ...(prev.bankImportBatches || [])],
          bankAccounts: autoCreatedBank
            ? [autoCreatedBank, ...(prev.bankAccounts || [])]
            : (prev.bankAccounts || []).map((b) =>
                b.id === targetBank.id ? { ...b, lastImportDate: todayISO() } : b
              ),
        }),
        `Extracted ${modeRes.addedCount} bank lines from image ${file.name}`
      );
      notify('Image OCR Extraction Staged', 'success', `${modeRes.addedCount} rows staged.`);
      onChangeTab('import');
      return { ok: true, rowsCount: modeRes.addedCount };
    } catch (err: any) {
      const errMsg = err?.message || 'Unexpected upload error';
      notify('AI Bank Statement Import Failed', 'error', errMsg);
      return { ok: false, error: errMsg, rowsCount: 0 };
    } finally {
      setAiBusy(false);
    }
  };

  const updateBankQueueRow = (id: string, patch: Partial<UploadQueueRow>) => {
    setBankUploadQueue((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleDropOrSelectFiles = async (fileList: FileList | File[] | null) => {
    const raw = fileList ? Array.from(fileList) : [];
    if (raw.length === 0) return;

    const { items, skipped } = await unpackSuiteFiles(raw, {
      allowedExtensions: [
        'csv', 'tsv', 'txt', 'xls', 'xlsx', 'xlsm', 'ods',
        'ofx', 'qfx', 'mt940', 'sta', '940',
        'pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff',
      ],
      unpackZip: true,
    });

    const skipRows: UploadQueueRow[] = skipped.map((s) => ({
      id: `bnk-skip-${uid()}`,
      fileName: s.fileName,
      sizeBytes: 0,
      stage: 'error',
      stageLabel: 'Skipped',
      detail: s.reason,
      vaultStatus: 'skipped',
    }));
    for (const s of skipped) {
      notify(`Skipped ${s.fileName}`, 'warning', s.reason);
    }
    if (items.length === 0) {
      if (skipRows.length > 0) setBankUploadQueue((prev) => [...skipRows, ...prev].slice(0, 40));
      return;
    }

    const queueRows: UploadQueueRow[] = items.map((it, idx) => ({
      id: `bnk-q-${Date.now()}-${idx}-${uid()}`,
      fileName: it.originalFileName,
      sizeBytes: it.sizeBytes,
      archivedFromZip: it.archivedFromZip,
      stage: 'queued',
      stageLabel: 'Queued',
    }));
    setBankUploadQueue([...queueRows, ...skipRows]);
    setAiBusy(true);

    try {
      const structuredExts = new Set(['csv', 'tsv', 'txt', 'xls', 'xlsx', 'xlsm', 'ods', 'ofx', 'qfx', 'mt940', 'sta', '940']);
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const rowId = queueRows[i].id;
        updateBankQueueRow(rowId, { stage: 'vaulting', stageLabel: 'Archiving to Vault...' });

        const vaultRes = await archiveSuiteFileToVault({
          item,
          suite: 'Banking',
          clientCode: activeClient || state.clients?.[0]?.code || 'GENERAL',
          fy: activeFy,
        });

        updateBankQueueRow(rowId, {
          stage: 'parsing',
          stageLabel: 'Extracting Statement...',
          vaultFileId: vaultRes.meta?.fileId,
          vaultStatus: vaultRes.ok ? 'stored' : 'failed',
        });

        if (structuredExts.has(item.extension)) {
          await handleCsvExcelUpload(item.file);
          updateBankQueueRow(rowId, {
            stage: 'done',
            stageLabel: 'Staged',
            detail: `Parsed natively (${uploadMode})`,
            vaultFileId: vaultRes.meta?.fileId,
            vaultStatus: vaultRes.ok ? 'stored' : 'failed',
          });
        } else {
          const ocrRes = await handleAiPdfImageUpload(item.file);
          updateBankQueueRow(rowId, {
            stage: ocrRes?.ok ? 'done' : 'error',
            stageLabel: ocrRes?.ok ? 'Staged' : 'Action Needed',
            detail: ocrRes?.ok
              ? `${ocrRes.rowsCount} transaction(s) staged`
              : ocrRes?.error || 'PDF/Image extraction failed',
            vaultFileId: vaultRes.meta?.fileId,
            vaultStatus: vaultRes.ok ? 'stored' : 'failed',
          });
        }

        const operatorUser = state.appUsers?.[0];
        onMutateBanking((prev) =>
          registerRecognizedUploadIntoState(prev, {
            fileName: item.originalFileName,
            mimeType: item.mimeType || 'application/octet-stream',
            bytes: item.bytes,
            sha256Hash: item.sha256Hash,
            serverFileId: vaultRes.meta?.fileId,
            originSuiteId: 'banking',
            sourceUploader: 'Banking Statement Uploader',
            clientCodeHint: activeClient && activeClient !== 'GENERAL' ? activeClient : undefined,
            fyHint: activeFy,
            actorName: currentUser,
            actorUserId: operatorUser?.id,
            hints: {
              ifsc: activeBank?.ifscCode || undefined,
            },
            remarks: `Bank Statement (${activeBank?.bankName || item.originalFileName.split('.').pop()?.toUpperCase() || 'FILE'})`,
          }).nextState
        );
      }
    } finally {
      setAiBusy(false);
    }
  };

  const handleUpdateLine = (lineId: string, patch: Partial<BankStatementLine>) => {
    onMutateBanking((prev) => ({
      ...prev,
      bankStatementLines: (prev.bankStatementLines || []).map((l) =>
        l.id === lineId ? { ...l, ...patch } : l
      ),
    }));
  };

  const handlePostApprovedToVouchers = async () => {
    if (!activeBank) return;
    const ready = lines.filter((l) => l.reviewStatus === 'Approved');
    if (ready.length === 0) {
      notify('Approve at least one staged transaction line before posting vouchers', 'warning');
      return;
    }
    const ok = await confirmAction({
      title: `Post ${ready.length} Approved Bank Line(s) to Accounting Books?`,
      message: `This creates balanced Receipt/Payment/Bank Charges vouchers for ${activeBank.bankName} and marks those bank lines as Reconciled.`,
      confirmLabel: 'Create & Post Vouchers',
    });
    if (!ok) return;

    const bankLedger = ledgers.find((l) => l.id === activeBank.linkedLedgerId || l.isBankLedger);
    const bankLedgerId = bankLedger?.id || 'Main Current Bank Account';
    const bankLedgerName = bankLedger?.name || `${activeBank.bankName} Account`;

    const createdVouchers: AccountingVoucher[] = [];
    const postedLineToVoucher = new Map<string, string>();

    ready.forEach((ln) => {
      const amount = ln.credit > 0 ? ln.credit : ln.debit;
      if (amount <= 0) return;
      const isReceipt = ln.credit > 0;
      const counterName = ln.suggestedLedger || (isReceipt ? 'Sundry Debtors Control' : 'Sundry Creditors Control');
      const counterLedger = ledgers.find((l) => l.name === counterName);
      const counterId = counterLedger?.id || counterName;
      const vId = `vch-bnk-${uid()}`;
      const vType: AccountingVoucher['voucherType'] =
        (ln.suggestedCategory || '').includes('Bank Charges')
          ? 'Bank Charges'
          : isReceipt
          ? 'Receipt'
          : 'Payment';

      createdVouchers.push({
        id: vId,
        code: activeClient,
        fy: activeFy,
        voucherNo: `BNK-${ln.txnDate.replace(/-/g, '')}-${createdVouchers.length + 1}`,
        voucherType: vType,
        voucherDate: ln.txnDate,
        referenceNo: ln.referenceNo,
        narration: ln.narration || `${vType} via ${activeBank.bankName}`,
        lines: [
          {
            id: `l1-${uid()}`,
            ledgerId: isReceipt ? bankLedgerId : counterId,
            ledgerName: isReceipt ? bankLedgerName : counterName,
            drCr: 'Dr',
            amount,
          },
          {
            id: `l2-${uid()}`,
            ledgerId: isReceipt ? counterId : bankLedgerId,
            ledgerName: isReceipt ? counterName : bankLedgerName,
            drCr: 'Cr',
            amount,
          },
        ],
        totalDebit: amount,
        totalCredit: amount,
        status: 'Approved',
        sourceBankLineId: ln.id,
        createdBy: `${currentUser} (Bank Approval)`,
        createdAt: new Date().toISOString(),
      });
      postedLineToVoucher.set(ln.id, vId);
    });

    onMutateBanking(
      (prev) => ({
        ...prev,
        accountingVouchers: [...createdVouchers, ...(prev.accountingVouchers || [])],
        bankStatementLines: (prev.bankStatementLines || []).map((l) =>
          postedLineToVoucher.has(l.id)
            ? {
                ...l,
                reviewStatus: 'Posted to Books',
                reconStatus: (l.suggestedCategory || '').includes('Bank Charges')
                  ? 'Bank Charge Posted'
                  : 'Matched (Exact)',
                matchTier: 'Matched',
                matchedVoucherId: postedLineToVoucher.get(l.id),
              }
            : l
        ),
        bankAccounts: (prev.bankAccounts || []).map((b) =>
          b.id === activeBank.id ? { ...b, lastReconDate: todayISO() } : b
        ),
      }),
      `Posted ${createdVouchers.length} balanced accounting vouchers from approved bank statement lines`
    );
    notify('Posted to Accounting Books', 'success', `${createdVouchers.length} balanced vouchers created & reconciled.`);
  };

  const handleRunAutoBrs = () => {
    if (!activeBank) {
      notify('Select a Bank Account to run BRS Auto-Match', 'warning');
      return;
    }
    const result = autoMatchBankWithVouchers({
      bankLines: state.bankStatementLines || [],
      vouchers: state.accountingVouchers || [],
      bankAccount: activeBank,
    });
    onMutateBanking(
      (prev) => ({
        ...prev,
        bankStatementLines: result.updatedLines.map((l) => ({
          ...l,
          matchTier: resolveMatchTier(l),
        })),
        bankAccounts: (prev.bankAccounts || []).map((b) =>
          b.id === activeBank.id ? { ...b, lastReconDate: todayISO() } : b
        ),
      }),
      `BRS Auto-Match completed for ${activeBank.bankName}: ${result.matchedCount} matched, ${result.unmatchedCount} unmatched`
    );
    notify(
      'BRS Auto-Match Completed',
      'success',
      `Matched: ${result.matchedCount} · Unreconciled: ${result.unmatchedCount}`
    );
  };

  const handleCreateAaConsent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClient) {
      notify('Select a client first', 'warning');
      return;
    }
    const fip = ACCOUNT_AGGREGATOR_FIPS.find((f) => f.fipId === aaForm.fipId) || ACCOUNT_AGGREGATOR_FIPS[0];
    const linkedAcc = accounts.find((a) => a.id === aaForm.accountId);
    const now = new Date();
    const expiry = new Date(now.getTime() + aaForm.dataLifeDays * 24 * 60 * 60 * 1000);
    const record: AccountAggregatorConsentRecord = {
      id: `aa-${uid()}`,
      clientCode: activeClient,
      fipId: fip.fipId,
      fipName: fip.fipName,
      accountId: linkedAcc?.id,
      maskedAccount: linkedAcc ? maskAccountNumber(linkedAcc.accountNumber, false) : undefined,
      purpose: aaForm.purpose.trim() || 'Statutory BRS & Tax Audit',
      consentHandle: `AA-TM-${uid().toUpperCase()}`,
      consentStatus: 'Requested',
      grantedAt: now.toISOString(),
      expiresAt: expiry.toISOString(),
      frequencyUnit: aaForm.frequencyUnit,
      fetchRangeMonths: aaForm.fetchRangeMonths,
      dataLifeDays: aaForm.dataLifeDays,
    };
    onMutateBanking(
      (prev) => ({
        ...prev,
        aaConsents: [record, ...(prev.aaConsents || [])],
      }),
      `Initiated RBI Account Aggregator consent ${record.consentHandle} for ${fip.fipName}`
    );
    notify('AA Consent Handle Created', 'success', `${record.consentHandle} · Approve on AA app to activate.`);
  };

  const handleAaStatusChange = (
    consentId: string,
    status: AccountAggregatorConsentRecord['consentStatus']
  ) => {
    onMutateBanking(
      (prev) => ({
        ...prev,
        aaConsents: (prev.aaConsents || []).map((c) =>
          c.id === consentId
            ? {
                ...c,
                consentStatus: status,
                revokedAt: status === 'Revoked' ? new Date().toISOString() : c.revokedAt,
              }
            : c
        ),
      }),
      `Updated RBI AA consent ${consentId} -> ${status}`
    );
    notify(`AA Consent set to ${status}`, 'info');
  };

  const handleExportBrsCsv = () => {
    const headers = ['Date', 'Reference', 'Narration', 'Mode', 'Debit', 'Credit', 'Closing Balance', 'Review Status', 'BRS Status', 'Suggested Ledger'];
    const csvRows = [
      headers.join(','),
      ...lines.map((l) => {
        const cls = classifyTransactionModeAndCategory(l.narration, l.debit, l.credit);
        return [
          l.txnDate,
          `"${(l.referenceNo || '').replace(/"/g, '""')}"`,
          `"${(l.narration || '').replace(/"/g, '""')}"`,
          cls.mode,
          l.debit,
          l.credit,
          l.closingBalance,
          l.reviewStatus,
          l.reconStatus,
          `"${(l.suggestedLedger || '').replace(/"/g, '""')}"`,
        ].join(',');
      }),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BRS_Report_${activeClient || 'All'}_${activeFy}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('BRS CSV Exported', 'success');
  };

  const handleExportBrsExcel = () => {
    const summaryRows = [
      { Metric: 'Client Code', Value: activeClient || 'All' },
      { Metric: 'Financial Year', Value: activeFy },
      { Metric: 'Bank Account', Value: activeBank ? `${activeBank.bankName} (${maskAccountNumber(activeBank.accountNumber, false)})` : 'All Accounts' },
      { Metric: 'IFSC Code', Value: activeBank?.ifscCode || '—' },
      { Metric: 'Opening Balance (INR)', Value: activeBank?.openingBalance || 0 },
      { Metric: 'Total Deposits / Credits (INR)', Value: stats.totalCredits },
      { Metric: 'Total Withdrawals / Debits (INR)', Value: stats.totalDebits },
      { Metric: 'Computed Closing Balance (INR)', Value: stats.closingBankBal },
      { Metric: 'Unreconciled Transactions', Value: stats.unmatched },
    ];
    const txnRows = lines.map((l) => ({
      Date: l.txnDate,
      Reference: l.referenceNo || '',
      Narration: l.narration,
      Mode: classifyTransactionModeAndCategory(l.narration, l.debit, l.credit).mode,
      Debit: l.debit,
      Credit: l.credit,
      Closing_Balance: l.closingBalance,
      Suggested_Ledger: l.suggestedLedger || '',
      Review_Status: l.reviewStatus,
      BRS_Match_Status: l.reconStatus,
      Match_Tier: resolveMatchTier(l),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'BRS_Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txnRows), 'Statement_Lines');
    XLSX.writeFile(wb, `BRS_Statement_${activeClient || 'All'}_${activeFy}.xlsx`);
    notify('Formal BRS Excel (.xlsx) Downloaded', 'success');
  };

  const handleExportBrsPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(14);
    doc.text('BANK RECONCILIATION STATEMENT (BRS)', 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Client: ${activeClient || 'All'}   |   FY: ${activeFy}   |   Generated: ${todayISO()}`,
      14,
      25
    );
    if (activeBank) {
      doc.text(
        `Bank: ${activeBank.bankName} (${activeBank.ifscCode})   |   A/c: ${maskAccountNumber(activeBank.accountNumber, false)}`,
        14,
        31
      );
    }
    doc.line(14, 35, 196, 35);
    const rows: Array<[string, string]> = [
      ['Opening Balance', money(activeBank?.openingBalance || 0)],
      ['Add: Total Bank Deposits / Credits', money(stats.totalCredits)],
      ['Less: Total Bank Withdrawals / Debits', money(stats.totalDebits)],
      ['Closing Balance (Computed)', money(stats.closingBankBal)],
      ['Statement Balance Math Status', integrityReport.openingPlusDeltaMatchesClosing ? 'Balanced & Verified' : `Mismatch ₹${integrityReport.balanceMismatchAmount}`],
      ['Reconciled Items', `${stats.matched}`],
      ['Partially Matched Items', `${stats.partial}`],
      ['Unreconciled Items', `${stats.unmatched}`],
    ];
    let y = 44;
    rows.forEach(([k, v]) => {
      doc.text(k, 16, y);
      doc.text(v, 194, y, { align: 'right' });
      y += 7;
    });
    const unreconciled = lines.filter((l) => l.reviewStatus !== 'Rejected' && resolveMatchTier(l) !== 'Matched').slice(0, 22);
    if (unreconciled.length > 0) {
      y += 6;
      doc.setFontSize(11);
      doc.text('Unreconciled / Pending Schedule (Top Items)', 14, y);
      y += 6;
      doc.setFontSize(8.5);
      unreconciled.forEach((l) => {
        if (y > 275) return;
        const amt = l.credit > 0 ? `+${money(l.credit)}` : `-${money(l.debit)}`;
        doc.text(`${l.txnDate}  |  ${l.narration.slice(0, 48)}`, 14, y);
        doc.text(amt, 194, y, { align: 'right' });
        y += 5.5;
      });
    }
    doc.save(`BRS_Formal_${activeClient || 'All'}_${activeFy}.pdf`);
    notify('Formal BRS PDF Downloaded', 'success');
  };

  const resolution = useMemo(
    () =>
      determineGoverningTaxAct({
        fy: activeFy,
        yearMode: state.ui.yearMode || 'fy',
        ty: state.ui.ty,
      }),
    [activeFy, state.ui.yearMode, state.ui.ty]
  );

  const taxReconSummary = useMemo(() => {
    const valid = lines.filter((l) => l.reviewStatus !== 'Rejected');
    const taxTaggedLines = valid
      .map((l) => {
        const text = `${l.narration} ${l.suggestedLedger || ''} ${l.suggestedCategory || ''}`.toLowerCase();
        let tag: 'Interest Income' | 'Direct Tax Challan (280/281)' | 'GST PMT-06' | 'IT Refund' | null = null;
        if (text.includes('interest') && l.credit > 0) {
          tag = 'Interest Income';
        } else if ((text.includes('refund') || text.includes('cpc')) && l.credit > 0) {
          tag = 'IT Refund';
        } else if (
          (text.includes('280') || text.includes('281') || text.includes('tds') || text.includes('advance tax') || text.includes('income tax') || text.includes('oltas')) &&
          l.debit > 0
        ) {
          tag = 'Direct Tax Challan (280/281)';
        } else if ((text.includes('gst') || text.includes('pmt-06') || text.includes('cpin')) && l.debit > 0) {
          tag = 'GST PMT-06';
        }
        return tag ? { ...l, tag } : null;
      })
      .filter((x): x is BankStatementLine & { tag: 'Interest Income' | 'Direct Tax Challan (280/281)' | 'GST PMT-06' | 'IT Refund' } => x !== null);

    const bankInterestCr = taxTaggedLines.filter((x) => x.tag === 'Interest Income').reduce((s, x) => s + x.credit, 0);
    const bankDirectTaxDr = taxTaggedLines.filter((x) => x.tag === 'Direct Tax Challan (280/281)').reduce((s, x) => s + x.debit, 0);
    const bankGstDr = taxTaggedLines.filter((x) => x.tag === 'GST PMT-06').reduce((s, x) => s + x.debit, 0);
    const bankRefundCr = taxTaggedLines.filter((x) => x.tag === 'IT Refund').reduce((s, x) => s + x.credit, 0);

    const challans280Amt = (state.itChallans280 || [])
      .filter((c) => c.fy === activeFy && (!activeClient || c.code === activeClient))
      .reduce((s, c) => s + (c.totalAmount || 0), 0);
    const gstChallansAmt = (state.gstChallans || [])
      .filter((c) => c.fy === activeFy && (!activeClient || c.code === activeClient))
      .reduce((s, c) => s + (c.totalAmount || 0), 0);

    return {
      taxTaggedLines,
      bankInterestCr,
      bankDirectTaxDr,
      bankGstDr,
      bankRefundCr,
      challans280Amt,
      gstChallansAmt,
    };
  }, [lines, state.itChallans280, state.gstChallans, activeFy, activeClient]);

  const handleExportTaxReconCsv = () => {
    const headers = ['Date', 'Tag', 'Narration', 'Ref', 'Debit', 'Credit', 'BRS Status'];
    const rows = [
      headers.join(','),
      ...taxReconSummary.taxTaggedLines.map((l) =>
        [
          l.txnDate,
          `"${l.tag}"`,
          `"${(l.narration || '').replace(/"/g, '""')}"`,
          `"${(l.referenceNo || '').replace(/"/g, '""')}"`,
          l.debit,
          l.credit,
          l.reconStatus,
        ].join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bank_Tax_Recon_${activeClient || 'All'}_${activeFy}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Bank Tax & Challan Recon CSV exported', 'success');
  };

  const tabs: Array<{ id: string; group?: string; label: string; badge?: number | string; icon: any }> = [
    { id: 'dashboard', group: 'Accounts & Access', label: 'Banking Overview', icon: LayoutDashboard },
    { id: 'accounts', group: 'Accounts & Access', label: 'Accounts & Directory', badge: accounts.length, icon: Landmark },
    { id: 'portal_access', group: 'Accounts & Access', label: 'Bank Portal Access', icon: Globe },
    {
      id: 'aa_integration',
      group: 'Accounts & Access',
      label: 'Account Aggregator',
      badge: clientAaConsents.filter((c) => c.consentStatus === 'Active').length,
      icon: KeyRound,
    },
    { id: 'import', group: 'Statements & Recon', label: 'Statement Import', icon: Upload },
    { id: 'brs', group: 'Statements & Recon', label: 'Smart BRS Engine', icon: RefreshCw },
    { id: 'reports', group: 'Statements & Recon', label: 'Formal BRS Reports', icon: FileSpreadsheet },
    { id: 'tax_recon', group: 'Statements & Recon', label: 'IT & Challan Recon', icon: Scale },
  ];

  return (
    <div className="aura-stage space-y-5">
      {/* Header Banner */}
      <div
        {...getAuraCardProps(2, -1)}
        className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
      >
        <div className="aura-card-content">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold text-cyan-700 dark:text-cyan-400">SUITE 5 · BANKING, STATEMENTS & RECONCILIATION</span>
            <span>·</span>
            <span>Client: <strong className="text-slate-800 dark:text-slate-100">{activeClient || 'All'}</strong></span>
            <span>·</span>
            <span>FY {activeFy}</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
            Indian Bank Directory, Portal Launch, RBI Account Aggregator &amp; Smart BRS
          </h2>
        </div>

        <div className="aura-card-content flex flex-wrap items-center gap-2">
          {accounts.length > 0 && (
            <select
              value={activeBank?.id || ''}
              onChange={(e) => setSelectedBankId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bankName} ({maskAccountNumber(a.accountNumber, false)})
                </option>
              ))}
            </select>
          )}
          {onOpenAccountingSuite && (
            <button
              type="button"
              onClick={onOpenAccountingSuite}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs font-semibold cursor-pointer"
            >
              Open Suite 4: Accounting
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalAddAccount(true)}
            className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326] flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Register Bank Account
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <SuiteSubTabStrip
        ariaLabel="Banking Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={tabs.map((t) => {
          const Icon = t.icon;
          return {
            id: t.id,
            group: t.group,
            label: t.label,
            badge: t.badge,
            icon: <Icon className="w-3.5 h-3.5" />,
          };
        })}
      />

      {/* TAB 1: DASHBOARD — Rich Forest Emerald (#16835B) & Soft Sage Green (#83C9A6) */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <SuiteKpiCard
              label="Cash / Bank Position"
              value={money(stats.closingBankBal)}
              sublabel={`${accounts.length} active account(s)`}
              accentColor="#16835B"
              icon={<Landmark className="w-4 h-4" />}
              onClick={() => onChangeTab('accounts')}
            />
            <SuiteKpiCard
              label="BRS Pending Review"
              value={stats.pendingReview}
              sublabel="Staged statement rows"
              accentColor="#B17A27"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={() => onChangeTab('import')}
            />
            <SuiteKpiCard
              label="Reconciled Txns"
              value={stats.matched}
              sublabel={`${stats.partial} partial match`}
              accentColor="#83C9A6"
              icon={<CheckCircle2 className="w-4 h-4" />}
              onClick={() => onChangeTab('brs')}
            />
            <SuiteKpiCard
              label="Unreconciled Items"
              value={stats.unmatched}
              sublabel="BRS action required"
              accentColor={stats.unmatched > 0 ? '#963D59' : '#16835B'}
              icon={<AlertTriangle className="w-4 h-4" />}
              onClick={() => onChangeTab('brs')}
            />
            <SuiteKpiCard
              label="Bank Charges"
              value={money(stats.bankCharges)}
              sublabel="Auto-classified"
              accentColor="#102B60"
              icon={<Scale className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SuiteSectionCard
              title={`BRS Matching Breakdown (FY ${activeFy})`}
              subtitle="Matched, Partially Matched & Unreconciled Statement Lines"
              accentColor="#16835B"
            >
              {stats.total === 0 ? (
                <div className="h-48 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-center text-xs text-slate-500">
                  Import a bank statement CSV/Excel/PDF to populate reconciliation progress.
                </div>
              ) : (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { stage: 'Matched', count: stats.matched },
                        { stage: 'Partial', count: stats.partial },
                        { stage: 'Pending Review', count: stats.pendingReview },
                        { stage: 'Unmatched', count: stats.unmatched },
                      ]}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="stage" tick={{ fontSize: 11, fontWeight: 600 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => [`${v} line(s)`, 'Statement Rows']} />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={32}>
                        <Cell fill="#16835B" />
                        <Cell fill="#83C9A6" />
                        <Cell fill="#B17A27" />
                        <Cell fill="#963D59" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SuiteSectionCard>

            <SuiteSectionCard
              title={`Cash Inflow vs Outflow (FY ${activeFy})`}
              subtitle="Verified Statement Credits (Receipts) vs Debits (Payments)"
              accentColor="#16835B"
            >
              {stats.totalCredits === 0 && stats.totalDebits === 0 ? (
                <div className="h-48 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-center text-xs text-slate-500">
                  No inflows or outflows recorded for the active bank account yet.
                </div>
              ) : (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { flow: 'Deposits / Credits', amount: Math.round(stats.totalCredits) },
                        { flow: 'Withdrawals / Debits', amount: Math.round(stats.totalDebits) },
                        { flow: 'Closing Balance', amount: Math.round(stats.closingBankBal) },
                      ]}
                      margin={{ top: 8, right: 12, left: 10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="flow" tick={{ fontSize: 11, fontWeight: 600 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => [money(Number(v) || 0), 'Amount (₹)']} />
                      <Bar dataKey="amount" radius={[4, 4, 0, 0]} barSize={36}>
                        <Cell fill="#16835B" />
                        <Cell fill="#963D59" />
                        <Cell fill="#102B60" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SuiteSectionCard>
          </div>

          <div className="aura-stage grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              {...getAuraCardProps(2, -2, 1.003)}
              className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 shadow-xs"
            >
              <div className="aura-card-content space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-cyan-700" />
                    <span>Bank Portal Access vs Data Integration</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Zero Password Storage</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  External Retail &amp; Corporate Bank Portals open safely via HTTPS in your browser for manual download, while automated feeds use passwordless RBI Account Aggregator consents or CSV/Excel/PDF import.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onChangeTab('portal_access')}
                    className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-semibold cursor-pointer"
                  >
                    Open Bank Portals
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab('aa_integration')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Manage RBI AA Consents
                  </button>
                </div>
              </div>
            </div>

            <div
              {...getAuraCardProps(2, -2, 1.003)}
              className="aura-suite-card backdrop-blur-md bg-white/95 dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 shadow-xs"
            >
              <div className="aura-card-content space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>Mathematical Statement Integrity</span>
                  </h3>
                  <span
                    className={`text-[11px] font-bold ${
                      integrityReport.openingPlusDeltaMatchesClosing
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {integrityReport.totalLines === 0
                      ? 'Awaiting Import'
                      : integrityReport.openingPlusDeltaMatchesClosing
                      ? 'Balanced ✓'
                      : `Variance ${money(integrityReport.balanceMismatchAmount)}`}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Verifies Opening + Credits - Debits = Closing Balance, flags duplicate lines ({integrityReport.duplicateLinesCount}), and detects chronological/running-balance sequence gaps ({integrityReport.sequenceWarnings.length} alert(s)).
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onChangeTab('import')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Import &amp; Verify Statements
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab('reports')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Download Excel / PDF BRS
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BANK ACCOUNTS & COMPLETE INDIAN BANK DIRECTORY */}
      {activeTab === 'accounts' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div>
                <h3 className="text-sm font-bold">Client Bank Accounts Master ({activeClient || 'All Clients'})</h3>
                <p className="text-xs text-slate-500">
                  Tracks masked account numbers, IFSC, Customer ID, Retail/Corporate NetBanking channel, signatory, frequency &amp; assigned CA accountant.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMaskedAccounts((s) => !s)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {showMaskedAccounts ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showMaskedAccounts ? 'Mask A/c Numbers' : 'Reveal A/c Numbers'}
                </button>
                <button
                  type="button"
                  onClick={() => setModalAddAccount(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
                >
                  + Register Bank Account
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                    <th className="p-3">Bank, Branch &amp; Channel</th>
                    <th className="p-3">Account Holder &amp; Signatory</th>
                    <th className="p-3">A/c No &amp; Customer ID</th>
                    <th className="p-3">IFSC</th>
                    <th className="p-3">Freq / Assigned Staff</th>
                    <th className="p-3">Import / Recon</th>
                    <th className="p-3 text-right">Opening Bal</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="p-3">
                        <div className="font-semibold">{a.bankName}</div>
                        <div className="text-[11px] text-slate-500">
                          {a.branchName} · {a.bankingChannel || 'Corporate'} ({a.bankCategory || 'Bank'})
                        </div>
                      </td>
                      <td className="p-3">
                        <div>{a.accountHolderName}</div>
                        {a.authorizedSignatory && (
                          <div className="text-[11px] text-slate-500">Sig: {a.authorizedSignatory}</div>
                        )}
                      </td>
                      <td className="p-3 font-mono tabular-nums">
                        <div>{maskAccountNumber(a.accountNumber, showMaskedAccounts)}</div>
                        {a.customerId && (
                          <div className="text-[11px] text-slate-500">
                            Cust ID: {showMaskedAccounts ? a.customerId : maskLoginIdentifier(a.customerId)}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono">{a.ifscCode}</td>
                      <td className="p-3">
                        <div>{a.statementFrequency || 'Monthly'}</div>
                        <div className="text-[11px] text-slate-500">{a.assignedAccountant || currentUser}</div>
                      </td>
                      <td className="p-3 text-[11px] font-mono tabular-nums text-slate-500">
                        <div>Imp: {a.lastImportDate ? fmtD(a.lastImportDate) : 'Pending'}</div>
                        <div>BRS: {a.lastReconDate ? fmtD(a.lastReconDate) : 'Pending'}</div>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold">
                        {money(a.openingBalance)}
                      </td>
                    </tr>
                  ))}
                  {accounts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-500">
                        No bank accounts registered yet for {activeClient || 'this client'}. Pick a bank from the Indian Bank Directory below or click + Register Bank Account.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* COMPLETE INDIAN BANK DIRECTORY BROWSER */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                  <span>Complete Indian Bank Directory ({allBankDirectory.length} Banks)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  All 12 Public Sector Banks, 19 Private Sector Banks, Small Finance, Payments &amp; Co-operative Banks with verified Retail/Corporate HTTPS URLs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAddCustomBank(true)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Custom / Regional Bank
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={bankDirSearch}
                  onChange={(e) => setBankDirSearch(e.target.value)}
                  placeholder="Search bank name, IFSC prefix (e.g. SBIN, HDFC, ICIC)..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Public Sector', 'Private Sector', 'Small Finance & Payments', 'Cooperative & RRB', 'Foreign & Custom'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setBankDirCategory(cat)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      bankDirCategory === cat
                        ? 'bg-[#0f2145] text-white border-[#0f2145]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {(showAllDirectoryBanks ? filteredDirectory : filteredDirectory.slice(0, 9)).map((bank) => {
                const safeRetail = assertSafeHttpsUrl(bank.retailUrl);
                const safeCorp = assertSafeHttpsUrl(bank.corporateUrl);
                return (
                  <div
                    key={bank.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-col justify-between gap-2 bg-slate-50/60 dark:bg-slate-950/30"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-xs text-slate-900 dark:text-slate-100">{bank.bankName}</div>
                        <span className="text-[10.5px] font-semibold text-slate-500 shrink-0">{bank.category}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        IFSC: {bank.ifscPrefixes.length > 0 ? bank.ifscPrefixes.join(', ') : 'Custom'} · {bank.statementFormats.slice(0, 3).join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                      <div className="flex items-center gap-2.5">
                        {safeRetail && (
                          <a
                            href={safeRetail}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#0f2145] dark:text-[#f5d061] hover:underline"
                          >
                            Retail <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {safeCorp && (
                          <a
                            href={safeCorp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-cyan-700 dark:text-cyan-400 hover:underline"
                          >
                            Corporate <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openPrefilledAddAccount(bank)}
                        className="px-2 py-1 rounded bg-[#0f2145] text-white font-semibold hover:bg-[#091326] cursor-pointer"
                      >
                        + Link Client A/c
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {filteredDirectory.length > 9 && (
              <div className="flex items-center justify-between pt-2 text-xs">
                <span className="text-slate-500 font-mono">
                  Showing {showAllDirectoryBanks ? filteredDirectory.length : Math.min(9, filteredDirectory.length)} of {filteredDirectory.length} banks
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllDirectoryBanks((p) => !p)}
                  className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {showAllDirectoryBanks ? 'Show Top 9' : `Show All ${filteredDirectory.length} Banks`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BANK PORTAL ACCESS (STRICTLY SEPARATED FROM DATA INTEGRATION) */}
      {activeTab === 'portal_access' && (
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3 text-xs">
            <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-900 dark:text-slate-100">Strict Banking Portal Security Policy:</strong>{' '}
              TaxMaster Pro opens verified official <span className="font-mono">https://</span> bank internet banking websites externally in your browser so authorized signatories can complete bank CAPTCHA, 2FA OTP, or hardware token authentication directly with the bank. Banking passwords, MPINs, OTPs, and transaction PINs are <strong>never requested or stored</strong>.
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {accounts.map((acc) => {
              const spec = findBankSpec(acc.bankName, acc.ifscCode, customBanks);
              const safeRetail = assertSafeHttpsUrl(spec?.retailUrl || acc.portalUrl || '');
              const safeCorp = assertSafeHttpsUrl(spec?.corporateUrl || acc.portalUrl || '');
              const primaryChannel = acc.bankingChannel || 'Corporate';
              const primaryGuide = primaryChannel === 'Retail' ? spec?.retailDownloadGuide : spec?.corporateDownloadGuide;
              return (
                <div
                  key={acc.id}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{acc.bankName}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        A/c {maskAccountNumber(acc.accountNumber, showMaskedAccounts)} · IFSC {acc.ifscCode} · {primaryChannel}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-400">
                      {acc.statementFrequency || 'Monthly'}
                    </span>
                  </div>

                  {acc.customerId && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs bg-slate-50/70 dark:bg-slate-950/30">
                      <div>
                        <span className="text-slate-500">Customer / Corporate ID: </span>
                        <span className="font-mono font-bold">{maskLoginIdentifier(acc.customerId)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(acc.customerId || '');
                          notify('Customer ID copied to clipboard', 'info');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Copy ID
                      </button>
                    </div>
                  )}

                  {primaryGuide && primaryGuide.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      <div className="font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                        {primaryChannel} Statement Export Navigation
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {primaryGuide.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {safeCorp && (
                      <a
                        href={safeCorp}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleLogBankPortalLaunch(acc, 'Corporate', safeCorp)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold hover:bg-[#091326]"
                      >
                        <span>Launch Corporate NetBanking</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {safeRetail && (
                      <a
                        href={safeRetail}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleLogBankPortalLaunch(acc, 'Retail', safeRetail)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span>Retail NetBanking</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
            {accounts.length === 0 && (
              <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                Register a client bank account in the Accounts tab to unlock one-click HTTPS NetBanking portal launch &amp; download instructions.
              </div>
            )}
          </div>

          {bankPortalAuditLogs.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Recent Bank Portal Access Audit Log
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Bank Portal</th>
                      <th className="py-2 pr-3">Staff Actor</th>
                      <th className="py-2">Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bankPortalAuditLogs.slice(0, 8).map((log) => (
                      <tr key={log.id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 pr-3 font-mono text-[11px]">{log.timestamp.slice(0, 16).replace('T', ' ')}</td>
                        <td className="py-2 pr-3 font-semibold">{log.portal}</td>
                        <td className="py-2 pr-3">{log.actor || currentUser}</td>
                        <td className="py-2 text-slate-500">{log.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: RBI ACCOUNT AGGREGATOR (AA) CONSENT LIFECYCLE */}
      {activeTab === 'aa_integration' && (
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3 text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-900 dark:text-slate-100">RBI Account Aggregator (AA) Passwordless Data Consent:</strong>{' '}
              Configure consent handles with Financial Information Providers (FIPs) under RBI ReBIT AA guidelines. Client consent expiry, frequency, pause, and revocation are tracked cleanly without any banking credentials or PINs.
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <form
              onSubmit={handleCreateAaConsent}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold">Request New RBI AA Consent</h3>
              <div>
                <label className="block font-semibold mb-1">Financial Information Provider (FIP)</label>
                <select
                  value={aaForm.fipId}
                  onChange={(e) => setAaForm({ ...aaForm, fipId: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {ACCOUNT_AGGREGATOR_FIPS.map((f) => (
                    <option key={f.fipId} value={f.fipId}>
                      {f.fipName} ({f.category})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Link Client Account (Optional)</label>
                <select
                  value={aaForm.accountId}
                  onChange={(e) => setAaForm({ ...aaForm, accountId: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">-- Any Client Account with FIP --</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.bankName} ({maskAccountNumber(a.accountNumber, false)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Statutory Purpose</label>
                <input
                  value={aaForm.purpose}
                  onChange={(e) => setAaForm({ ...aaForm, purpose: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Frequency</label>
                  <select
                    value={aaForm.frequencyUnit}
                    onChange={(e) => setAaForm({ ...aaForm, frequencyUnit: e.target.value as any })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="ONETIME">One-Time</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Range (Mo)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={aaForm.fetchRangeMonths}
                    onChange={(e) => setAaForm({ ...aaForm, fetchRangeMonths: Number(e.target.value) || 12 })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Life (Days)</label>
                  <input
                    type="number"
                    min={7}
                    max={365}
                    value={aaForm.dataLifeDays}
                    onChange={(e) => setAaForm({ ...aaForm, dataLifeDays: Number(e.target.value) || 180 })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[#0f2145] text-white font-bold hover:bg-[#091326] cursor-pointer"
              >
                Create AA Consent Handle
              </button>
            </form>

            <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <h3 className="text-sm font-bold">Client AA Consent Register ({clientAaConsents.length})</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                      <th className="p-2.5">Consent Handle &amp; FIP</th>
                      <th className="p-2.5">Purpose &amp; Terms</th>
                      <th className="p-2.5">Expiry</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Lifecycle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientAaConsents.map((c) => (
                      <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="p-2.5">
                          <div className="font-mono font-bold text-[11px]">{c.consentHandle}</div>
                          <div className="font-semibold">{c.fipName}</div>
                          {c.maskedAccount && <div className="text-[11px] text-slate-500">A/c {c.maskedAccount}</div>}
                        </td>
                        <td className="p-2.5">
                          <div>{c.purpose}</div>
                          <div className="text-[11px] text-slate-500">
                            {c.frequencyUnit} · {c.fetchRangeMonths}M lookback
                          </div>
                        </td>
                        <td className="p-2.5 font-mono text-[11px]">{c.expiresAt.slice(0, 10)}</td>
                        <td className="p-2.5 font-bold">
                          <span
                            className={
                              c.consentStatus === 'Active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : c.consentStatus === 'Revoked'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {c.consentStatus}
                          </span>
                        </td>
                        <td className="p-2.5 text-right space-x-1.5 whitespace-nowrap">
                          {c.consentStatus !== 'Active' && c.consentStatus !== 'Revoked' && (
                            <button
                              type="button"
                              onClick={() => handleAaStatusChange(c.id, 'Active')}
                              className="px-2 py-1 rounded border border-emerald-300 text-emerald-700 font-semibold cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                          {c.consentStatus === 'Active' && (
                            <button
                              type="button"
                              onClick={() => handleAaStatusChange(c.id, 'Paused')}
                              className="px-2 py-1 rounded border border-amber-300 text-amber-700 font-semibold cursor-pointer"
                            >
                              Pause
                            </button>
                          )}
                          {c.consentStatus !== 'Revoked' && (
                            <button
                              type="button"
                              onClick={() => handleAaStatusChange(c.id, 'Revoked')}
                              className="px-2 py-1 rounded border border-rose-300 text-rose-700 font-semibold cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {clientAaConsents.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-500">
                          No RBI Account Aggregator consents created for {activeClient || 'this client'} yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MULTI-FORMAT STATEMENT IMPORT, VALIDATION & PAGINATED HUMAN STAGING QUEUE */}
      {activeTab === 'import' && (() => {
        const filteredStaged = stagingSearch.trim()
          ? lines.filter((l) => {
              const q = stagingSearch.toLowerCase();
              return (
                (l.originalNarration || l.narration).toLowerCase().includes(q) ||
                (l.referenceNo || '').toLowerCase().includes(q) ||
                (l.suggestedLedger || '').toLowerCase().includes(q) ||
                l.txnDate.includes(q)
              );
            })
          : lines;
        const pageSize = 80;
        const totalStagingPages = Math.max(1, Math.ceil(filteredStaged.length / pageSize));
        const safeStagingPage = Math.min(stagingPage, totalStagingPages);
        const pagedStaged = filteredStaged.slice((safeStagingPage - 1) * pageSize, safeStagingPage * pageSize);

        return (
          <div className="space-y-4">
            {/* Upload Mode & Format Banner */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Statement Upload Mode &amp; Zero-Truncation Pipeline
                </div>
                <div className="text-[11px] text-slate-500">
                  Accepts PDF (Stage A native text + Stage B OCR), XLSX/XLS/XLSM/ODS (all sheets), CSV, TSV, TXT, OFX, MT940, Images &amp; ZIP.
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(['New', 'Replace Existing', 'Merge'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setUploadMode(m)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      uploadMode === m
                        ? 'bg-white dark:bg-slate-900 text-[#0f2145] dark:text-[#f5d061] shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Password-Protected PDF Volatile Unlock Prompt */}
            {pendingPdfUnlock && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400 dark:border-amber-600 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <Lock className="w-4 h-4" /> Encrypted PDF Unlock: {pendingPdfUnlock.file.name}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingPdfUnlock(null);
                      setPdfPasswordInput('');
                    }}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  {pendingPdfUnlock.errorMessage || 'Enter PDF password to decrypt statement in memory. Passwords are never saved to disk or database.'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={pdfPasswordInput}
                    onChange={(e) => setPdfPasswordInput(e.target.value)}
                    placeholder="Enter PDF password (e.g. PAN / DOB)..."
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-64"
                  />
                  <button
                    type="button"
                    disabled={!pdfPasswordInput || aiBusy}
                    onClick={() => void handleAiPdfImageUpload(pendingPdfUnlock.file, pdfPasswordInput)}
                    className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Unlock &amp; Extract PDF
                  </button>
                </div>
              </div>
            )}

            <SmartSuiteDropzone
              title="Universal High-Precision Bank Statement Uploader"
              description="Preserves raw bank narrations verbatim, stores AI interpretations separately, reads every worksheet & PDF page, checks running balance math line-by-line, and registers uploads in Central Document Repository."
              accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,.ods,.ofx,.qfx,.mt940,.sta,.940,.pdf,image/png,image/jpeg,image/webp,image/gif,image/bmp,image/tiff,.zip"
              multiple
              busy={aiBusy}
              buttonLabel="Select Statements / ZIP"
              scopeContext={`Client: ${activeClient || 'AUTO'} · Bank: ${activeBank?.bankName || 'Auto-Detect'} · Mode: ${uploadMode} · FY ${activeFy}`}
              supportedLabel="PDF (Native + OCR) · Excel (XLSX/XLS/XLSM/ODS) · CSV/TSV/TXT · OFX/MT940 · Images · ZIP"
              onFilesSelected={(files) => handleDropOrSelectFiles(files)}
              queueRows={bankUploadQueue}
              onClearQueue={() => setBankUploadQueue([])}
              secondaryActions={
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel / CSV / OFX / MT940
                    <input
                      type="file"
                      accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,.ods,.ofx,.qfx,.mt940,.sta,.940,.zip"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        void handleDropOrSelectFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${aiBusy ? 'opacity-60 pointer-events-none' : ''}`}>
                    <Bot className="w-3.5 h-3.5 text-indigo-700" /> {aiBusy ? 'Extracting...' : 'PDF / Scanned OCR'}
                    <input
                      type="file"
                      accept=".pdf,image/png,image/jpeg,image/webp,.zip"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        void handleDropOrSelectFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              }
            />

            {detectedBanner && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                <div className="text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      Extracted Analysis ({detectedBanner.fileName}):
                    </span>
                    <span>Bank: <strong>{detectedBanner.detectedBankName || activeBank?.bankName || 'Auto-Created Bank'}</strong></span>
                    {detectedBanner.detectedIfsc && <span className="font-mono">IFSC: <strong>{detectedBanner.detectedIfsc}</strong></span>}
                    {detectedBanner.stageUsed && <span className="text-slate-600 dark:text-slate-300">{detectedBanner.stageUsed}</span>}
                    {typeof detectedBanner.totalRows === 'number' && (
                      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300 font-bold">
                        {detectedBanner.totalRows} txn(s) · Dr {money(detectedBanner.totalDebit || 0)} · Cr {money(detectedBanner.totalCredit || 0)}
                      </span>
                    )}
                  </div>
                  {detectedBanner.uploadMeta && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      <span>Opening: {money(detectedBanner.uploadMeta.openingBalance)}</span>
                      <span>Closing: {money(detectedBanner.uploadMeta.closingBalance)}</span>
                      <span>Pages/Sheets: {detectedBanner.uploadMeta.pageOrSheetCount}</span>
                      <span className={detectedBanner.uploadMeta.balanceEquationValid ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
                        {detectedBanner.uploadMeta.balanceEquationValid
                          ? 'Opening + Credits - Debits = Closing Verified'
                          : `Balance Variance: ${money(detectedBanner.uploadMeta.balanceVariance)}`}
                      </span>
                    </div>
                  )}
                  {detectedBanner.autoCreatedBankName && (
                    <div className="text-emerald-700 dark:text-emerald-300 font-semibold">
                      Auto-created client bank account ledger: {detectedBanner.autoCreatedBankName}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Mathematical Statement Integrity Verification Bar */}
            {lines.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>Statement Mathematical &amp; Running-Balance Verification</span>
                  </div>
                  <div className="flex flex-wrap gap-3 font-mono tabular-nums">
                    <span>Computed Closing: <strong>{money(integrityReport.computedClosingBalance)}</strong></span>
                    <span>Statement Last Bal: <strong>{money(integrityReport.statementClosingBalance)}</strong></span>
                    <span className={integrityReport.openingPlusDeltaMatchesClosing ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                      {integrityReport.openingPlusDeltaMatchesClosing
                        ? 'Math Balanced'
                        : `Variance ${money(integrityReport.balanceMismatchAmount)}`}
                    </span>
                  </div>
                </div>
                {(integrityReport.duplicateLinesCount > 0 || integrityReport.sequenceWarnings.length > 0) && (
                  <div className="text-amber-700 dark:text-amber-400 space-y-0.5 pt-1">
                    {integrityReport.duplicateLinesCount > 0 && (
                      <div>{integrityReport.duplicateLinesCount} duplicate or overlapping statement line(s) flagged.</div>
                    )}
                    {integrityReport.sequenceWarnings.map((w, idx) => (
                      <div key={idx}>{w}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Paginated Staging Queue */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h4 className="text-sm font-bold">Human Review &amp; Classification Queue ({filteredStaged.length} Lines)</h4>
                  <p className="text-xs text-slate-500">Original narrations preserved untouched alongside separate AI interpretation and editable target ledgers.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={stagingSearch}
                    onChange={(e) => {
                      setStagingSearch(e.target.value);
                      setStagingPage(1);
                    }}
                    placeholder="Filter narration, ref, ledger..."
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-52"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const pendingIds = new Set(
                        lines.filter((l) => l.reviewStatus === 'Pending Review').map((l) => l.id)
                      );
                      if (pendingIds.size === 0) return;
                      onMutateBanking((prev) => ({
                        ...prev,
                        bankStatementLines: (prev.bankStatementLines || []).map((l) =>
                          pendingIds.has(l.id) ? { ...l, reviewStatus: 'Approved', classificationStatus: 'Manually Approved' } : l
                        ),
                      }));
                      notify(`Approved ${pendingIds.size} pending transaction(s)`, 'info');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Approve All Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePostApprovedToVouchers()}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Post Approved → Vouchers
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                      <th className="p-2.5">Date &amp; Source</th>
                      <th className="p-2.5">Original Bank Narration</th>
                      <th className="p-2.5">AI Interpretation</th>
                      <th className="p-2.5 text-right">Debit</th>
                      <th className="p-2.5 text-right">Credit</th>
                      <th className="p-2.5 text-right">Balance</th>
                      <th className="p-2.5">Target Ledger (Editable)</th>
                      <th className="p-2.5">Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedStaged.map((l) => {
                      const cls = classifyTransactionModeAndCategory(l.originalNarration || l.narration, l.debit, l.credit);
                      return (
                        <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="p-2.5 font-mono tabular-nums whitespace-nowrap">
                            <div>{fmtD(l.txnDate)}</div>
                            {(l.pageNumber || l.sheetName) && (
                              <div className="text-[10px] text-slate-400">
                                {l.pageNumber ? `Pg ${l.pageNumber}` : l.sheetName}
                                {l.rowNumber ? ` #${l.rowNumber}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 max-w-[240px]">
                            <div className="font-medium break-words">{l.originalNarration || l.narration}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {l.referenceNo ? `Ref: ${l.referenceNo}` : 'No Ref'}
                              {l.runningBalanceVariance && Math.abs(l.runningBalanceVariance) > 1.5 ? (
                                <span className="text-rose-600 ml-2">· Bal Var {money(l.runningBalanceVariance)}</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="p-2.5 max-w-[180px] text-[11px] text-slate-600 dark:text-slate-300">
                            <div>{l.aiInterpretation || `${cls.mode} · ${cls.category}`}</div>
                            <div className="text-[10px] text-slate-400">
                              {l.classificationStatus || 'Suggested – Review Required'}
                            </div>
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">{l.debit > 0 ? money(l.debit) : '—'}</td>
                          <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{l.credit > 0 ? money(l.credit) : '—'}</td>
                          <td className="p-2.5 text-right font-mono tabular-nums">{l.closingBalance ? money(l.closingBalance) : '—'}</td>
                          <td className="p-2.5">
                            <input
                              value={l.suggestedLedger || ''}
                              disabled={l.reviewStatus === 'Posted to Books'}
                              onChange={(e) => handleUpdateLine(l.id, { suggestedLedger: e.target.value })}
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs min-w-[150px]"
                            />
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            {l.reviewStatus === 'Posted to Books' ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">Posted</span>
                            ) : (
                              <select
                                value={l.reviewStatus}
                                onChange={(e) => handleUpdateLine(l.id, { reviewStatus: e.target.value as any })}
                                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                              >
                                <option value="Pending Review">Pending Review</option>
                                <option value="Approved">Approved</option>
                                <option value="Rejected">Rejected / Dup</option>
                              </select>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {pagedStaged.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-6 text-center text-slate-500">
                          Drop a CSV, Excel, OFX, MT940, TXT, PDF, Image, or ZIP bank statement above to extract all transactions without truncation.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {totalStagingPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <button
                    type="button"
                    disabled={safeStagingPage <= 1}
                    onClick={() => setStagingPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-mono tabular-nums">
                    Page {safeStagingPage} of {totalStagingPages} ({filteredStaged.length} total lines)
                  </span>
                  <button
                    type="button"
                    disabled={safeStagingPage >= totalStagingPages}
                    onClick={() => setStagingPage((p) => Math.min(totalStagingPages, p + 1))}
                    className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 6: ENTERPRISE LINE-ITEM BANK RECONCILIATION CENTRE */}
      {activeTab === 'brs' && (
        <div className="space-y-4">
          <BankReconciliationCentre
            state={state}
            activeClient={activeClient}
            activeFy={activeFy}
            activeBank={activeBank}
            currentUser={currentUser}
            ledgers={ledgers}
            clientVouchers={clientVouchers}
            onMutateState={onMutateBanking}
          />
        </div>
      )}

      {/* TAB 7: FORMAL BRS REPORTS (EXCEL, PDF, CSV, PRINT) */}
      {activeTab === 'reports' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="text-sm font-bold">Formal Bank Reconciliation Statement (BRS)</h3>
              <p className="text-xs text-slate-500">
                {activeBank ? `${activeBank.bankName} · A/c ${maskAccountNumber(activeBank.accountNumber, false)} · FY ${activeFy}` : 'All Accounts'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 no-print">
              <button
                type="button"
                onClick={handleExportBrsExcel}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Download Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={handleExportBrsPdf}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#091326] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download PDF (.pdf)
              </button>
              <button
                type="button"
                onClick={handleExportBrsCsv}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span>Opening Balance ({fmtD(activeBank?.openingBalanceDate || '')})</span>
              <span className="font-mono tabular-nums font-semibold">{money(activeBank?.openingBalance || 0)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span>Add: Total Bank Deposits / Credits</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{money(stats.totalCredits)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span>Less: Total Bank Withdrawals / Debits</span>
              <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">{money(stats.totalDebits)}</span>
            </div>
            <div className="flex justify-between py-2 font-bold text-sm bg-slate-50 dark:bg-slate-800/60 px-3 rounded-lg">
              <span>Closing Balance as per Bank Statement</span>
              <span className="font-mono tabular-nums">{money(stats.closingBankBal)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span>Balance Verification (Opening + Credits - Debits = Closing)</span>
              <span className={`font-semibold ${integrityReport.openingPlusDeltaMatchesClosing ? 'text-emerald-700' : 'text-rose-700'}`}>
                {integrityReport.openingPlusDeltaMatchesClosing ? 'Verified ✓' : `Mismatch ₹${integrityReport.balanceMismatchAmount}`}
              </span>
            </div>
            <div className="flex justify-between py-2 text-slate-600 dark:text-slate-400">
              <span>Reconciled / Partially Matched / Unreconciled</span>
              <span className="font-mono tabular-nums font-bold">
                {stats.matched} matched · {stats.partial} partial · {stats.unmatched} unmatched
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: INCOME TAX & CHALLAN RECONCILIATION */}
      {activeTab === 'tax_recon' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                  Bank Statement ↔ Direct Tax Challan 280/281, Interest &amp; GST Recon
                </h3>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-[#9a6b06] border border-amber-300 text-[10.5px] font-bold">
                  {resolution.governingAct === 'ACT_2025' ? 'IT Act 2025 + Rules 2026' : 'IT Act 1961 + Rules 1962'} ({resolution.yearLabel})
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cross-verifies savings/FD interest credits against AIS/26AS, OLTAS Challan 280/281 debits, and GST PMT-06 outflows.
              </p>
            </div>
            <div className="flex gap-2 no-print">
              <button
                type="button"
                onClick={handleExportTaxReconCsv}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Recon CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg bg-[#0f2145] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Bank Interest Credits</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {money(taxReconSummary.bankInterestCr)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {resolution.governingAct === 'ACT_2025' ? 'Cl. 92 OS / AIS Match' : 'Sec 56(2) / 80TTA / 26AS'}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Direct Tax Bank Debits</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0f2145] dark:text-[#f5d061] mt-1">
                {money(taxReconSummary.bankDirectTaxDr)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Logged Challan 280: {money(taxReconSummary.challans280Amt)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">GST PMT-06 Bank Debits</div>
              <div className="text-xl font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-400 mt-1">
                {money(taxReconSummary.bankGstDr)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Cash Ledger Register: {money(taxReconSummary.gstChallansAmt)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] font-semibold uppercase text-slate-500">IT Refund Credits</div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                {money(taxReconSummary.bankRefundCr)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Verify CPC Sec 244A interest</div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-left">
                  <th className="p-3">Date</th>
                  <th className="p-3">Statutory Tag</th>
                  <th className="p-3">Bank Narration &amp; UTR</th>
                  <th className="p-3 text-right">Debit (Outflow)</th>
                  <th className="p-3 text-right">Credit (Inflow)</th>
                  <th className="p-3">BRS Status</th>
                </tr>
              </thead>
              <tbody>
                {taxReconSummary.taxTaggedLines.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="p-3 font-mono tabular-nums whitespace-nowrap">{fmtD(l.txnDate)}</td>
                    <td className="p-3 font-bold text-[#0f2145] dark:text-[#f5d061]">{l.tag}</td>
                    <td className="p-3">
                      <div className="font-medium">{l.narration}</div>
                      <div className="text-[11px] text-slate-500">{l.referenceNo || 'No Ref'} · {l.suggestedLedger}</div>
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {l.debit > 0 ? money(l.debit) : '—'}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {l.credit > 0 ? money(l.credit) : '—'}
                    </td>
                    <td className="p-3 font-semibold">{l.reconStatus}</td>
                  </tr>
                ))}
                {taxReconSummary.taxTaggedLines.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-500">
                      No bank statement rows matching Interest, Challan 280/281, PMT-06, or IT Refund patterns for FY {activeFy}. Import statements to run cross-statute verification.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: REGISTER CLIENT BANK ACCOUNT */}
      {modalAddAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveBankAccount} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-2xl w-full p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold">Register Client Bank Account ({activeClient || 'Client'})</h3>
              <button type="button" onClick={() => setModalAddAccount(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Bank Name *</label>
                <select
                  value={newAcc.bankName}
                  onChange={(e) => {
                    const spec = findBankSpec(e.target.value, undefined, customBanks);
                    setNewAcc({
                      ...newAcc,
                      bankName: e.target.value,
                      bankCategory: spec?.category || newAcc.bankCategory,
                      portalUrl:
                        (newAcc.bankingChannel || 'Corporate') === 'Retail'
                          ? spec?.retailUrl || ''
                          : spec?.corporateUrl || '',
                    });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {allBankDirectory.map((b) => (
                    <option key={b.id} value={b.bankName}>
                      {b.bankName} ({b.category})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Banking Channel</label>
                <select
                  value={newAcc.bankingChannel || 'Corporate'}
                  onChange={(e) => {
                    const ch = e.target.value as 'Retail' | 'Corporate';
                    const spec = findBankSpec(newAcc.bankName, newAcc.ifscCode, customBanks);
                    setNewAcc({
                      ...newAcc,
                      bankingChannel: ch,
                      portalUrl: ch === 'Retail' ? spec?.retailUrl || newAcc.portalUrl : spec?.corporateUrl || newAcc.portalUrl,
                    });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Corporate">Corporate Internet Banking</option>
                  <option value="Retail">Retail / Personal NetBanking</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Holder Name *</label>
                <input
                  value={newAcc.accountHolderName || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, accountHolderName: e.target.value })}
                  placeholder={activeClient || 'Entity Legal Name'}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Customer / Corporate ID (Never Password)</label>
                <input
                  value={newAcc.customerId || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, customerId: e.target.value })}
                  placeholder="Optional Cust ID / Corp ID"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Number *</label>
                <input
                  required
                  value={newAcc.accountNumber || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, accountNumber: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">IFSC Code *</label>
                <input
                  required
                  maxLength={11}
                  placeholder="HDFC0001234"
                  value={newAcc.ifscCode || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, ifscCode: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Branch Name</label>
                <input
                  value={newAcc.branchName || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, branchName: e.target.value })}
                  placeholder="Nariman Point"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Branch Address</label>
                <input
                  value={newAcc.branchAddress || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, branchAddress: e.target.value })}
                  placeholder="City / State"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Type</label>
                <select
                  value={newAcc.accountType}
                  onChange={(e) => setNewAcc({ ...newAcc, accountType: e.target.value as any })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Current">Current</option>
                  <option value="Savings">Savings</option>
                  <option value="Overdraft / CC">Overdraft / CC</option>
                  <option value="Escrow">Escrow</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Opening Balance (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={newAcc.openingBalance || 0}
                  onChange={(e) => setNewAcc({ ...newAcc, openingBalance: Number(e.target.value) })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Authorized Signatory</label>
                <input
                  value={newAcc.authorizedSignatory || ''}
                  onChange={(e) => setNewAcc({ ...newAcc, authorizedSignatory: e.target.value })}
                  placeholder="Managing Director / Partner"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Statement Download Frequency</label>
                <select
                  value={newAcc.statementFrequency || 'Monthly'}
                  onChange={(e) => setNewAcc({ ...newAcc, statementFrequency: e.target.value as any })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Daily">Daily</option>
                  <option value="Weekly">Weekly</option>
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setModalAddAccount(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                Register Account
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD CUSTOM BANK */}
      {modalAddCustomBank && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCustomBank} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold">Add Custom / Co-operative / RRB Bank</h3>
              <button type="button" onClick={() => setModalAddCustomBank(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">Bank Name *</label>
              <input
                required
                value={newCustomBank.bankName}
                onChange={(e) => setNewCustomBank({ ...newCustomBank, bankName: e.target.value })}
                placeholder="e.g. Maharashtra Gramin Bank"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select
                value={newCustomBank.category}
                onChange={(e) => setNewCustomBank({ ...newCustomBank, category: e.target.value as BankCategory })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="Foreign & Custom">Custom / Foreign Bank</option>
                <option value="Cooperative & RRB">Co-operative / RRB</option>
                <option value="Small Finance & Payments">Small Finance / Payments</option>
                <option value="Private Sector">Private Sector</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Official Retail URL (HTTPS)</label>
              <input
                value={newCustomBank.retailUrl}
                onChange={(e) => setNewCustomBank({ ...newCustomBank, retailUrl: e.target.value })}
                placeholder="https://retail.bank.in/"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Official Corporate URL (HTTPS)</label>
              <input
                value={newCustomBank.corporateUrl}
                onChange={(e) => setNewCustomBank({ ...newCustomBank, corporateUrl: e.target.value })}
                placeholder="https://corporate.bank.in/"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Statement Download Notes</label>
              <input
                value={newCustomBank.notes}
                onChange={(e) => setNewCustomBank({ ...newCustomBank, notes: e.target.value })}
                placeholder="Export XLS/PDF from Statement Inquiry tab"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalAddCustomBank(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer">
                Add to Directory
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
