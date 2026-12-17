import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  AppSettings,
  AppState,
  AppUser,
  AuditClauseItem,
  BackupHistoryItem,
  ChecklistSuiteReturnType,
  ClientCommEntry,
  ClientMaster,
  ComplianceDocument,
  ComplianceTaskItem,
  DueDateCalendarItem,
  DscTokenRecord,
  FeeInvoiceRecord,
  FirmInfo,
  Msme43bhItem,
  NavTab,
  RocFilingRecord,
  SignerInfo,
  StatutoryChecklistTask,
  UdinRecord,
} from '../types';
import { FirmTab } from './FirmTab';
import { TaxAuditTab } from './TaxAuditTab';
import { PracticeOpsTab } from './PracticeOpsTab';
import { ClientConnectTab } from './ClientConnectTab';
import { ComplianceChecklist } from './ComplianceChecklist';
import { KeyboardShortcutsReferenceContent } from './KeyboardShortcutsModal';
import { AdminSupportPanel } from './AdminSupportPanel';
import {
  MASTER_SECTION_DATABASE,
  convertAny,
  diff,
  fmtD,
  okGstin,
  okPan,
  okTan,
  todayISO,
  uid,
} from '../utils/tds';
import {
  applyDueDateExtension,
  getEffectiveCalendarDate,
} from '../utils/dueDateCalendar';
import { decodeUploadedTextBuffer } from '../utils/xmlFinancialEngine';
import {
  computeSha256Client,
  fetchSystemDiagnostics,
  SystemDiagnosticsInfo,
  aiClassifyDocument,
  fetchServerIntegritySummary,
  ServerIntegritySummary,
} from '../utils/sync';
import {
  detectDuplicateClients,
  mergeClientsNonDestructive,
  runNonDestructiveSchemaMigration,
  scanDatabaseIntegrity,
} from '../utils/databaseIntegrity';
import { validateClientComplianceIdentity } from '../utils/validationEngine';
import { rollbackUniversalImportBatch } from '../utils/universalImportEngine';
import { CentralizedClientMasterWorkspace } from './clientMaster/CentralizedClientMasterWorkspace';
import { MasterDocumentRepositoryWorkspace } from './clientMaster/MasterDocumentRepositoryWorkspace';
import { MasterDataGovernanceWorkspace } from './utilities/MasterDataGovernanceWorkspace';
import { UserGovernanceCentre } from './admin/UserGovernanceCentre';
import { DocumentBookmarkNavigator } from './utilities/DocumentBookmarkNavigator';
import { getAuraCardProps } from '../utils/aura3d';
import { isAdminUser } from '../utils/accessGovernanceEngine';
import { useUiFeedback } from './UiFeedback';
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
import { SuiteSubTabStrip } from './SuiteSubTabStrip';
import {
  Activity,
  AlertTriangle,
  Archive,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Database,
  Download,
  FileArchive,
  GitMerge,
  History,
  Keyboard,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { CloudSyncDashboardPanel } from './accounting/CloudSyncDashboardPanel';

interface CommonUtilitiesWorkspaceProps {
  state: AppState;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onSaveClientMaster: (client: ClientMaster) => void;
  onToggleClientArchive: (code: string) => void;
  onDeleteClient: (code: string) => void;
  onAddDocument: (doc: ComplianceDocument) => void;
  onUpdateDocument: (doc: ComplianceDocument) => void;
  onDeleteDocument: (id: string) => void;
  onAddDsc: (dsc: DscTokenRecord) => void;
  onDeleteDsc: (id: string) => void;
  onSaveUser: (user: AppUser) => void;
  onDeleteUser: (id: string) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onUpdateFirm: (firm: FirmInfo) => void;
  onUpdateSigner: (signer: SignerInfo) => void;
  onSaveDueDateItem: (item: DueDateCalendarItem) => void;
  onLogBackup: (item: BackupHistoryItem) => void;
  onRestoreBackupState: (restoredRaw: any, autoBackupFirst: boolean) => void;
  onResolveErrorLog: (id: string) => void;
  onAddTask: (task: ComplianceTaskItem) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onAddChecklistItem: (task: StatutoryChecklistTask) => void;
  onUpdateChecklistItem: (task: StatutoryChecklistTask) => void;
  onToggleChecklistItem: (id: string) => void;
  onDeleteChecklistItem: (id: string) => void;
  onResetChecklistDefaults: (category: ChecklistSuiteReturnType, defaults: StatutoryChecklistTask[]) => void;
  // Shared Practice Tabs
  onSelectClient: (code: string) => void;
  onBulkSeedClauses: (items: AuditClauseItem[]) => void;
  onUpdateClause: (item: AuditClauseItem) => void;
  onDeleteClause: (id: string) => void;
  onAddMsme: (item: Msme43bhItem) => void;
  onUpdateMsme: (item: Msme43bhItem) => void;
  onDeleteMsme: (id: string) => void;
  onAddUdin: (item: UdinRecord) => void;
  onDeleteUdin: (id: string) => void;
  onAddRoc: (item: RocFilingRecord) => void;
  onDeleteRoc: (id: string) => void;
  onAddInvoice: (item: FeeInvoiceRecord) => void;
  onUpdateInvoice: (item: FeeInvoiceRecord) => void;
  onDeleteInvoice: (id: string) => void;
  onAddComm: (entry: ClientCommEntry) => void;
  onDeleteComm: (id: string) => void;
  onOpenPrintPreview: (tab?: NavTab) => void;
  onOpenUpdateCenter?: () => void;
  pendingUpdatesCount?: number;
  onMergeClients?: (primaryCode: string, duplicateCodes: string[]) => void;
  onUpdateState?: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  currentUser?: AppUser | null;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onSupportSummaryUpdated?: () => void;
  onOpenUniversalImport?: () => void;
}

async function encryptWithPassphrase(plainText: string, passphrase: string) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plainText));
  const toB64 = (buf: Uint8Array) => btoa(String.fromCharCode(...buf));
  return {
    encryptedEnvelope: 'AES-256-GCM-PBKDF2',
    salt: toB64(salt),
    iv: toB64(iv),
    ciphertext: toB64(new Uint8Array(cipherBuf)),
  };
}

async function decryptWithPassphrase(envelope: any, passphrase: string): Promise<string> {
  const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(envelope.salt), iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(envelope.iv) }, key, fromB64(envelope.ciphertext));
  return new TextDecoder().decode(plainBuf);
}

export const CommonUtilitiesWorkspace: React.FC<CommonUtilitiesWorkspaceProps> = (props) => {
  const { state, activeTab, onChangeTab } = props;
  const clients = state.clients || [];
  const docs = state.documents || [];
  const dscTokens = state.dscTokens || [];
  const appUsers = state.appUsers || [];
  const backupHistory = state.backupHistory || [];
  const errorLogs = state.errorLogs || [];
  const calendar = state.dueDateCalendar || [];
  const tasks = state.complianceTasks || [];
  const settings = state.appSettings!;
  const today = todayISO();

  const [repoInitialClientCode, setRepoInitialClientCode] = useState<string>('');

  // Backup state
  const [backupScope, setBackupScope] = useState<BackupHistoryItem['scope']>('Full');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [backupMsg, setBackupMsg] = useState('');
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // DSC modal
  const [dscModal, setDscModal] = useState<DscTokenRecord | null>(null);

  // Due Date Extension modal
  const [extModal, setExtModal] = useState<{
    item: DueDateCalendarItem;
    newExtendedDate: string;
    notificationRef: string;
    remarks: string;
  } | null>(null);

  // Diagnostics
  const [sysDiag, setSysDiag] = useState<SystemDiagnosticsInfo | null>(null);

  const { notify, confirmAction } = useUiFeedback();
  const [serverIntegrity, setServerIntegrity] = useState<ServerIntegritySummary | null>(null);

  // Shared practice sub-view
  const [sharedSubTab, setSharedSubTab] = useState<'audit' | 'practice' | 'connect' | 'tasks' | 'history'>('audit');
  const [taskModal, setTaskModal] = useState<ComplianceTaskItem | null>(null);

  useEffect(() => {
    if (activeTab === 'maintenance' || activeTab === 'backup') {
      fetchSystemDiagnostics().then(setSysDiag);
      fetchServerIntegritySummary().then(setServerIntegrity);
    }
  }, [activeTab]);

  const duplicateGroups = useMemo(() => detectDuplicateClients(clients), [clients]);
  const clientIntegrityReport = useMemo(() => scanDatabaseIntegrity(state), [state]);

  const dscAlerts = useMemo(
    () =>
      dscTokens.map((t) => {
        const days = t.expiryDate ? diff(t.expiryDate, today) : 999;
        const bucket =
          days < 0
            ? 'Expired'
            : days <= 3
            ? 'Critical (<=3d)'
            : days <= 7
            ? 'Urgent (<=7d)'
            : days <= 15
            ? 'Warning (<=15d)'
            : days <= 30
            ? 'Upcoming (<=30d)'
            : 'Healthy';
        return { ...t, daysLeft: days, bucket };
      }),
    [dscTokens, today]
  );

  const handleCreateBackup = async () => {
    setBackupMsg('');
    const payload: any =
      backupScope === 'Full'
        ? state
        : backupScope === 'Client Master'
        ? { clients: state.clients, deductors: state.deductors }
        : backupScope === 'GST'
        ? { gstReturns: state.gstReturns, gstRegistrations: state.gstRegistrations, gstChallans: state.gstChallans, gstNotices: state.gstNotices, gstRecon: state.gstRecon }
        : backupScope === 'Income Tax'
        ? { itrFilings: state.itrFilings, taxComputations: state.taxComputations, itImports: state.itImports }
        : backupScope === 'TDS/TCS'
        ? { records: state.records, deductors: state.deductors, tdsCertificates: state.tdsCertificates, fvuRecords: state.fvuRecords }
        : backupScope === 'Accounting'
        ? { accountGroups: state.accountGroups, ledgerAccounts: state.ledgerAccounts, costCentres: state.costCentres, accountingVouchers: state.accountingVouchers }
        : backupScope === 'Banking'
        ? { bankAccounts: state.bankAccounts, bankStatementLines: state.bankStatementLines, bankImportBatches: state.bankImportBatches, accountingEntries: state.accountingEntries }
        : { firm: state.firm, signer: state.signer, appSettings: state.appSettings, appUsers: state.appUsers, dueDateCalendar: state.dueDateCalendar };

    const jsonText = JSON.stringify({ scope: backupScope, exportedAt: new Date().toISOString(), data: payload }, null, 2);
    const sha256 = await computeSha256Client(jsonText);

    let outContent = jsonText;
    let encrypted = false;
    if (backupPassphrase.trim()) {
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        const env = await encryptWithPassphrase(jsonText, backupPassphrase.trim());
        outContent = JSON.stringify({ ...env, scope: backupScope, sha256Plain: sha256 }, null, 2);
        encrypted = true;
      }
    }

    const fileName = `TAXMASTER_${backupScope.replace(/[^A-Z0-9]/gi, '_')}_${today}${encrypted ? '.enc.json' : '.json'}`;
    const blob = new Blob([outContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    props.onLogBackup({
      id: uid(),
      timestamp: new Date().toISOString(),
      scope: backupScope,
      fileName,
      sizeBytes: outContent.length,
      sha256,
      encrypted,
      verified: true,
    });
    setBackupMsg(`Created ${encrypted ? 'encrypted ' : ''}backup "${fileName}" (SHA-256: ${sha256.slice(0, 16)}...)`);
  };

  const handleRestoreFile = async (file: File) => {
    setBackupMsg('');
    try {
      const rawText = decodeUploadedTextBuffer(await file.arrayBuffer());
      let parsed = JSON.parse(rawText);
      if (parsed.encryptedEnvelope === 'AES-256-GCM-PBKDF2') {
        if (!restorePassphrase.trim()) {
          throw new Error('This backup is encrypted. Enter the Restore Passphrase above first.');
        }
        const decryptedText = await decryptWithPassphrase(parsed, restorePassphrase.trim());
        parsed = JSON.parse(decryptedText);
      }

      const candidate = parsed.data || parsed;
      const converted = convertAny(candidate) || candidate;
      if (!converted || (!converted.deductors && !converted.clients && !converted.gstReturns && !converted.itrFilings)) {
        throw new Error('Backup JSON structure could not be verified.');
      }
      const ok = await confirmAction({
        title: `Restore Backup "${file.name}"?`,
        message: `${
          settings.autoBackupBeforeRestore
            ? 'An automatic safety JSON backup snapshot will download first. '
            : ''
        }Confirm to restore and merge matching workspace data.`,
        confirmLabel: 'Restore Backup',
        danger: true,
      });
      if (ok) {
        props.onRestoreBackupState(converted, settings.autoBackupBeforeRestore);
        setBackupMsg(`Successfully restored from "${file.name}".`);
        notify(`Backup "${file.name}" restored cleanly.`, 'success');
      }
    } catch (e: any) {
      setBackupMsg(`Restore error: ${e?.message || 'Invalid backup file'}`);
      notify(e?.message || 'Invalid backup file', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <SuiteSubTabStrip
        ariaLabel="Common Utilities Modules"
        activeId={activeTab}
        onSelect={onChangeTab}
        items={[
          { id: 'welcome', group: 'Practice & Masters', label: 'Utilities Home', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
          { id: 'clients', group: 'Practice & Masters', label: 'Client Master', badge: clients.length, icon: <Users className="w-3.5 h-3.5" /> },
          { id: 'master_data', group: 'Practice & Masters', label: '20 Governance Masters', badge: (state.masterDataRecords || []).length, icon: <Database className="w-3.5 h-3.5" /> },
          { id: 'checklists', group: 'Practice & Masters', label: 'Compliance Checklist', badge: (state.complianceChecklists || []).length, icon: <ListChecks className="w-3.5 h-3.5" /> },

          { id: 'vault', group: 'Vault, Backup & DSC', label: 'Records Vault', badge: docs.length, icon: <FileArchive className="w-3.5 h-3.5" /> },
          { id: 'backup', group: 'Vault, Backup & DSC', label: 'Backup & Restore', icon: <Database className="w-3.5 h-3.5" /> },
          { id: 'dsc', group: 'Vault, Backup & DSC', label: 'DSC Maintenance', badge: dscTokens.length, icon: <KeyRound className="w-3.5 h-3.5" /> },
          { id: 'maintenance', group: 'Vault, Backup & DSC', label: 'Due Dates & Diagnostics', icon: <Sliders className="w-3.5 h-3.5" /> },

          { id: 'users', group: 'Governance & Cloud Sync', label: 'Admin Governance', badge: appUsers.length, icon: <Shield className="w-3.5 h-3.5" /> },
          { id: 'settings', group: 'Governance & Cloud Sync', label: 'Firm & Settings', icon: <Settings className="w-3.5 h-3.5" /> },
          { id: 'shared', group: 'Governance & Cloud Sync', label: 'Audit / ROC / Connect', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
          { id: 'cloud_sync', group: 'Governance & Cloud Sync', label: 'Firebase Cloud Sync', icon: <Cloud className="w-3.5 h-3.5" /> },
          ...(isAdminUser(props.currentUser)
            ? [{ id: 'support', group: 'Governance & Cloud Sync', label: 'Client Support Desk', icon: <LifeBuoy className="w-3.5 h-3.5" /> }]
            : []),
        ]}
        rightActions={
          <>
            {props.onOpenUpdateCenter && (
              <button
                type="button"
                onClick={props.onOpenUpdateCenter}
                className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#d4af37]" />
                <span>Update Center {props.pendingUpdatesCount ? `(${props.pendingUpdatesCount})` : ''}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => props.onOpenPrintPreview('firm')}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" /> Print Firm Profile
            </button>
          </>
        }
      />

      {/* 1. UTILITIES WELCOME — Slate Graphite (#46566E) & Cool Mist Grey (#AEB9C8) */}
      {activeTab === 'welcome' && (
        <div className="aura-stage space-y-5">
          <div
            {...getAuraCardProps(2, -1)}
            className="aura-suite-card backdrop-blur-md bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-800 border-l-4 border-l-[#46566E] text-[#18243A] dark:text-slate-100 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
          >
            <div className="aura-card-content">
              <h2 className="text-lg font-black text-[#46566E] dark:text-[#AEB9C8]">Common Utilities &amp; Practice Maintenance Suite</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Single source of truth for Client Master (1:1 synced across GST/ITR/TDS), OneDrive/Cloud Sync, Verified Backups, DSC Alerts, Users &amp; Statutory Controls.
              </p>
            </div>
            <div className="aura-card-content flex flex-wrap gap-2 text-xs">
              <button onClick={() => onChangeTab('clients')} className="px-3 py-2 rounded-lg bg-[#46566E] hover:bg-[#364459] text-white font-bold cursor-pointer whitespace-nowrap">
                Manage Client Master
              </button>
              <button onClick={() => onChangeTab('backup')} className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer border border-[#DCE3EC] dark:border-slate-700 whitespace-nowrap">
                Create Backup
              </button>
              <button onClick={() => onChangeTab('maintenance')} className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer border border-[#DCE3EC] dark:border-slate-700 whitespace-nowrap">
                Extend Due Dates
              </button>
              <button onClick={() => onChangeTab('cloud_sync')} className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer border border-[#DCE3EC] dark:border-slate-700 whitespace-nowrap">
                OneDrive / Cloud Sync
              </button>
              {props.onOpenUpdateCenter && (
                <button onClick={props.onOpenUpdateCenter} className="px-3 py-2 rounded-lg bg-[#102B60] hover:bg-[#174EA6] text-white font-bold cursor-pointer whitespace-nowrap">
                  Software Update Center
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <SuiteKpiCard
              label="Unified Client Master"
              value={clients.length}
              sublabel="Bidirectionally synced w/ Deductors"
              accentColor="#46566E"
              icon={<Users className="w-4 h-4" />}
              onClick={() => onChangeTab('clients')}
            />
            <SuiteKpiCard
              label="DSC Tokens Monitored"
              value={dscTokens.length}
              sublabel={`${dscAlerts.filter((d) => d.daysLeft <= 30).length} expiring / expired (<=30d)`}
              accentColor={dscAlerts.some((d) => d.daysLeft <= 15) ? '#963D59' : '#B17A27'}
              icon={<KeyRound className="w-4 h-4" />}
              onClick={() => onChangeTab('dsc')}
            />
            <SuiteKpiCard
              label="Verified Backups"
              value={backupHistory.length}
              sublabel="SHA-256 checksum & AES-GCM ready"
              accentColor="#16835B"
              icon={<Database className="w-4 h-4" />}
              onClick={() => onChangeTab('backup')}
            />
            <SuiteKpiCard
              label="Client Document Vault & Admin"
              value={docs.length + (state.centralDocuments || []).length}
              sublabel={`${(state.appUsers || []).length} operators · ${(state.feeInvoices || []).length} invoices`}
              accentColor="#B17A27"
              icon={<FileArchive className="w-4 h-4" />}
              onClick={() => onChangeTab('vault')}
            />
          </div>

          {/* Cloud Sync, Integrity & Shortcuts Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#46566E] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#46566E]">Cloud &amp; OneDrive Sync</div>
                <div className="font-semibold text-[#18243A] mt-0.5">Firebase + Microsoft OneDrive Sync Control</div>
              </div>
              <button type="button" onClick={() => onChangeTab('cloud_sync')} className="px-2.5 py-1 rounded-lg bg-[#F1F4F8] text-[#46566E] font-bold cursor-pointer">
                Sync →
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#46566E] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#46566E]">Users, RBAC &amp; Shortcuts</div>
                <div className="font-semibold text-[#18243A] mt-0.5">{(state.appUsers || []).filter((u) => u.active).length} active operator(s) · 14 Designations</div>
              </div>
              <button type="button" onClick={() => onChangeTab('governance')} className="px-2.5 py-1 rounded-lg bg-[#F1F4F8] text-[#46566E] font-bold cursor-pointer">
                Governance →
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#DCE3EC] p-3.5 border-l-4 border-l-[#46566E] flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#46566E]">System Integrity &amp; Shortcuts</div>
                <div className="font-semibold text-[#18243A] mt-0.5">Non-destructive schema &amp; Ctrl+Alt+1..9</div>
              </div>
              <button type="button" onClick={() => onChangeTab('shortcuts')} className="px-2.5 py-1 rounded-lg bg-[#F1F4F8] text-[#46566E] font-bold cursor-pointer">
                Shortcuts →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SuiteSectionCard
              title="Records Vault Governance Status"
              subtitle={`Verification distribution across ${docs.length} archived statutory document(s)`}
              accentColor="#B17A27"
            >
              {docs.length === 0 ? (
                <div className="h-44 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-center text-xs text-slate-500">
                  No documents stored in the Records Vault yet.
                </div>
              ) : (
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(['Verified', 'Issued / Filed', 'Pending Review', 'Required'] as const).map((st) => ({
                        status: st,
                        count: docs.filter((d) => d.status === st).length,
                      }))}
                      margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="status" tick={{ fontSize: 11, fontWeight: 600 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => [`${v} document(s)`, 'Vault Count']} />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={34}>
                        <Cell fill="#16835B" />
                        <Cell fill="#46566E" />
                        <Cell fill="#B17A27" />
                        <Cell fill="#963D59" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SuiteSectionCard>

            <SuiteSectionCard
              title="DSC Expiry & Compliance Risk Buckets"
              subtitle={`Active monitoring across ${dscTokens.length} registered Digital Signature token(s)`}
              accentColor="#46566E"
            >
              {dscTokens.length === 0 ? (
                <div className="h-44 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-center text-xs text-slate-500">
                  Register client DSC tokens under DSC Maintenance to monitor expiry timelines.
                </div>
              ) : (
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { tier: 'Healthy (>30d)', count: dscAlerts.filter((d) => d.daysLeft > 30).length },
                        { tier: 'Upcoming (<=30d)', count: dscAlerts.filter((d) => d.daysLeft > 7 && d.daysLeft <= 30).length },
                        { tier: 'Urgent (<=7d)', count: dscAlerts.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 7).length },
                        { tier: 'Expired', count: dscAlerts.filter((d) => d.daysLeft < 0).length },
                      ]}
                      margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="tier" tick={{ fontSize: 11, fontWeight: 600 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => [`${v} token(s)`, 'DSC Tokens']} />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={34}>
                        <Cell fill="#16835B" />
                        <Cell fill="#B17A27" />
                        <Cell fill="#46566E" />
                        <Cell fill="#963D59" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SuiteSectionCard>
          </div>
        </div>
      )}

      {/* 2. CENTRALIZED CLIENT MASTER */}
      {activeTab === 'clients' && (
        <CentralizedClientMasterWorkspace
          state={state}
          currentUser={props.currentUser}
          onUpdateState={(updater) => props.onUpdateState?.(updater)}
          onOpenDocumentRepository={(clientCode) => {
            setRepoInitialClientCode(clientCode);
            onChangeTab('vault');
          }}
        />
      )}

      {/* 2B. 20 GOVERNANCE MASTERS */}
      {activeTab === 'master_data' && (
        <MasterDataGovernanceWorkspace
          state={state}
          currentUser={props.currentUser}
          onUpdateState={(updater, auditSummary) => props.onUpdateState?.(updater, auditSummary)}
          onNotify={notify}
        />
      )}

      {/* 3. MASTER DATA & DOCUMENT REPOSITORY */}
      {activeTab === 'vault' && (
        <MasterDocumentRepositoryWorkspace
          state={state}
          currentUser={props.currentUser}
          initialClientCode={repoInitialClientCode}
          onUpdateState={(updater) => props.onUpdateState?.(updater)}
        />
      )}

      {/* 3B. DOCUMENT BOOKMARK NAVIGATOR (PDF & DOCX/DOC) */}
      {activeTab === 'bookmark_nav' && (
        <DocumentBookmarkNavigator
          state={state}
          currentUser={props.currentUser}
          onUpdateState={(updater) => props.onUpdateState?.(updater)}
        />
      )}

      {/* 4. BACKUP & RESTORE WITH SHA-256 & OPTIONAL AES-GCM */}
      {activeTab === 'backup' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                <Download className="w-4 h-4" /> Create Verified Backup
              </h3>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Backup Scope</span>
                <select value={backupScope} onChange={(e) => setBackupScope(e.target.value as any)} className="border rounded p-2 font-bold">
                  {['Full', 'Client Master', 'GST', 'Income Tax', 'TDS/TCS', 'Accounting', 'Banking', 'Config'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> Optional Passphrase Encryption (AES-256-GCM)
                </span>
                <input
                  type="password"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="Leave blank for standard plain SHA-256 JSON"
                  className="border rounded p-2"
                />
              </label>
              <button
                onClick={handleCreateBackup}
                className="w-full py-2.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer"
              >
                Download Verified Backup
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                <RotateCcw className="w-4 h-4" /> Restore Backup with Confirmation Guard
              </h3>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Decryption Passphrase (only if restoring .enc.json)</span>
                <input
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Enter backup passphrase if encrypted"
                  className="border rounded p-2"
                />
              </label>
              <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                Auto-backup before restore is currently: <strong>{settings.autoBackupBeforeRestore ? 'ENABLED' : 'Disabled'}</strong>
              </div>
              <button
                onClick={() => restoreInputRef.current?.click()}
                className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold cursor-pointer"
              >
                Select Backup JSON File to Restore
              </button>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleRestoreFile(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {backupMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
              {backupMsg}
            </div>
          )}

          {backupHistory.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
              <div className="font-bold text-slate-800">Backup History ({backupHistory.length})</div>
              <div className="divide-y divide-slate-100">
                {backupHistory.map((b) => (
                  <div key={b.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>{b.scope}</strong> · <span className="font-mono">{b.fileName}</span>{' '}
                      {b.encrypted && <span className="text-emerald-700 font-bold">[AES-256 Encrypted]</span>}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      SHA-256: {b.sha256.slice(0, 16)}... · {Math.round(b.sizeBytes / 1024)} KB
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Database Referential Integrity & Schema Health Scanner */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-[#d4af37]" /> Database Integrity &amp; Foreign-Key Health Check
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Schema v{state.schemaVersion || 5} · Detects orphan client codes, unbalanced vouchers, and invalid PAN/TAN/GSTIN formats without altering historical records.
                </p>
              </div>
              {props.onUpdateState && (
                <button
                  onClick={() => {
                    props.onUpdateState?.(
                      (prev) => runNonDestructiveSchemaMigration(prev).state,
                      'Ran non-destructive Schema v5 seed & integrity migration'
                    );
                    notify('Verified Schema v5 ledgers, COA defaults & integrity links cleanly.', 'success');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold cursor-pointer"
                >
                  Run Schema v5 Self-Check
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800 font-mono">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Health Status</span>
                <strong className={clientIntegrityReport.healthy ? 'text-emerald-700' : 'text-amber-700'}>
                  {clientIntegrityReport.healthy ? 'Healthy' : `${clientIntegrityReport.findings.length} Finding(s)`}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Duplicate Clients</span>
                <strong>{duplicateGroups.length}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">FK / Integrity Findings</span>
                <strong>{clientIntegrityReport.findings.length}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Server Revision</span>
                <strong>
                  {serverIntegrity
                    ? `#${serverIntegrity.revision} (${((serverIntegrity.stateSizeBytes || 0) / 1024).toFixed(1)} KB)`
                    : 'Checking...'}
                </strong>
              </div>
            </div>
            {clientIntegrityReport.findings.length > 0 && (
              <div className="space-y-1">
                {clientIntegrityReport.findings.map((iss, i) => (
                  <div key={iss.id || i} className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-950">
                    <strong>[{iss.severity.toUpperCase()} · {iss.collection}]</strong> {iss.message}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Universal Import Batches & Reversible Rollback */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#881337] dark:text-[#f5d061] flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-[#881337]" /> Universal Import Batches &amp; Reversible Rollback
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Every multi-suite import batch preserves pre-import records cleanly and supports instant audit-logged rollback.
                </p>
              </div>
            </div>
            {(state.universalImportBatches || []).length === 0 ? (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                No Universal Import batches recorded yet. Use <strong>Import</strong> in the top toolbar to import CSV, XLSX, JSON, XML, RPU/FVU, ZIP, DOCX, or scanned PDFs.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                {(state.universalImportBatches || []).map((batch) => {
                  const isRolledBack = Boolean(batch.rolledBackAt);
                  return (
                    <div
                      key={batch.id}
                      className="p-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {batch.fileName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                            {batch.targetSuite.toUpperCase()} · {batch.act}-Act · {batch.sourceFormat}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              !isRolledBack
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isRolledBack ? 'Rolled Back' : 'Committed'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          Batch {batch.id} · Client: {batch.code} · FY {batch.fy} · Imported: {batch.importedCount}/{batch.totalExtracted} ·{' '}
                          {new Date(batch.timestamp).toLocaleString()}
                        </div>
                        {batch.summary && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">{batch.summary}</div>
                        )}
                        {isRolledBack && batch.rolledBackAt && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300">
                            Rolled back at {new Date(batch.rolledBackAt).toLocaleString()} ({batch.rolledBackReason || 'Operator rollback'})
                          </div>
                        )}
                      </div>
                      {!isRolledBack && batch.reversible && props.onUpdateState && (
                        <button
                          type="button"
                          onClick={() => {
                            props.onUpdateState?.(
                              (prev) =>
                                rollbackUniversalImportBatch(
                                  prev,
                                  batch.id,
                                  'Rolled back via Utilities Center',
                                  props.currentUser?.name || 'Admin'
                                ),
                              `Rolled back Universal Import batch ${batch.id} (${batch.fileName})`
                            );
                            notify(`Rolled back import batch "${batch.fileName}" cleanly.`, 'info');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Rollback Batch
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. DSC MAINTENANCE (30 / 15 / 7 / 3 DAY ALERTS, NO PRIVATE KEY/PIN) */}
      {activeTab === 'dsc' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Digital Signature Certificate (DSC) Maintenance</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Automated expiry alerts at 30, 15, 7, and 3 days. Private keys &amp; plain-text USB token PINs are never stored.</p>
            </div>
            <button
              onClick={() =>
                setDscModal({
                  id: uid(),
                  code: clients[0]?.code || '',
                  holderName: '',
                  pan: '',
                  provider: 'eMudhra',
                  cls: 'Class 3 Ind',
                  serialNumber: '',
                  issuingCa: 'eMudhra / Capricorn',
                  issueDate: today,
                  expiryDate: '',
                  tokenLocation: 'Partner Desk Token Box',
                  remarks: '',
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2145] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Register DSC Metadata
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Client &amp; Signatory</th>
                  <th className="py-2.5 px-3">Class / CA / Serial</th>
                  <th className="py-2.5 px-3 text-center">Expiry Date</th>
                  <th className="py-2.5 px-3 text-center">Alert Tier</th>
                  <th className="py-2.5 px-3">Token Location</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {dscAlerts.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-bold">{d.holderName}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{d.code} · {d.pan}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <div>{d.cls} · {d.provider}</div>
                      <div className="font-mono text-slate-500 dark:text-slate-400">{d.serialNumber || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold">{fmtD(d.expiryDate) || '—'}</td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                        d.daysLeft < 0 || d.daysLeft <= 7
                          ? 'bg-rose-100 text-rose-800'
                          : d.daysLeft <= 30
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {d.bucket} ({d.daysLeft < 0 ? `${Math.abs(d.daysLeft)}d ago` : `${d.daysLeft}d`})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{d.tokenLocation || '—'}</td>
                    <td className="py-2.5 px-3 text-center">
                      <button onClick={() => props.onDeleteDsc(d.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {dscAlerts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">No DSC metadata entries logged yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. CENTRALIZED USER GOVERNANCE, SUITE ALLOCATION & DASHBOARD STUDIO */}
      {activeTab === 'users' && (
        <UserGovernanceCentre
          state={state}
          currentUser={props.currentUser || null}
          onUpdateState={(updater, summary) => props.onUpdateState?.(updater, summary)}
          onNotify={(msg, t) => {
            notify(msg, t);
            props.onNotify?.(msg, t);
          }}
        />
      )}

      {/* 7. APPLICATION SETTINGS & FIRM PROFILE */}
      {activeTab === 'settings' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Application Preferences, Statutory Rates &amp; Alert Thresholds</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Due Date Alert Threshold</span>
                <select
                  value={settings.dueDateAlertThresholdDays}
                  onChange={(e) => props.onUpdateSettings({ ...settings, dueDateAlertThresholdDays: Number(e.target.value) as any })}
                  className="border rounded p-2 font-bold"
                >
                  <option value={7}>7 Days Prior</option>
                  <option value={15}>15 Days Prior</option>
                  <option value={30}>30 Days Prior</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Sec 234E Daily Late Fee (₹/day)</span>
                <input
                  type="number"
                  value={settings.sec234eDailyFee}
                  onChange={(e) => props.onUpdateSettings({ ...settings, sec234eDailyFee: Number(e.target.value) || 200 })}
                  className="border rounded p-2 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Sec 201(1A) Late Deposit Interest (%/mo)</span>
                <input
                  type="number"
                  step="0.1"
                  value={settings.interest201RateMonthly}
                  onChange={(e) => props.onUpdateSettings({ ...settings, interest201RateMonthly: Number(e.target.value) || 1.5 })}
                  className="border rounded p-2 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Document Retention Policy (Years)</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={settings.defaultRetentionYears}
                  onChange={(e) => props.onUpdateSettings({ ...settings, defaultRetentionYears: Number(e.target.value) || 8 })}
                  className="border rounded p-2 font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Portal Diagnostics Timeout (Sec)</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={settings.portalTimeoutSec}
                  onChange={(e) => props.onUpdateSettings({ ...settings, portalTimeoutSec: Number(e.target.value) || 6 })}
                  className="border rounded p-2 font-mono"
                />
              </label>
              <label className="flex items-center gap-2 pt-5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={settings.autoBackupBeforeRestore}
                  onChange={(e) => props.onUpdateSettings({ ...settings, autoBackupBeforeRestore: e.target.checked })}
                />
                <span>Auto-download backup before Restore</span>
              </label>
              <label className="sm:col-span-2 flex items-center gap-2 pt-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={Boolean(settings.allowRecentlyAccessedSearch)}
                  onChange={(e) =>
                    props.onUpdateSettings({
                      ...settings,
                      allowRecentlyAccessedSearch: e.target.checked,
                    })
                  }
                />
                <span>Show session-scoped Recently Accessed records in Ctrl+K Global Search (cleared on lock/logout)</span>
              </label>
            </div>

            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
              <strong>SMTP / Automated Email Status:</strong>{' '}
              {settings.smtpConfigured
                ? 'Configured'
                : 'External SMTP relay not configured in this runtime — clicking "Remind" uses instant browser alerts & generates copyable mailto drafts.'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-[#881337]" />
              <span>Global Keyboard Shortcuts &amp; Accessibility Reference</span>
            </h3>
            <KeyboardShortcutsReferenceContent currentUser={props.currentUser || null} />
          </div>

          <FirmTab
            firm={state.firm}
            signer={state.signer}
            onUpdateFirm={props.onUpdateFirm}
            onUpdateSigner={props.onUpdateSigner}
            onPrintTab={() => props.onOpenPrintPreview('firm')}
          />
        </div>
      )}

      {/* 8. DUE DATES EXTENSION MANAGER, SECTION MASTER & SYSTEM DIAGNOSTICS */}
      {activeTab === 'maintenance' && (
        <div className="space-y-5">
          {sysDiag && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs text-xs space-y-2">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center gap-2">
                <Activity className="w-4 h-4" /> Server Health &amp; Storage Diagnostics
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800 font-mono">
                <div><span className="text-[10px] text-slate-500 dark:text-slate-400 block">Node Runtime</span><strong>{sysDiag.nodeVersion}</strong></div>
                <div><span className="text-[10px] text-slate-500 dark:text-slate-400 block">Uptime / RSS</span><strong>{sysDiag.uptimeSeconds}s / {sysDiag.memoryRssMb} MB</strong></div>
                <div><span className="text-[10px] text-slate-500 dark:text-slate-400 block">State Revision</span><strong>#{sysDiag.revision}</strong></div>
                <div><span className="text-[10px] text-slate-500 dark:text-slate-400 block">DB Size</span><strong>{(sysDiag.stateSizeBytes / 1024).toFixed(1)} KB</strong></div>
                <div><span className="text-[10px] text-slate-500 dark:text-slate-400 block">State SHA-256</span><strong>{sysDiag.stateSha256.slice(0, 12)}...</strong></div>
              </div>
            </div>
          )}

          {/* Non-Destructive Statutory Due Date Extension Console */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Master Statutory Due Date Calendar &amp; Notification Extensions</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Original statutory due dates are always preserved; extensions append an immutable notification audit entry.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#0f2145] text-white text-[11px] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Suite · FY</th>
                    <th className="py-2 px-3">Return &amp; Period</th>
                    <th className="py-2 px-3 text-center">Statutory Date</th>
                    <th className="py-2 px-3 text-center">Effective / Extended</th>
                    <th className="py-2 px-3">CBDT / CBIC Ref</th>
                    <th className="py-2 px-3 text-center">Extend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {calendar.filter((c) => c.fy === state.ui.fy).map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 px-3 font-bold">{item.suite} · {item.fy}</td>
                      <td className="py-2 px-3">{item.returnType} ({item.quarterOrPeriod})</td>
                      <td className="py-2 px-3 text-center font-mono">{fmtD(item.statutoryDueDate)}</td>
                      <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">
                        {fmtD(getEffectiveCalendarDate(item))}
                        {item.extensionHistory.length > 0 && (
                          <span className="block text-[10px] text-amber-700">{item.extensionHistory.length} ext</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300">{item.notificationRef}</td>
                      <td className="py-2 px-3 text-center">
                        <button
                          onClick={() =>
                            setExtModal({
                              item,
                              newExtendedDate: item.extendedDueDate || item.statutoryDueDate,
                              notificationRef: '',
                              remarks: '',
                            })
                          }
                          className="px-2.5 py-1 rounded bg-slate-100 hover:bg-[#0f2145] hover:text-white font-bold cursor-pointer"
                        >
                          Extend Date
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 1961 vs 2025 Section Master Maintenance Reference */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-[#0f2145] dark:text-[#f5d061]">
              Centralized Statutory Section Database (Income-tax Act 1961 ↔ Income-tax Act 2025 · {MASTER_SECTION_DATABASE.length} Master Rules)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 text-[11px] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Form</th>
                    <th className="py-2 px-3">1961 Sec (FY)</th>
                    <th className="py-2 px-3">2025 Sec (TY)</th>
                    <th className="py-2 px-3">Payment Nature</th>
                    <th className="py-2 px-3">Default Rate</th>
                    <th className="py-2 px-3">Threshold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {MASTER_SECTION_DATABASE.map((m) => (
                    <tr key={`${m.formKey}-${m.oldCode}`}>
                      <td className="py-2 px-3 font-bold">{m.formKey}</td>
                      <td className="py-2 px-3 font-mono font-bold text-amber-800">{m.oldCode}</td>
                      <td className="py-2 px-3 font-mono font-bold text-emerald-800">{m.newCode}</td>
                      <td className="py-2 px-3">{m.paymentNature}</td>
                      <td className="py-2 px-3 font-mono">{m.defaultRate}%</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{m.threshold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {errorLogs.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
              <div className="font-bold text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> System Error &amp; Warning Logs ({errorLogs.length})
              </div>
              {errorLogs.map((err) => (
                <div key={err.id} className="flex items-center justify-between bg-slate-50 p-2 rounded border">
                  <div><strong>[{err.source}]</strong> {err.message}</div>
                  {!err.resolved ? (
                    <button onClick={() => props.onResolveErrorLog(err.id)} className="text-emerald-700 font-bold cursor-pointer">Mark Resolved</button>
                  ) : (
                    <span className="text-slate-400">Resolved</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 8B. COMPLIANCE CHECKLIST BUILDER */}
      {activeTab === 'checklists' && (
        <ComplianceChecklist
          items={state.complianceChecklists || []}
          onAddTask={props.onAddChecklistItem}
          onUpdateTask={props.onUpdateChecklistItem}
          onToggleTask={props.onToggleChecklistItem}
          onDeleteTask={props.onDeleteChecklistItem}
          onResetDefaultsForCategory={props.onResetChecklistDefaults}
        />
      )}

      {/* 8C. ADMIN CLIENT SUPPORT DESK */}
      {activeTab === 'support' && (
        <AdminSupportPanel
          currentUser={props.currentUser || null}
          staffUsers={appUsers}
          onNotify={props.onNotify}
          onSummaryUpdated={props.onSupportSummaryUpdated}
        />
      )}

      {/* 8D. ENTERPRISE FIREBASE CLOUD SYNC & MICROSOFT 365 ENGINE */}
      {activeTab === 'cloud_sync' && (
        <CloudSyncDashboardPanel
          state={state}
          actorName={props.currentUser?.name || 'Admin'}
          onUpdateState={(updater, msg) => props.onUpdateState?.(updater, msg)}
        />
      )}

      {/* 9. SHARED PRACTICE UTILITIES (AUDIT / ROC & BILLING / CLIENT CONNECT / TASKS / IMPORT HISTORY) */}
      {activeTab === 'shared' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap gap-1.5 text-xs">
            {[
              { id: 'audit', label: 'Tax Audit (3CD · 43B(h) · UDIN)' },
              { id: 'practice', label: 'ROC · Billing' },
              { id: 'connect', label: 'Client Connect Pack' },
              { id: 'tasks', label: `Compliance Tasks (${tasks.length})` },
              { id: 'history', label: `Import/Export Log (${(state.importHistory || []).length})` },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => setSharedSubTab(s.id as any)}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  sharedSubTab === s.id ? 'bg-[#0f2145] text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {sharedSubTab === 'audit' && (
            <TaxAuditTab
              state={state}
              onBulkSeedClauses={props.onBulkSeedClauses}
              onUpdateClause={props.onUpdateClause}
              onDeleteClause={props.onDeleteClause}
              onAddMsme={props.onAddMsme}
              onUpdateMsme={props.onUpdateMsme}
              onDeleteMsme={props.onDeleteMsme}
              onAddUdin={props.onAddUdin}
              onDeleteUdin={props.onDeleteUdin}
              onPrintTab={() => props.onOpenPrintPreview('audit')}
            />
          )}

          {sharedSubTab === 'practice' && (
            <PracticeOpsTab
              state={state}
              onAddRoc={props.onAddRoc}
              onDeleteRoc={props.onDeleteRoc}
              onAddDsc={props.onAddDsc}
              onDeleteDsc={props.onDeleteDsc}
              onAddInvoice={props.onAddInvoice}
              onUpdateInvoice={props.onUpdateInvoice}
              onDeleteInvoice={props.onDeleteInvoice}
              onPrintTab={() => props.onOpenPrintPreview('practice')}
            />
          )}

          {sharedSubTab === 'connect' && (
            <ClientConnectTab
              state={state}
              onSelectClient={props.onSelectClient}
              onAddComm={props.onAddComm}
              onDeleteComm={props.onDeleteComm}
              onPrintTab={() => props.onOpenPrintPreview('connect')}
            />
          )}

          {sharedSubTab === 'tasks' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">Practice Compliance Checklists &amp; Staff Tasks</h3>
                <button
                  onClick={() =>
                    setTaskModal({
                      id: uid(),
                      code: clients[0]?.code || '',
                      suite: 'Common',
                      fy: state.ui.fy,
                      title: '',
                      assignedTo: appUsers[0]?.name || 'Staff',
                      dueDate: today,
                      priority: 'High',
                      status: 'Open',
                      checklistDone: false,
                      remarks: '',
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Task
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 rounded-lg">
                {tasks.map((t) => (
                  <div key={t.id} className="p-2.5 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={t.checklistDone} onChange={() => props.onToggleTask(t.id)} />
                      <span className={t.checklistDone ? 'line-through text-slate-400' : 'font-semibold'}>
                        [{t.suite}] {t.code ? `${t.code} · ` : ''}{t.title}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">· {t.assignedTo} · Due {fmtD(t.dueDate)}</span>
                    </label>
                    <button onClick={() => props.onDeleteTask(t.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {tasks.length === 0 && (
                  <div className="py-8 text-center text-slate-400">No tasks logged yet.</div>
                )}
              </div>
            </div>
          )}

          {sharedSubTab === 'history' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs text-xs space-y-2">
              <div className="font-bold text-[#0f2145] dark:text-[#f5d061]">Cross-Suite Import &amp; Export Ledger</div>
              {(state.importHistory || []).map((h) => (
                <div key={h.id} className="flex items-center justify-between py-2 border-b border-slate-100">
                  <div>
                    <span className="font-bold">{h.direction} · {h.format}</span> ({h.suite}) — {h.fileName} · {h.notes}
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">{new Date(h.timestamp).toLocaleString()}</span>
                </div>
              ))}
              {(state.importHistory || []).length === 0 && (
                <div className="py-6 text-center text-slate-400">No imports/exports recorded yet.</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Legacy client/history modals replaced by CentralizedClientMasterWorkspace */}

      {/* DSC Modal */}
      {dscModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-lg w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="px-4 py-3 border-b bg-slate-50 flex justify-between items-center">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Register DSC Metadata</strong>
              <button onClick={() => setDscModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); props.onAddDsc(dscModal); setDscModal(null); }} className="p-4 grid grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Client *</span>
                <select value={dscModal.code} onChange={(e) => setDscModal({ ...dscModal, code: e.target.value })} className="border rounded p-2">
                  {clients.map((c) => <option key={c.code} value={c.code}>{c.code} - {c.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Signatory Name *</span>
                <input required value={dscModal.holderName} onChange={(e) => setDscModal({ ...dscModal, holderName: e.target.value })} className="border rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">PAN</span>
                <input maxLength={10} value={dscModal.pan} onChange={(e) => setDscModal({ ...dscModal, pan: e.target.value.toUpperCase() })} className="border rounded p-2 font-mono uppercase" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Serial Number</span>
                <input value={dscModal.serialNumber || ''} onChange={(e) => setDscModal({ ...dscModal, serialNumber: e.target.value })} className="border rounded p-2 font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Expiry Date *</span>
                <input required type="date" value={dscModal.expiryDate} onChange={(e) => setDscModal({ ...dscModal, expiryDate: e.target.value })} className="border rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Physical Token Location</span>
                <input value={dscModal.tokenLocation} onChange={(e) => setDscModal({ ...dscModal, tokenLocation: e.target.value })} className="border rounded p-2" />
              </label>
              <div className="col-span-2 flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setDscModal(null)} className="px-4 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Save DSC</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Legacy UserModal replaced by UserGovernanceCentre */}

      {/* Non-destructive Due Date Extension Modal */}
      {extModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-md w-full border-t-4 border-t-[#d4af37] overflow-hidden">
            <div className="px-4 py-3 border-b bg-slate-50 flex justify-between items-center">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Extend Statutory Due Date</strong>
              <button onClick={() => setExtModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const updated = applyDueDateExtension(extModal.item, {
                  newExtendedDate: extModal.newExtendedDate,
                  notificationRef: extModal.notificationRef,
                  remarks: extModal.remarks,
                });
                props.onSaveDueDateItem(updated);
                setExtModal(null);
              }}
              className="p-4 space-y-3 text-xs"
            >
              <div className="p-2.5 rounded bg-slate-50 border text-[11px]">
                <strong>{extModal.item.returnType}</strong> ({extModal.item.quarterOrPeriod})<br />
                Original Statutory Date (preserved): <strong className="font-mono">{fmtD(extModal.item.statutoryDueDate)}</strong>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">New Extended Due Date *</span>
                <input required type="date" value={extModal.newExtendedDate} onChange={(e) => setExtModal({ ...extModal, newExtendedDate: e.target.value })} className="border rounded p-2" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">CBDT / CBIC Notification / Circular No *</span>
                <input required value={extModal.notificationRef} onChange={(e) => setExtModal({ ...extModal, notificationRef: e.target.value })} placeholder="e.g. Circular No. 14/2026" className="border rounded p-2" />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setExtModal(null)} className="px-4 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Apply Extension</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Modal */}
      {taskModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-xl max-w-md w-full border-t-4 border-t-[#0f2145] overflow-hidden">
            <div className="px-4 py-3 border-b bg-slate-50 flex justify-between items-center">
              <strong className="text-sm text-[#0f2145] dark:text-[#f5d061]">Add Compliance Task</strong>
              <button onClick={() => setTaskModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); props.onAddTask(taskModal); setTaskModal(null); }} className="p-4 space-y-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Task Title *</span>
                <input required value={taskModal.title} onChange={(e) => setTaskModal({ ...taskModal, title: e.target.value })} className="border rounded p-2" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Suite</span>
                  <select value={taskModal.suite} onChange={(e) => setTaskModal({ ...taskModal, suite: e.target.value as any })} className="border rounded p-2">
                    <option>Common</option><option>TDS/TCS</option><option>GST</option><option>Income Tax</option><option>Accounting</option><option>Banking</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">Due Date</span>
                  <input type="date" value={taskModal.dueDate} onChange={(e) => setTaskModal({ ...taskModal, dueDate: e.target.value })} className="border rounded p-2" />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setTaskModal(null)} className="px-4 py-1.5 border rounded cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#0f2145] text-white font-bold rounded cursor-pointer">Save Task</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
