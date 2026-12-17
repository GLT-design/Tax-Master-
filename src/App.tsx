import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  AccountingReconEntry,
  ActivityLogEntry,
  AppSettings,
  AppState,
  AppUser,
  AuditClauseItem,
  AuditEngagementPaper,
  BackupHistoryItem,
  BoardResolutionRecord,
  ChecklistSuiteReturnType,
  ClientCommEntry,
  ClientMaster,
  CompanyTaxComputationRecord,
  ComplianceDocument,
  ComplianceTaskItem,
  CorporateDisallowanceRecord,
  Deductor,
  DscTokenRecord,
  DueDateCalendarItem,
  ExcelImportData,
  FeeInvoiceRecord,
  FilingRecord,
  FirmInfo,
  ForeignIncomeEntry,
  FtcComputationRecord,
  FvuProcessingRecord,
  Gst2bReconItem,
  GstChallanRecord,
  GstJsonImportRecord,
  GstNoticeRecord,
  GstRegistrationRecord,
  GstReturnRecord,
  ImportExportHistoryItem,
  ItImportedRecord,
  ItrFilingRecord,
  Msme43bhItem,
  NavTab,
  NoticeRecord,
  PayrollEmployeeRecord,
  PayrollMonthlyRun,
  PortalDiagnosticLog,
  ProformaEntryRecord,
  QuarterKey,
  RecentlyAccessedRecord,
  ResidentialStatusAssessment,
  RocFilingRecord,
  SignerInfo,
  StatutoryChecklistTask,
  StatutoryRegisterEntry,
  SuiteId,
  TaxComputationRecord,
  TdsCertificateRecord,
  TdsReconRecord,
  TransferPricingTransaction,
  UdinRecord,
  UpdateSettingsPolicy,
} from './types';
import {
  FORMS,
  blankState,
  convertAny,
  defaultAppSettings,
  diff,
  exportToExcel,
  fyFromTy,
  getAllSectionsForRegime,
  hasMeaningfulAppState,
  hydrateAppState,
  is2025Act,
  isOpen,
  loadDurableIndexedDbMirror,
  loadStoredState,
  mergeStatesNonDestructively,
  mkRec,
  nextCode,
  normDed,
  parseExcelFile,
  saveState,
  todayISO,
  tyOf,
  uid,
} from './utils/tds';
import {
  ServerInfoResponse,
  authorizeSuiteApi,
  fetchAuthBootstrap,
  fetchServerInfo,
  fetchServerState,
  fetchSupportSummary,
  fetchUpdateCenterStatus,
  loginWithServerApi,
  logoutFromServerApi,
  saveServerState,
  setStoredAuthToken,
} from './utils/sync';
import {
  SUITE_REGISTRY,
  getSuiteRegistryEntry,
  getSuiteRoute,
  isPublicSupportPathname,
  isUserAuthorizedForSuite,
  parseSuiteFromPathname,
} from './config/suiteRegistry';
import { SuiteSubAction } from './config/suiteMenus';
import { canUserAccessPayrollMenu } from './utils/payrollEnterpriseEngine';
import {
  isEditableEventTarget,
  matchGlobalSearchShortcut,
  matchLockWorkspaceShortcut,
  matchShortcutsHelpShortcut,
  matchSuiteShortcutSlot,
} from './utils/keyboardShortcuts';
import { GlobalSearchResultItem } from './utils/globalSearch';
import { clientToDeductor, deriveClientId, syncClientsAndDeductors } from './utils/masterSync';
import { ParsedIncomeTaxImport } from './utils/parsers';
import { buildDefaultDueDateCalendar } from './utils/dueDateCalendar';
import {
  mergeClientsNonDestructive,
  runNonDestructiveSchemaMigration,
} from './utils/databaseIntegrity';
import {
  detectSensitiveClientChanges,
  migrateLegacyDataToCentralMaster,
  stripSensitiveFieldsFromClientUpdate,
  syncClientToAllSuites,
} from './utils/clientMasterEngine';
import { syncSuiteDocToCentralRepo } from './utils/documentRepositoryEngine';
import { hasClientPermission } from './utils/clientRbac';
import {
  hasSuiteFeaturePermission,
  isAdminUser,
  isClientCodeAllowedForUser,
  isUserAccountLoginAllowed,
  resolveEffectiveAllowedClientCodes,
} from './utils/accessGovernanceEngine';
import {
  mergeCloudWorkspaceIntoAppState,
  pullClientMasterWorkspaceFromCloud,
  tryAutoPushClientWorkspaceToCloud,
} from './services/clientMasterCloudSync';
import { TdsReconFilters, TdsReportType } from './utils/tdsReconciliation';

import { Header } from './components/Header';
import { LoginLockScreen } from './components/LoginLockScreen';
import { MainWelcomeScreen } from './components/MainWelcomeScreen';
import { SuiteShell, SuiteMenuItem } from './components/SuiteShell';
import { GstSuiteWorkspace } from './components/GstSuiteWorkspace';
import { IncomeTaxWorkspace } from './components/IncomeTaxWorkspace';
import { TdsSuiteWorkspace } from './components/TdsSuiteWorkspace';
import { AccountingSuiteWorkspace } from './components/AccountingSuiteWorkspace';
import { BankingSuiteWorkspace } from './components/BankingSuiteWorkspace';
import { ProformaLibraryWorkspace } from './components/ProformaLibraryWorkspace';
import { AuditSuiteWorkspace } from './components/AuditSuiteWorkspace';
import { PayrollSuiteWorkspace } from './components/PayrollSuiteWorkspace';
import { MisSuiteWorkspace } from './components/MisSuiteWorkspace';
import { GlobalTaxSuiteWorkspace } from './components/GlobalTaxSuiteWorkspace';
import { CompanyTaxSuiteWorkspace } from './components/CompanyTaxSuiteWorkspace';
import { CommonUtilitiesWorkspace } from './components/CommonUtilitiesWorkspace';
import { UpdateCenter } from './components/UpdateCenter';
import { AiComplianceDrawer } from './components/AiComplianceDrawer';
import { AiWorkforceCommandCenter, AiCommandCenterTab } from './components/ai/AiWorkforceCommandCenter';
import { useUiFeedback } from './components/UiFeedback';
import { DeductorModal } from './components/DeductorModal';
import { FilingModal } from './components/FilingModal';
import { ImportModal } from './components/ImportModal';
import { PrintReport } from './components/PrintReport';
import { PrintView } from './components/PrintView';
import { StorageInfoModal } from './components/StorageInfoModal';
import { GlobalSearchPalette } from './components/GlobalSearchPalette';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { UniversalDataImporterModal } from './components/UniversalDataImporterModal';
import { VersionReleaseNotifier, notifyOnceForPendingUpdates } from './components/VersionReleaseNotifier';
import { UniversalImportDestination } from './utils/universalImportEngine';
import { PublicClientSupportPage } from './components/PublicClientSupportPage';
import { AdminSupportPanel } from './components/AdminSupportPanel';
import { GovPortalAccessModal } from './components/GovPortalAccessModal';
import { CA_LOGO_PRIMARY_PATH } from './config/suiteThemes';
import { CaMonogramBadge, SuitePedestalEmblem } from './components/SuitePedestalEmblem';
import {
  Archive,
  ArrowLeftRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  BrainCircuit,
  Building2,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Database,
  FileArchive,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  FolderKanban,
  Gavel,
  GitCompare,
  Globe,
  History,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Library,
  LifeBuoy,
  ListChecks,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  ReceiptText,
  RefreshCw,
  Scale,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Upload,
  Users,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';

function ensureBaselineCalendarAndSync(raw: AppState): AppState {
  const hydrated = hydrateAppState(raw);
  const { deductors, clients } = syncClientsAndDeductors(
    hydrated.deductors || [],
    hydrated.clients || []
  );
  const fy = hydrated.ui.fy || '2026-27';
  const existingCal = hydrated.dueDateCalendar || [];
  const hasFyCal = existingCal.some((c) => c.fy === fy);
  const dueDateCalendar = hasFyCal
    ? existingCal
    : [...existingCal, ...buildDefaultDueDateCalendar(fy)];

  const migrated = runNonDestructiveSchemaMigration({
    ...hydrated,
    deductors,
    clients,
    dueDateCalendar,
  }).state;

  return migrateLegacyDataToCentralMaster(migrated);
}

const ACTIVE_SUITE_SESSION_KEY = 'taxmaster_active_suite';

function isUserSuiteAllowed(user: AppUser | null | undefined, suite: SuiteId): boolean {
  return isUserAuthorizedForSuite(user, suite).authorized;
}

export default function App() {
  const [isPublicSupport, setIsPublicSupport] = useState<boolean>(() =>
    isPublicSupportPathname(window.location.pathname, window.location.search)
  );

  useEffect(() => {
    const syncPublicRoute = () => {
      setIsPublicSupport(
        isPublicSupportPathname(window.location.pathname, window.location.search)
      );
    };
    window.addEventListener('popstate', syncPublicRoute);
    return () => window.removeEventListener('popstate', syncPublicRoute);
  }, []);

  if (isPublicSupport) {
    return (
      <PublicClientSupportPage
        onGoToInternalPortal={() => {
          window.history.pushState({ suite: 'welcome' }, '', '/welcome');
          setIsPublicSupport(false);
        }}
      />
    );
  }

  return <InternalApp />;
}

function InternalApp() {
  const { notify, confirmAction } = useUiFeedback();
  const [state, setState] = useState<AppState>(() => {
    const initial = ensureBaselineCalendarAndSync(loadStoredState());
    return {
      ...initial,
      ui: { ...initial.ui, suite: 'welcome' },
    };
  });
  const [authBootstrapping, setAuthBootstrapping] = useState<boolean>(true);
  const [authenticatedUser, setAuthenticatedUser] = useState<AppUser | null>(null);
  const [bootstrapFirm, setBootstrapFirm] = useState<FirmInfo | null>(null);
  const [showDefaultAdminHint, setShowDefaultAdminHint] = useState<boolean>(false);
  const [openingSuiteId, setOpeningSuiteId] = useState<SuiteId | null>(null);
  const [suiteSubFocus, setSuiteSubFocus] = useState<{
    suite: SuiteId;
    subItemId: string;
    subAction?: SuiteSubAction;
    seq: number;
  } | null>(null);
  const openingInFlightRef = useRef<boolean>(false);
  const [lockReason, setLockReason] = useState<string | undefined>(undefined);
  const [serverRevision, setServerRevision] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [storageModalOpen, setStorageModalOpen] = useState<boolean>(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState<boolean>(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState<boolean>(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState<boolean>(false);
  const [universalImportOpen, setUniversalImportOpen] = useState<boolean>(false);
  const [adminSupportModalOpen, setAdminSupportModalOpen] = useState<boolean>(false);
  const [govPortalModalOpen, setGovPortalModalOpen] = useState<boolean>(false);
  const [openSupportCount, setOpenSupportCount] = useState<number>(0);
  const [recentSearchRecords, setRecentSearchRecords] = useState<RecentlyAccessedRecord[]>([]);
  const [pendingUpdatesCount, setPendingUpdatesCount] = useState<number>(0);
  const [readAlertKeys, setReadAlertKeys] = useState<Set<string>>(() => new Set());
  const [welcomeSection, setWelcomeSection] = useState<'dashboard' | 'ai_workforce'>(() =>
    window.location.pathname === '/ai-workforce' ? 'ai_workforce' : 'dashboard'
  );
  const [aiWorkforceInitialTab, setAiWorkforceInitialTab] = useState<AiCommandCenterTab>('assistant');
  const [welcomeSidebarCollapsed, setWelcomeSidebarCollapsed] = useState<boolean>(false);

  // Print Preview / Upgraded Print Mode
  const [isPrintPreview, setIsPrintPreview] = useState<boolean>(false);
  const [printInitialTab, setPrintInitialTab] = useState<NavTab | 'tds_report'>('filing');
  const [printTdsReport, setPrintTdsReport] = useState<TdsReportType>('fy_summary');
  const [printTdsFilters, setPrintTdsFilters] = useState<TdsReconFilters | undefined>(undefined);

  // Modals state
  const [deductorModalOpen, setDeductorModalOpen] = useState(false);
  const [editingDeductor, setEditingDeductor] = useState<Deductor | null>(null);
  const [isNewDeductor, setIsNewDeductor] = useState(false);

  const [filingModalOpen, setFilingModalOpen] = useState(false);
  const [editingFiling, setEditingFiling] = useState<FilingRecord | null>(null);
  const [isNewFiling, setIsNewFiling] = useState(false);
  const [filingModalInitialTab, setFilingModalInitialTab] = useState<
    'details' | 'calculator' | 'notes'
  >('details');
  const [highlightedFilingId, setHighlightedFilingId] = useState<string | null>(
    null
  );

  const [importData, setImportData] = useState<ExcelImportData | null>(null);
  const [vaultGateInfo, setVaultGateInfo] = useState<{
    suiteName: string;
    reason?: string;
  } | null>(null);

  const isPushingToServer = useRef(false);
  const pendingRouteRef = useRef<SuiteId | null>(null);
  const tdsExcelInputRef = useRef<HTMLInputElement>(null);
  const latestPendingSaveStateRef = useRef<AppState | null>(null);
  const activeSavePromiseRef = useRef<Promise<void> | null>(null);
  const hasDirtyUnsyncedStateRef = useRef<boolean>(false);
  const authenticatedUserRef = useRef<AppUser | null>(null);

  useEffect(() => {
    authenticatedUserRef.current = authenticatedUser;
  }, [authenticatedUser]);

  const LAST_SYNCED_UID_KEY = 'taxmaster_last_synced_uid';

  const refreshSupportSummary = useCallback(async () => {
    const res = await fetchSupportSummary();
    if (res.success && typeof res.openCount === 'number') {
      setOpenSupportCount(res.openCount);
    }
  }, []);

  const refreshPendingUpdates = useCallback(async () => {
    const upd = await fetchUpdateCenterStatus();
    if (upd?.success && Array.isArray(upd.packages)) {
      const count = notifyOnceForPendingUpdates(upd.packages, notify);
      setPendingUpdatesCount(count);
    }
  }, [notify]);

  useEffect(() => {
    if (!authenticatedUser) return;
    const timer = setInterval(() => {
      void refreshPendingUpdates();
    }, 45000);
    return () => clearInterval(timer);
  }, [authenticatedUser, refreshPendingUpdates]);

  const hydrateFromServerSession = useCallback(
    async (resolvedSuite: SuiteId = 'welcome', sessionUser?: AppUser | null) => {
      setIsSyncing(true);
      const [res, info, idbMirror, cloudPulled] = await Promise.all([
        fetchServerState(),
        fetchServerInfo(),
        loadDurableIndexedDbMirror().catch(() => null),
        pullClientMasterWorkspaceFromCloud().catch(() => null),
      ]);
      if (info) setServerInfo(info);

      const effectiveUser = sessionUser || authenticatedUserRef.current;
      let lastSyncedUid: string | null = null;
      try {
        lastSyncedUid = localStorage.getItem(LAST_SYNCED_UID_KEY);
        if (effectiveUser?.id) {
          localStorage.setItem(LAST_SYNCED_UID_KEY, effectiveUser.id);
        }
      } catch {
        lastSyncedUid = null;
      }

      const localStored = loadStoredState();
      const candidateLocal =
        hasMeaningfulAppState(idbMirror) &&
        (!hasMeaningfulAppState(localStored) ||
          (idbMirror?.clients?.length || 0) >= (localStored.clients?.length || 0))
          ? idbMirror
          : localStored;

      const serverData = res.success && res.data && typeof res.data === 'object' ? res.data : null;
      const serverHasData = hasMeaningfulAppState(serverData);
      const localHasData = hasMeaningfulAppState(candidateLocal);
      const allowLocalRecovery =
        localHasData &&
        (!serverHasData ||
          (effectiveUser && (!lastSyncedUid || lastSyncedUid === effectiveUser.id)) ||
          isAdminUser(effectiveUser));

      if (serverData) {
        let merged = ensureBaselineCalendarAndSync(serverData);
        const scopedAllowed = effectiveUser
          ? resolveEffectiveAllowedClientCodes(effectiveUser, merged)
          : new Set<string>();

        if (allowLocalRecovery && candidateLocal) {
          const preClientCount = (merged.clients || []).length;
          const preDocCount = (merged.centralDocuments || []).length + (merged.documentIntelligenceRecords || []).length;
          merged = ensureBaselineCalendarAndSync(
            mergeStatesNonDestructively(merged, candidateLocal, {
              allowedClientCodes: isAdminUser(effectiveUser) ? 'ALL' : scopedAllowed,
            })
          );
          const postClientCount = (merged.clients || []).length;
          const postDocCount = (merged.centralDocuments || []).length + (merged.documentIntelligenceRecords || []).length;
          if (!serverHasData || postClientCount > preClientCount || postDocCount > preDocCount) {
            void saveServerState(merged);
          }
        }

        if (cloudPulled) {
          const withCloud = mergeCloudWorkspaceIntoAppState(merged, cloudPulled);
          if (withCloud !== merged) {
            merged = ensureBaselineCalendarAndSync(withCloud);
            void saveServerState(merged);
          }
        }

        const targetState: AppState = {
          ...merged,
          ui: { ...merged.ui, suite: resolvedSuite },
        };
        setState(targetState);
        if (res.revision) setServerRevision(res.revision);
        saveState(targetState);
      } else {
        setState((prev) => {
          const base = allowLocalRecovery && candidateLocal ? ensureBaselineCalendarAndSync(candidateLocal) : prev;
          const next = cloudPulled ? ensureBaselineCalendarAndSync(mergeCloudWorkspaceIntoAppState(base, cloudPulled)) : base;
          saveState(next);
          if (hasMeaningfulAppState(next)) {
            void saveServerState(next);
          }
          return {
            ...next,
            ui: { ...next.ui, suite: resolvedSuite },
          };
        });
      }
      await Promise.all([refreshPendingUpdates(), refreshSupportSummary()]);
      setIsSyncing(false);
    },
    [refreshPendingUpdates, refreshSupportSummary]
  );

  // Initial server auth bootstrap & protected URL restoration
  useEffect(() => {
    let mounted = true;
    async function initAuthAndSync() {
      const parsed = parseSuiteFromPathname(window.location.pathname);
      let intendedSuite: SuiteId = 'welcome';

      if (!parsed.valid) {
        notify('Requested suite URL is invalid or disabled. Redirected to Welcome Screen.', 'warning');
        window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
        try {
          sessionStorage.removeItem(ACTIVE_SUITE_SESSION_KEY);
        } catch {
          // ignore
        }
      } else if (parsed.suite && parsed.suite !== 'welcome') {
        intendedSuite = parsed.suite;
      } else {
        try {
          const savedSuite = sessionStorage.getItem(ACTIVE_SUITE_SESSION_KEY) as SuiteId | null;
          if (savedSuite && getSuiteRegistryEntry(savedSuite)?.enabled) {
            intendedSuite = savedSuite;
          }
        } catch {
          // ignore
        }
      }

      pendingRouteRef.current = intendedSuite;

      const bootstrap = await fetchAuthBootstrap();
      if (!mounted) return;

      if (bootstrap) {
        setBootstrapFirm(bootstrap.firm);
        setShowDefaultAdminHint(Boolean(bootstrap.showDefaultAdminHint));

        if (bootstrap.authenticated && bootstrap.user) {
          setAuthenticatedUser(bootstrap.user);
          let resolvedSuite: SuiteId = 'welcome';

          if (intendedSuite !== 'welcome') {
            const authCheck = await authorizeSuiteApi(intendedSuite);
            if (!mounted) return;
            if (authCheck.authorized) {
              resolvedSuite = intendedSuite;
              try {
                sessionStorage.setItem(ACTIVE_SUITE_SESSION_KEY, resolvedSuite);
              } catch {
                // ignore
              }
              window.history.replaceState(
                { suite: resolvedSuite },
                '',
                getSuiteRoute(resolvedSuite)
              );
            } else {
              notify(
                authCheck.error ||
                  `Access Locked: You are not authorized to access ${getSuiteRegistryEntry(intendedSuite)?.name || intendedSuite}.`,
                'warning'
              );
              try {
                sessionStorage.removeItem(ACTIVE_SUITE_SESSION_KEY);
              } catch {
                // ignore
              }
              window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
            }
          } else {
            const keepAiPath = window.location.pathname === '/ai-workforce';
            const candidateLanding =
              !keepAiPath &&
              window.location.pathname === '/' &&
              bootstrap.user.defaultLandingSuite &&
              bootstrap.user.defaultLandingSuite !== 'welcome' &&
              isUserAuthorizedForSuite(bootstrap.user, bootstrap.user.defaultLandingSuite).authorized
                ? bootstrap.user.defaultLandingSuite
                : null;
            if (candidateLanding) {
              const landCheck = await authorizeSuiteApi(candidateLanding);
              if (!mounted) return;
              if (landCheck.authorized) {
                resolvedSuite = candidateLanding;
                try {
                  sessionStorage.setItem(ACTIVE_SUITE_SESSION_KEY, resolvedSuite);
                } catch {
                  // ignore
                }
                window.history.replaceState(
                  { suite: resolvedSuite },
                  '',
                  getSuiteRoute(resolvedSuite)
                );
              } else {
                window.history.replaceState({ suite: 'welcome', section: 'dashboard' }, '', '/welcome');
              }
            } else {
              window.history.replaceState(
                { suite: 'welcome', section: keepAiPath ? 'ai_workforce' : 'dashboard' },
                '',
                keepAiPath ? '/ai-workforce' : '/welcome'
              );
            }
          }

          pendingRouteRef.current = null;
          authenticatedUserRef.current = bootstrap.user;
          await hydrateFromServerSession(resolvedSuite, bootstrap.user);
        } else {
          setStoredAuthToken(null);
          setAuthenticatedUser(null);
        }
      }

      if (mounted) {
        setAuthBootstrapping(false);
      }
    }

    void initAuthAndSync();
    return () => {
      mounted = false;
    };
  }, [hydrateFromServerSession, notify]);

  const flushPendingServerSave = useCallback(async () => {
    if (!authenticatedUserRef.current) return;
    if (activeSavePromiseRef.current) {
      await activeSavePromiseRef.current.catch(() => {});
    }
    while (latestPendingSaveStateRef.current && authenticatedUserRef.current) {
      const snapshotToPush = latestPendingSaveStateRef.current;
      latestPendingSaveStateRef.current = null;
      isPushingToServer.current = true;
      setIsSyncing(true);
      const pushTask = saveServerState(snapshotToPush)
        .then((res) => {
          if (res.success) {
            hasDirtyUnsyncedStateRef.current = false;
            if (res.revision) setServerRevision(res.revision);
            if (res.updatedUser) {
              setAuthenticatedUser((prev) =>
                prev && prev.id === res.updatedUser?.id ? res.updatedUser : prev
              );
            }
          } else {
            if (
              res.code === 'SESSION_REVOKED' ||
              res.error?.includes('HTTP 401') ||
              res.error?.includes('HTTP 403')
            ) {
              notify(
                res.error || 'Your workspace session was revoked or suspended by an Administrator.',
                'warning'
              );
              return;
            }
            if (res.error) {
              notify(
                `${res.error} — Saved locally in durable cache and queued for retry.`,
                'warning'
              );
            }
          }
        })
        .finally(() => {
          isPushingToServer.current = false;
          setIsSyncing(false);
        });
      activeSavePromiseRef.current = pushTask;
      await pushTask;
      activeSavePromiseRef.current = null;
    }
  }, [notify]);

  const handleLockWorkspace = useCallback(
    async (reason?: string) => {
      try {
        await Promise.race([
          flushPendingServerSave(),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } catch {
        // Proceed with lock if server unreachable
      }
      try {
        sessionStorage.removeItem(ACTIVE_SUITE_SESSION_KEY);
      } catch {
        // ignore
      }
      pendingRouteRef.current = null;
      setAuthenticatedUser(null);
      setLockReason(reason);
      setIsPrintPreview(false);
      setAiDrawerOpen(false);
      setStorageModalOpen(false);
      setGlobalSearchOpen(false);
      setShortcutsModalOpen(false);
      setAdminSupportModalOpen(false);
      setRecentSearchRecords([]);
      setOpenSupportCount(0);
      setState((prev) => ({
        ...prev,
        ui: { ...prev.ui, suite: 'welcome' },
      }));
      window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
      void logoutFromServerApi().then(async () => {
        const b = await fetchAuthBootstrap();
        if (b) setShowDefaultAdminHint(Boolean(b.showDefaultAdminHint));
      });
    },
    [flushPendingServerSave]
  );

  const pushToServerDebounced = useCallback(
    (newState: AppState) => {
      saveState(newState);
      hasDirtyUnsyncedStateRef.current = true;
      latestPendingSaveStateRef.current = newState;
      if (!authenticatedUserRef.current) return;
      try {
        localStorage.setItem(LAST_SYNCED_UID_KEY, authenticatedUserRef.current.id);
      } catch {
        // ignore
      }
      tryAutoPushClientWorkspaceToCloud(newState);
      if (!activeSavePromiseRef.current) {
        void flushPendingServerSave();
      }
    },
    [flushPendingServerSave]
  );

  useEffect(() => {
    const handleBeforeUnload = () => {
      const pending = latestPendingSaveStateRef.current;
      if (hasDirtyUnsyncedStateRef.current && authenticatedUserRef.current && pending) {
        saveState(pending);
        void saveServerState(pending, { keepalive: true });
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    if (!authenticatedUser) return;
    const timer = setInterval(async () => {
      if (isPushingToServer.current || hasDirtyUnsyncedStateRef.current) return;
      const res = await fetchServerState();
      if (!res.success && (res.status === 401 || res.status === 403)) {
        void handleLockWorkspace(
          res.error || 'Your workspace session was revoked or suspended by an Administrator.'
        );
        return;
      }
      if (res.success && res.revision !== undefined) {
        if (res.revision > serverRevision && res.data) {
          const synced = ensureBaselineCalendarAndSync(res.data);
          const syncedMe = (synced.appUsers || []).find((u) => u.id === authenticatedUser.id);
          if (syncedMe && !isUserAccountLoginAllowed(syncedMe).allowed) {
            void handleLockWorkspace(
              isUserAccountLoginAllowed(syncedMe).reason ||
                'Your operator account access was suspended or expired.'
            );
            return;
          }
          setServerRevision(res.revision);
          setState((prev) => {
            const next = { ...synced, ui: { ...synced.ui, suite: prev.ui.suite } };
            saveState(next);
            return next;
          });
        }
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [authenticatedUser, serverRevision, handleLockWorkspace]);

  const appendLog = (
    prevLogs: ActivityLogEntry[] | undefined,
    module: ActivityLogEntry['module'],
    summary: string,
    code?: string
  ): ActivityLogEntry[] => {
    const entry: ActivityLogEntry = {
      id: uid(),
      timestamp: new Date().toISOString(),
      module,
      code,
      summary,
    };
    return [entry, ...(prevLogs || [])].slice(0, 200);
  };

  const updateStateAndSync = (updater: (prev: AppState) => AppState) => {
    setState((prev) => {
      let next = updater(prev);
      // Centralized non-admin creator auto-allocation for newly created clients across ALL suites
      const actor = authenticatedUserRef.current;
      if (actor?.id) {
        const prevCodes = new Set((prev.clients || []).map((c) => String(c.code || '').toUpperCase()));
        const addedClients = (next.clients || []).filter(
          (c) => c.code && !prevCodes.has(String(c.code).toUpperCase())
        );
        if (addedClients.length > 0) {
          const addedCodes = addedClients.map((c) => String(c.code).toUpperCase());
          next = {
            ...next,
            clients: (next.clients || []).map((c: any) =>
              addedCodes.includes(String(c.code || '').toUpperCase()) && !c.createdByUserId
                ? { ...c, createdByUserId: actor.id }
                : c
            ),
            appUsers: (next.appUsers || []).map((u) => {
              if (u.id !== actor.id || u.clientAllocation?.mode === 'all') return u;
              const mergedAlloc = Array.from(
                new Set([...(u.clientAllocation?.clientCodes || []), ...addedCodes])
              );
              const mergedAllowed = Array.from(
                new Set([...(u.allowedClientCodes || []), ...addedCodes])
              );
              return {
                ...u,
                allowedClientCodes: mergedAllowed,
                clientAllocation: u.clientAllocation
                  ? { ...u.clientAllocation, clientCodes: mergedAlloc }
                  : { mode: 'selected', clientCodes: mergedAlloc, clientGroupIds: [], departments: [] },
              };
            }),
          };
        }
      }
      pushToServerDebounced(next);
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.classList.remove('dark');
  }, [state.ui.theme]);

  const currentUser = useMemo(() => {
    if (!authenticatedUser) return null;
    const syncedRecord = (state.appUsers || []).find((u) => u.id === authenticatedUser.id);
    if (syncedRecord) {
      return isUserAccountLoginAllowed(syncedRecord).allowed ? syncedRecord : null;
    }
    return isUserAccountLoginAllowed(authenticatedUser).allowed ? authenticatedUser : null;
  }, [authenticatedUser, state.appUsers]);

  useEffect(() => {
    if (isAdminUser(currentUser)) {
      void refreshSupportSummary();
    } else {
      setOpenSupportCount(0);
    }
  }, [currentUser, refreshSupportSummary]);

  const establishSessionForUser = useCallback(
    async (user: AppUser) => {
      setShowDefaultAdminHint(false);
      authenticatedUserRef.current = user;
      setAuthenticatedUser(user);
      setLockReason(undefined);
      setIsPrintPreview(false);

      const intended = pendingRouteRef.current || 'welcome';
      pendingRouteRef.current = null;
      let resolvedSuite: SuiteId = 'welcome';

      if (intended !== 'welcome') {
        const authCheck = await authorizeSuiteApi(intended);
        if (authCheck.authorized) {
          resolvedSuite = intended;
          try {
            sessionStorage.setItem(ACTIVE_SUITE_SESSION_KEY, resolvedSuite);
          } catch {
            // ignore
          }
          window.history.replaceState({ suite: resolvedSuite }, '', getSuiteRoute(resolvedSuite));
        } else {
          notify(
            authCheck.error ||
              `Access Locked: Your account (${user.role}) does not have permission for ${getSuiteRegistryEntry(intended)?.name || intended}.`,
            'warning'
          );
          try {
            sessionStorage.removeItem(ACTIVE_SUITE_SESSION_KEY);
          } catch {
            // ignore
          }
          window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
        }
      } else {
        const keepAiPath = window.location.pathname === '/ai-workforce';
        const candidateLanding =
          !keepAiPath &&
          user.defaultLandingSuite &&
          user.defaultLandingSuite !== 'welcome' &&
          isUserAuthorizedForSuite(user, user.defaultLandingSuite).authorized
            ? user.defaultLandingSuite
            : null;
        if (candidateLanding) {
          const landCheck = await authorizeSuiteApi(candidateLanding);
          if (landCheck.authorized) {
            resolvedSuite = candidateLanding;
            try {
              sessionStorage.setItem(ACTIVE_SUITE_SESSION_KEY, resolvedSuite);
            } catch {
              // ignore
            }
            window.history.replaceState(
              { suite: resolvedSuite },
              '',
              getSuiteRoute(resolvedSuite)
            );
          } else {
            window.history.replaceState({ suite: 'welcome', section: 'dashboard' }, '', '/welcome');
          }
        } else {
          window.history.replaceState(
            { suite: 'welcome', section: keepAiPath ? 'ai_workforce' : 'dashboard' },
            '',
            keepAiPath ? '/ai-workforce' : '/welcome'
          );
        }
      }

      await hydrateFromServerSession(resolvedSuite, user);

      setState((prev) => {
        const next: AppState = {
          ...prev,
          ui: { ...prev.ui, suite: resolvedSuite },
          auditLogs: appendLog(
            prev.auditLogs,
            'Security',
            `Operator ${user.name} (@${user.username || user.email.split('@')[0]}) unlocked workspace`
          ),
        };
        saveState(next);
        void saveServerState(next).then((sRes) => {
          if (sRes.success && sRes.revision) setServerRevision(sRes.revision);
        });
        return next;
      });
    },
    [hydrateFromServerSession, notify]
  );

  const handleAuthenticateUser = async (
    loginId: string,
    password: string,
    preferredSuite?: SuiteId
  ): Promise<{ ok: boolean; error?: string }> => {
    const loginRes = await loginWithServerApi(loginId, password);
    if (!loginRes.success || !loginRes.user) {
      return {
        ok: false,
        error: loginRes.error || 'Invalid credentials or inactive operator account.',
      };
    }

    if (preferredSuite && !pendingRouteRef.current) {
      pendingRouteRef.current = preferredSuite;
    }

    await establishSessionForUser(loginRes.user);
    return { ok: true };
  };

  useEffect(() => {
    const timeoutMins = currentUser?.lockTimeoutMinutes ?? 0;
    if (!currentUser || timeoutMins <= 0) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const resetTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        handleLockWorkspace(
          `Session auto-locked after ${timeoutMins} minute(s) of inactivity.`
        );
      }, timeoutMins * 60 * 1000);
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'mousedown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [currentUser, handleLockWorkspace]);

  /* ---------------- CENTRALIZED SUITE LOCKING & NAVIGATION ---------------- */
  const handleBackToWelcome = useCallback((pushHistory = true) => {
    setIsPrintPreview(false);
    setSuiteSubFocus(null);
    setWelcomeSection('dashboard');
    try {
      sessionStorage.removeItem(ACTIVE_SUITE_SESSION_KEY);
    } catch {
      // ignore
    }
    if (pushHistory && window.location.pathname !== '/welcome') {
      window.history.pushState({ suite: 'welcome', section: 'dashboard' }, '', '/welcome');
    }
    setState((prev) => {
      const next: AppState = {
        ...prev,
        ui: { ...prev.ui, suite: 'welcome' },
      };
      pushToServerDebounced(next);
      return next;
    });
  }, [pushToServerDebounced]);

  const handleOpenAiWorkforce = useCallback(
    (initialTab: AiCommandCenterTab = 'assistant') => {
      setIsPrintPreview(false);
      setSuiteSubFocus(null);
      setAiWorkforceInitialTab(initialTab);
      setWelcomeSection('ai_workforce');
      try {
        sessionStorage.removeItem(ACTIVE_SUITE_SESSION_KEY);
      } catch {
        // ignore
      }
      if (window.location.pathname !== '/ai-workforce') {
        window.history.pushState({ suite: 'welcome', section: 'ai_workforce' }, '', '/ai-workforce');
      }
      setState((prev) => {
        if ((prev.ui.suite || 'welcome') === 'welcome') return prev;
        const next: AppState = {
          ...prev,
          ui: { ...prev.ui, suite: 'welcome' },
        };
        pushToServerDebounced(next);
        return next;
      });
    },
    [pushToServerDebounced]
  );

  const handleOpenSuite = useCallback(
    async (
      suite: SuiteId,
      subTab?: string,
      options?: {
        pushHistory?: boolean;
        overrideClientCode?: string;
        allowSuiteSwitch?: boolean;
        overrideFy?: string;
        overrideQuarter?: QuarterKey;
        overrideAct?: '1961' | '2025';
        overrideTdsForm?: string;
        keepSubFocus?: boolean;
      }
    ) => {
      if (suite === 'welcome') {
        handleBackToWelcome(options?.pushHistory ?? true);
        return;
      }
      if (!currentUser) {
        notify('Session locked. Sign in with valid operator credentials first.', 'warning');
        return;
      }

      const registryEntry = getSuiteRegistryEntry(suite);
      if (!registryEntry || !registryEntry.enabled) {
        notify('Requested suite is not enabled.', 'warning');
        return;
      }

      const currentLocked = state.ui.suite || 'welcome';
      if (currentLocked !== 'welcome' && suite !== currentLocked && !options?.allowSuiteSwitch) {
        notify(
          'Active Suite Lock: Click "← BACK TO WELCOME SCREEN" before opening another suite.',
          'warning'
        );
        return;
      }

      const clientAuthCheck = isUserAuthorizedForSuite(currentUser, suite);
      if (!clientAuthCheck.authorized) {
        notify(
          clientAuthCheck.reason ||
            `Access Locked: Your operator login (${currentUser.name} · ${currentUser.role}) does not have permission for this suite.`,
          'warning'
        );
        return;
      }

      // Prevent duplicate concurrent opening / double-click requests
      if (openingInFlightRef.current) {
        return;
      }

      // Server-side authorization gate before opening a suite from Welcome or direct URL
      if (suite !== currentLocked) {
        openingInFlightRef.current = true;
        setOpeningSuiteId(suite);
        try {
          const srvAuth = await authorizeSuiteApi(suite);
          if (!srvAuth.authorized) {
            notify(
              srvAuth.error ||
                `Server Security Gate: Access to ${registryEntry.name} is locked for your role.`,
              'warning'
            );
            window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
            return;
          }
        } catch {
          notify(`Unable to open ${registryEntry.name}. Please verify connection and retry.`, 'error');
          window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
          return;
        } finally {
          openingInFlightRef.current = false;
          setOpeningSuiteId(null);
        }
      }

      setIsPrintPreview(false);
      if (!options?.keepSubFocus) {
        setSuiteSubFocus(null);
      }
      try {
        sessionStorage.setItem(ACTIVE_SUITE_SESSION_KEY, suite);
      } catch {
        // ignore
      }
      const targetRoute = getSuiteRoute(suite);
      if ((options?.pushHistory ?? true) && window.location.pathname !== targetRoute) {
        window.history.pushState({ suite }, '', targetRoute);
      }

      updateStateAndSync((prev) => {
        const prevSuite = prev.ui.suite || 'welcome';
        if (prevSuite !== 'welcome' && suite !== prevSuite && !options?.allowSuiteSwitch) {
          return prev;
        }
        const resolvedFy = options?.overrideFy || prev.ui.fy;
        const resolvedActMode =
          options?.overrideAct === '2025'
            ? 'ty'
            : options?.overrideAct === '1961'
            ? 'fy'
            : options?.overrideFy
            ? is2025Act(resolvedFy, prev.ui.yearMode || 'fy')
              ? 'ty'
              : 'fy'
            : prev.ui.yearMode;

        const nextUi = {
          ...prev.ui,
          suite,
          fy: resolvedFy,
          ty: tyOf(resolvedFy),
          yearMode: resolvedActMode,
          ...(options?.overrideQuarter ? { qtab: options.overrideQuarter } : {}),
          ...(options?.overrideClientCode !== undefined
            ? { client: options.overrideClientCode }
            : {}),
        };
        if (nextUi.client && !isClientCodeAllowedForUser(currentUser, prev, nextUi.client)) {
          nextUi.client = '';
        }
        // Strict suite client isolation: clear ui.client only when switching into GST/IT/TDS where client belongs strictly to that module
        if (
          nextUi.client &&
          suite !== 'utilities' &&
          suite !== 'updates' &&
          suite !== 'accounting' &&
          suite !== 'banking' &&
          suite !== 'proformas' &&
          suite !== 'audit' &&
          suite !== 'payroll' &&
          suite !== 'mis' &&
          suite !== 'global_tax' &&
          suite !== 'company_tax'
        ) {
          const cm = (prev.clients || []).find((c) => c.code === nextUi.client);
          const ded = prev.deductors.find((d) => d.code === nextUi.client);
          let belongs = true;
          if (suite === 'tds') {
            belongs = Boolean(ded) || cm?.suitesActive?.tds === true;
          } else if (suite === 'incometax') {
            belongs =
              cm?.suitesActive?.incometax === true ||
              (prev.itrFilings || []).some((i) => i.code === nextUi.client) ||
              (prev.taxComputations || []).some((c) => c.code === nextUi.client) ||
              (prev.itImports || []).some((im) => im.code === nextUi.client);
          } else if (suite === 'gst') {
            belongs =
              cm?.suitesActive?.gst === true ||
              Boolean(cm?.gstin) ||
              Boolean(ded?.gstin) ||
              (prev.gstReturns || []).some((g) => g.code === nextUi.client) ||
              (prev.gstRegistrations || []).some((g) => g.code === nextUi.client);
          }
          if (!belongs) {
            nextUi.client = '';
          }
        }
        const allowedModList =
          !isAdminUser(currentUser) &&
          Array.isArray(currentUser?.assignedModules?.[suite]) &&
          currentUser.assignedModules![suite]!.length > 0
            ? currentUser.assignedModules![suite]!
            : null;
        const pickAllowedSubTab = (desired: string): string =>
          allowedModList && !allowedModList.includes(desired) ? allowedModList[0] : desired;

        if (suite === 'gst') {
          nextUi.gstTab = pickAllowedSubTab(
            subTab || (nextUi.gstTab === 'welcome' ? 'dashboard' : nextUi.gstTab) || 'dashboard'
          );
        }
        if (suite === 'incometax') {
          nextUi.itTab = pickAllowedSubTab(
            subTab || (nextUi.itTab === 'welcome' ? 'dashboard' : nextUi.itTab) || 'dashboard'
          );
        }
        if (suite === 'tds' && (subTab || allowedModList)) {
          const resolvedTdsSub = pickAllowedSubTab(subTab || nextUi.tdsSubView || 'home');
          nextUi.tdsSubView = resolvedTdsSub;
          if (
            ['home', 'overview', 'filing', 'deductors', 'documents', 'summary', 'notifications'].includes(
              resolvedTdsSub
            )
          ) {
            nextUi.tab = resolvedTdsSub as NavTab;
          }
          if (options?.overrideTdsForm !== undefined) {
            nextUi.form = options.overrideTdsForm;
            nextUi.status = '';
          } else if (resolvedTdsSub === 'filing' && options?.allowSuiteSwitch) {
            nextUi.form = 'all';
            nextUi.status = '';
          }
        }
        if (suite === 'accounting') {
          nextUi.accountingTab = pickAllowedSubTab(subTab || nextUi.accountingTab || 'dashboard');
        }
        if (suite === 'banking') {
          nextUi.bankingTab = pickAllowedSubTab(subTab || nextUi.bankingTab || 'dashboard');
        }
        if (suite === 'proformas') {
          nextUi.proformaTab = pickAllowedSubTab(subTab || nextUi.proformaTab || 'catalog');
        }
        if (suite === 'audit') {
          nextUi.auditTab = pickAllowedSubTab(subTab || nextUi.auditTab || 'dashboard');
        }
        if (suite === 'payroll') {
          nextUi.payrollTab = pickAllowedSubTab(subTab || nextUi.payrollTab || 'dashboard');
        }
        if (suite === 'mis') {
          nextUi.misTab = pickAllowedSubTab(subTab || nextUi.misTab || 'dashboard');
        }
        if (suite === 'global_tax') {
          nextUi.globalTaxTab = pickAllowedSubTab(subTab || nextUi.globalTaxTab || 'residency');
        }
        if (suite === 'company_tax') {
          nextUi.companyTaxTab = pickAllowedSubTab(subTab || nextUi.companyTaxTab || 'dashboard');
        }
        if (suite === 'utilities' && (subTab || allowedModList)) {
          nextUi.utilTab = pickAllowedSubTab(subTab || nextUi.utilTab || 'welcome');
        }
        if (suite === 'updates') {
          nextUi.updateTab = pickAllowedSubTab(subTab || nextUi.updateTab || 'overview');
        }
        return { ...prev, ui: nextUi };
      });
    },
    [currentUser, handleBackToWelcome, notify, state.ui.suite]
  );

  const handleSuiteMenuSelect = useCallback(
    (
      suiteId: Exclude<SuiteId, 'welcome'>,
      menuId: string,
      subAction?: SuiteSubAction,
      subItemId?: string
    ) => {
      if (
        currentUser &&
        !isAdminUser(currentUser) &&
        Array.isArray(currentUser.assignedModules?.[suiteId]) &&
        currentUser.assignedModules![suiteId]!.length > 0 &&
        !currentUser.assignedModules![suiteId]!.includes(menuId)
      ) {
        notify(
          `Sub-module "${menuId}" is restricted by Administrator governance for your role.`,
          'warning'
        );
        return;
      }
      void handleOpenSuite(suiteId, menuId, {
        keepSubFocus: Boolean(subItemId || subAction),
        overrideTdsForm: subAction?.kind === 'tds_form' ? subAction.value : undefined,
      });
      if (subItemId || subAction) {
        setSuiteSubFocus({
          suite: suiteId,
          subItemId: subItemId || menuId,
          subAction,
          seq: Date.now(),
        });
      } else {
        setSuiteSubFocus(null);
      }
    },
    [currentUser, handleOpenSuite, notify]
  );

  const handleSwitchToUpdateCenter = useCallback(() => {
    if (!currentUser) {
      notify('Session locked. Sign in with valid operator credentials first.', 'warning');
      return;
    }
    const auth = isUserAuthorizedForSuite(currentUser, 'updates');
    if (!auth.authorized) {
      notify(
        auth.reason || 'Access Locked: Update Center requires authorized administrator permissions.',
        'warning'
      );
      return;
    }
    void handleOpenSuite('updates', 'overview', { allowSuiteSwitch: true });
  }, [currentUser, handleOpenSuite, notify]);

  const handleNavigateToImportDestination = useCallback(
    (dest: UniversalImportDestination) => {
      if (!currentUser) return;
      const auth = isUserAuthorizedForSuite(currentUser, dest.suiteId);
      if (!auth.authorized) {
        notify(
          auth.reason || `Imported to Vault. Access to ${dest.suiteId.toUpperCase()} is locked for your role.`,
          'warning'
        );
        return;
      }
      if (dest.suiteId === 'tds' && dest.recordId) {
        setHighlightedFilingId(dest.recordId);
      }
      void handleOpenSuite(dest.suiteId, dest.subTab, {
        allowSuiteSwitch: true,
        overrideClientCode: dest.clientCode,
        overrideFy: dest.fy,
        overrideQuarter: dest.quarter,
        overrideAct: dest.act,
      });
    },
    [currentUser, handleOpenSuite, notify]
  );

  // Browser Back / Forward URL guard to prevent unauthorized or cross-suite route bypass
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseSuiteFromPathname(window.location.pathname);
      if (!authenticatedUser) {
        if (!parsed.valid) {
          window.history.replaceState({ suite: 'welcome' }, '', '/welcome');
        } else {
          pendingRouteRef.current = parsed.suite || 'welcome';
        }
        return;
      }

      const currentLocked = state.ui.suite || 'welcome';
      if (!parsed.valid) {
        notify('Invalid suite URL blocked by navigation guard.', 'warning');
        window.history.replaceState({ suite: currentLocked }, '', getSuiteRoute(currentLocked));
        return;
      }

      const target = parsed.suite || 'welcome';
      if (target === 'welcome') {
        if (window.location.pathname === '/ai-workforce') {
          setWelcomeSection('ai_workforce');
          setState((prev) => ({ ...prev, ui: { ...prev.ui, suite: 'welcome' } }));
        } else {
          handleBackToWelcome(false);
        }
        return;
      }

      if (currentLocked !== 'welcome' && target !== currentLocked) {
        notify(
          'Cross-suite navigation blocked. Click "← BACK TO WELCOME SCREEN" first.',
          'warning'
        );
        window.history.replaceState({ suite: currentLocked }, '', getSuiteRoute(currentLocked));
        return;
      }

      void handleOpenSuite(target, undefined, { pushHistory: false });
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [authenticatedUser, handleBackToWelcome, handleOpenSuite, notify, state.ui.suite]);

  // Global Keyboard Shortcut Manager (Ctrl+Alt+1..9 / Mac Option, Ctrl+K Search, Esc Dismiss)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.key === 'Escape') {
        if (globalSearchOpen) {
          e.preventDefault();
          setGlobalSearchOpen(false);
          return;
        }
        if (shortcutsModalOpen) {
          e.preventDefault();
          setShortcutsModalOpen(false);
          return;
        }
        if (adminSupportModalOpen) {
          e.preventDefault();
          setAdminSupportModalOpen(false);
          return;
        }
        if (aiDrawerOpen) {
          setAiDrawerOpen(false);
          return;
        }
        if (deductorModalOpen) setDeductorModalOpen(false);
        if (filingModalOpen) setFilingModalOpen(false);
        if (importData) setImportData(null);
        if (storageModalOpen) setStorageModalOpen(false);
        if (isPrintPreview) setIsPrintPreview(false);
        if (vaultGateInfo) setVaultGateInfo(null);
        return;
      }

      if (matchGlobalSearchShortcut(e)) {
        e.preventDefault();
        if (!currentUser) {
          setLockReason('Authentication required to use Global Search (Ctrl+K).');
          notify('Workspace locked. Authenticate first to use Global Search.', 'warning');
          return;
        }
        setGlobalSearchOpen((prev) => !prev);
        return;
      }

      if (matchShortcutsHelpShortcut(e)) {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        return;
      }

      if (matchLockWorkspaceShortcut(e)) {
        e.preventDefault();
        if (currentUser) {
          handleLockWorkspace('Workspace locked via keyboard shortcut (Ctrl+Shift+L).');
        }
        return;
      }

      if (isEditableEventTarget(e.target)) {
        return;
      }

      const slot = matchSuiteShortcutSlot(e);
      if (slot !== null) {
        e.preventDefault();
        e.stopPropagation();

        const targetEntry = SUITE_REGISTRY[slot - 1];
        if (!targetEntry || !targetEntry.enabled) {
          notify(`No application suite is mapped to shortcut ${slot}.`, 'warning');
          return;
        }

        if (!currentUser) {
          setLockReason(`Sign in required to unlock ${targetEntry.name} (Shortcut ${slot}).`);
          notify(`Suite Locked: Authenticate to access ${targetEntry.name}.`, 'warning');
          return;
        }

        const auth = isUserAuthorizedForSuite(currentUser, targetEntry.id);
        if (!auth.authorized) {
          notify(
            auth.reason ||
              `Access Locked: Your operator login (${currentUser.name} · ${currentUser.role}) does not have permission for ${targetEntry.name}.`,
            'warning'
          );
          return;
        }

        const currentLocked = state.ui.suite || 'welcome';
        if (currentLocked === targetEntry.id) {
          notify(`${targetEntry.shortName} is already active.`, 'info');
          return;
        }

        if (currentLocked === 'welcome') {
          notify(`Opening ${targetEntry.shortName}...`, 'info');
        }
        void handleOpenSuite(targetEntry.id, targetEntry.defaultSubTab);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    adminSupportModalOpen,
    aiDrawerOpen,
    currentUser,
    deductorModalOpen,
    filingModalOpen,
    globalSearchOpen,
    handleLockWorkspace,
    handleOpenSuite,
    importData,
    isPrintPreview,
    notify,
    shortcutsModalOpen,
    state.ui.suite,
    storageModalOpen,
    vaultGateInfo,
  ]);

  const recordRecentAccess = useCallback(
    (rec: Omit<RecentlyAccessedRecord, 'accessedAt'>) => {
      if (!state.appSettings?.allowRecentlyAccessedSearch) return;
      setRecentSearchRecords((prev) => {
        const next: RecentlyAccessedRecord = {
          ...rec,
          accessedAt: new Date().toISOString(),
        };
        return [next, ...prev.filter((r) => r.id !== rec.id)].slice(0, 12);
      });
    },
    [state.appSettings?.allowRecentlyAccessedSearch]
  );

  const handleSelectGlobalSearchResult = useCallback(
    (item: GlobalSearchResultItem) => {
      if (!currentUser) {
        notify('Workspace locked. Authenticate first.', 'warning');
        return;
      }
      if (item.suiteLocked) {
        notify(
          item.lockReason || `Access Locked: ${item.suiteName} is restricted for your account.`,
          'warning'
        );
        return;
      }

      const currentLocked = state.ui.suite || 'welcome';
      if (currentLocked !== 'welcome' && item.suiteId !== currentLocked) {
        setGlobalSearchOpen(false);
        void handleOpenSuite(item.suiteId, item.subTab, {
          overrideClientCode: item.clientCode || undefined,
        });
        return;
      }

      if (item.targetFilingId) {
        setHighlightedFilingId(item.targetFilingId);
      }

      recordRecentAccess({
        id: item.id,
        title: item.title,
        recordType: item.recordType,
        maskedIdentifier: item.maskedIdentifier,
        fy: item.fy,
        description: item.description,
        suiteId: item.suiteId,
        subTab: item.subTab,
        clientCode: item.clientCode || undefined,
      });

      setGlobalSearchOpen(false);
      void handleOpenSuite(item.suiteId, item.subTab, {
        overrideClientCode: item.clientCode || undefined,
      });
    },
    [currentUser, handleOpenSuite, notify, recordRecentAccess, state.ui.suite]
  );

  const handleSelectRecentSearch = useCallback(
    (rec: RecentlyAccessedRecord) => {
      if (!currentUser) return;
      const auth = isUserAuthorizedForSuite(currentUser, rec.suiteId);
      if (!auth.authorized) {
        notify(auth.reason || 'Access Locked for your role.', 'warning');
        return;
      }
      setGlobalSearchOpen(false);
      void handleOpenSuite(rec.suiteId, rec.subTab, {
        overrideClientCode: rec.clientCode || undefined,
      });
    },
    [currentUser, handleOpenSuite, notify]
  );

  const handleChangeFY = (fy: string) => {
    updateStateAndSync((prev) => {
      const existingCal = prev.dueDateCalendar || [];
      const hasCal = existingCal.some((c) => c.fy === fy);
      return {
        ...prev,
        dueDateCalendar: hasCal
          ? existingCal
          : [...existingCal, ...buildDefaultDueDateCalendar(fy)],
        ui: {
          ...prev.ui,
          fy,
          ty: tyOf(fy),
        },
      };
    });
  };

  const handleChangeTY = (ty: string) => {
    const mappedFy = fyFromTy(ty);
    updateStateAndSync((prev) => {
      const existingCal = prev.dueDateCalendar || [];
      const hasCal = existingCal.some((c) => c.fy === mappedFy);
      return {
        ...prev,
        dueDateCalendar: hasCal
          ? existingCal
          : [...existingCal, ...buildDefaultDueDateCalendar(mappedFy)],
        ui: {
          ...prev.ui,
          ty,
          fy: mappedFy,
        },
      };
    });
  };

  const handleToggleYearMode = (yearMode: 'fy' | 'ty') => {
    updateStateAndSync((prev) => ({
      ...prev,
      ui: { ...prev.ui, yearMode },
    }));
  };

  const handleChangeClient = (client: string) => {
    if (client && currentUser && !isClientCodeAllowedForUser(currentUser, state, client)) {
      notify('Access Denied: Selected client is outside your allocated client scope.', 'warning');
      return;
    }
    updateStateAndSync((prev) => ({
      ...prev,
      ui: { ...prev.ui, client },
    }));
  };

  const handleUpdateFirm = (firm: FirmInfo) => {
    updateStateAndSync((prev) => ({ ...prev, firm }));
  };

  const handleUpdateSigner = (signer: SignerInfo) => {
    updateStateAndSync((prev) => ({ ...prev, signer }));
  };

  /* ---------------- DEDUCTORS & CLIENT MASTER (1:1 SYNCED) ---------------- */
  const handleOpenAddDeductor = () => {
    const newCode = nextCode(state.deductors);
    setEditingDeductor(normDed({ code: newCode }));
    setIsNewDeductor(true);
    setDeductorModalOpen(true);
  };

  const handleOpenEditDeductor = (d: Deductor) => {
    setEditingDeductor(JSON.parse(JSON.stringify(d)));
    setIsNewDeductor(false);
    setDeductorModalOpen(true);
  };

  const handleSaveDeductor = (d: Deductor) => {
    const actor = currentUser?.name || 'Practice Operator';
    updateStateAndSync((prev) => {
      let deductors = [...prev.deductors];
      let records = [...prev.records];
      const oldCode = editingDeductor?.code;

      if (isNewDeductor) {
        deductors.push(d);
      } else {
        const idx = deductors.findIndex((x) => x.code === oldCode);
        if (idx >= 0) deductors[idx] = d;
        if (oldCode && oldCode !== d.code) {
          records = records.map((r) => (r.code === oldCode ? { ...r, code: d.code } : r));
        }
      }

      const synced = syncClientsAndDeductors(deductors, prev.clients || []);
      const client =
        prev.ui.client === oldCode && oldCode !== d.code ? d.code : prev.ui.client;

      const baseNext: AppState = {
        ...prev,
        deductors: synced.deductors,
        clients: synced.clients,
        records,
        auditLogs: appendLog(
          prev.auditLogs,
          'Deductor',
          `${isNewDeductor ? 'Added' : 'Updated'} deductor/client ${d.code} – ${d.name || d.tan}`,
          d.code
        ),
        ui: { ...prev.ui, client },
      };

      const matchedClient = synced.clients.find((c) => c.code === d.code);
      return matchedClient
        ? syncClientToAllSuites(
            baseNext,
            matchedClient,
            actor,
            isNewDeductor ? 'Create Sync' : 'Update Sync'
          )
        : baseNext;
    });
    setDeductorModalOpen(false);
  };

  const handleDeleteDeductor = (code: string) => {
    const recordsCount = state.records.filter((r) => r.code === code).length;
    const confirmMsg = `Delete client/deductor "${code}"${
      recordsCount > 0 ? ` and its ${recordsCount} associated quarterly return(s)` : ''
    }? This action cannot be undone.`;

    void confirmAction({
      title: `Delete Deductor "${code}"?`,
      message: confirmMsg,
      confirmLabel: 'Delete',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      updateStateAndSync((prev) => ({
        ...prev,
        deductors: prev.deductors.filter((d) => d.code !== code),
        clients: (prev.clients || []).filter((c) => c.code !== code),
        records: prev.records.filter((r) => r.code !== code),
        ui: {
          ...prev.ui,
          client: prev.ui.client === code ? '' : prev.ui.client,
        },
      }));
      notify(`Deleted deductor ${code}.`, 'info');
    });
  };

  const handleSaveClientMaster = (cm: ClientMaster) => {
    const actor = currentUser?.name || 'Practice Admin';
    const actorRole = currentUser?.roleCategory || currentUser?.role || 'Admin';
    const isExisting = (state.clients || []).some(
      (c) => c.code === cm.code || c.clientId === cm.clientId
    );
    if (!hasClientPermission(currentUser, isExisting ? 'editClient' : 'createClient')) {
      notify(
        `Permission Denied: Your role (${actorRole}) does not have permission to ${isExisting ? 'edit' : 'create'} Client Master records.`,
        'warning'
      );
      return;
    }

    const existingCurrent = (state.clients || []).find(
      (c) => c.code === cm.code || c.clientId === cm.clientId
    );
    const canApproveSensitive = hasClientPermission(currentUser, 'approveClientMasterChanges');
    const previewReq =
      existingCurrent && !canApproveSensitive
        ? detectSensitiveClientChanges(existingCurrent, cm, actor, actorRole)
        : null;

    updateStateAndSync((prev) => {
      const prevClients = [...(prev.clients || [])];
      const existing = prevClients.find((c) => c.code === cm.code || c.clientId === cm.clientId);
      const actionType: 'Created' | 'Updated' = existing ? 'Updated' : 'Created';
      const now = new Date().toISOString();

      const sensitiveReq =
        existing && !canApproveSensitive
          ? detectSensitiveClientChanges(existing, cm, actor, actorRole)
          : null;

      const baseCandidate: ClientMaster = sensitiveReq
        ? stripSensitiveFieldsFromClientUpdate(existing!, cm)
        : cm;

      const entryAction = sensitiveReq ? ('Change Requested' as const) : actionType;
      const nextCm: ClientMaster = {
        ...baseCandidate,
        auditHistory: [
          {
            id: uid(),
            timestamp: now,
            action: entryAction,
            fieldSummary: sensitiveReq
              ? `Queued sensitive ${sensitiveReq.changeCategory} edit for Checker approval (${cm.name})`
              : `${actionType} client master profile (${cm.name})`,
            actor,
          },
          ...(baseCandidate.auditHistory || []),
        ].slice(0, 60),
      };

      const prevWithApproval: AppState = sensitiveReq
        ? {
            ...prev,
            clientChangeApprovals: [sensitiveReq, ...(prev.clientChangeApprovals || [])].slice(0, 120),
          }
        : prev;

      const synced = syncClientToAllSuites(
        prevWithApproval,
        nextCm,
        actor,
        existing ? 'Update Sync' : 'Create Sync'
      );

      return {
        ...synced,
        auditLogs: appendLog(
          synced.auditLogs,
          'Master Data',
          sensitiveReq
            ? `Updated Master Client ${cm.code} & queued ${sensitiveReq.changeCategory} for Maker-Checker approval`
            : `${actionType} Master Client ${cm.code} – ${cm.name} (1:1 synced across suites)`,
          cm.code
        ),
      };
    });

    if (previewReq) {
      notify(
        `Non-sensitive fields saved. ${previewReq.changeCategory} change queued for Maker-Checker approval.`,
        'info'
      );
    }
  };

  /* ---------------- ATOMIC INCOME TAX JSON / AIS / TIS / 26AS IMPORTER ---------------- */
  const handleProcessIncomeTaxImport = (parsed: ParsedIncomeTaxImport) => {
    const profile = parsed.clientProfile;
    const now = new Date().toISOString();
    const cleanPan = (profile?.pan || '').toUpperCase().trim();
    const cleanName = (profile?.name || '').trim().toLowerCase();

    const applyToPrev = (prev: AppState) => {
      const baseSync = syncClientsAndDeductors(prev.deductors, prev.clients || []);
      let nextClients = [...baseSync.clients];
      const nextDeductors = [...baseSync.deductors];

      const existing =
        (cleanPan && nextClients.find((c) => (c.pan || '').toUpperCase() === cleanPan)) ||
        (cleanName &&
          cleanName.length > 2 &&
          nextClients.find((c) => (c.name || '').trim().toLowerCase() === cleanName)) ||
        (!profile && prev.ui.client
          ? nextClients.find((c) => c.code === prev.ui.client)
          : undefined);

      let resolvedCode =
        existing?.code ||
        prev.ui.client ||
        nextClients.find((c) => c.suitesActive?.incometax)?.code ||
        '';
      let clientCreated = false;

      if (existing && profile) {
        const enriched: ClientMaster = {
          ...existing,
          name: existing.name || profile.name || existing.pan || existing.code,
          tradeName: existing.tradeName || profile.tradeName || existing.name,
          pan: existing.pan || cleanPan,
          constitution: existing.constitution || profile.constitution,
          category: existing.category || profile.category,
          address: existing.address || profile.address,
          state: existing.state || profile.state,
          pinCode: existing.pinCode || profile.pinCode,
          contactPerson: existing.contactPerson || profile.name,
          mobile: existing.mobile || profile.mobile,
          email: existing.email || profile.email,
          dateOfIncorporation: existing.dateOfIncorporation || profile.dateOfIncorporation,
          itWardCircle: existing.itWardCircle || profile.itWardCircle,
          authorizedSignatory: existing.authorizedSignatory || profile.authorizedSignatory || existing.name,
          signatoryPan: existing.signatoryPan || profile.signatoryPan || cleanPan,
          active: true,
          archived: false,
          suitesActive: {
            ...existing.suitesActive,
            incometax: true,
          },
          updatedAt: now,
          auditHistory: [
            {
              id: uid(),
              timestamp: now,
              action: 'Updated' as const,
              fieldSummary: `Enriched profile from ${parsed.importLog.docType} (${parsed.importLog.fileName})`,
              actor: 'IT JSON Importer',
            },
            ...(existing.auditHistory || []),
          ].slice(0, 50),
        };
        nextClients = nextClients.map((c) => (c.code === existing.code ? enriched : c));
        resolvedCode = enriched.code;
      } else if (!existing && profile && (cleanPan || profile.name)) {
        const allUsedCodes = [
          ...nextDeductors,
          ...nextClients.map((c) => ({ ...clientToDeductor(c), code: c.code })),
        ];
        resolvedCode = nextCode(allUsedCodes);
        const newClient: ClientMaster = {
          clientId: deriveClientId(resolvedCode),
          code: resolvedCode,
          name: profile.name || cleanPan || resolvedCode,
          tradeName: profile.tradeName || profile.name || cleanPan || resolvedCode,
          pan: cleanPan,
          tan: '',
          gstin: '',
          constitution: profile.constitution || 'Individual / Sole Proprietor',
          address: profile.address || '',
          state: profile.state || '',
          pinCode: profile.pinCode || '',
          contactPerson: profile.name || '',
          mobile: profile.mobile || '',
          email: profile.email || '',
          dateOfIncorporation: profile.dateOfIncorporation || '',
          category: profile.category || 'Individual / HUF',
          active: true,
          archived: false,
          suitesActive: {
            gst: false,
            incometax: true,
            tds: false,
          },
          itWardCircle: profile.itWardCircle || '',
          authorizedSignatory: profile.authorizedSignatory || profile.name || '',
          signatoryPan: profile.signatoryPan || cleanPan,
          updatedAt: now,
          auditHistory: [
            {
              id: uid(),
              timestamp: now,
              action: 'Created' as const,
              fieldSummary: `Auto-created Income Tax client from ${parsed.importLog.docType} (${parsed.importLog.fileName})`,
              actor: 'IT JSON Importer',
            },
          ],
        };
        nextClients.push(newClient);
        clientCreated = true;
      }

      const finalSynced = syncClientsAndDeductors(nextDeductors, nextClients);
      const targetFy = parsed.resolvedFy || prev.ui.fy;

      // Upsert ITR Filing Record
      let nextItrs = [...(prev.itrFilings || [])];
      let resolvedItrId = parsed.itrRecord?.id;
      if (parsed.itrRecord) {
        const stampedItr: ItrFilingRecord = {
          ...parsed.itrRecord,
          code: resolvedCode,
          fy: targetFy,
        };
        const idx = nextItrs.findIndex(
          (i) =>
            i.code === resolvedCode &&
            i.fy === targetFy &&
            i.itrForm === stampedItr.itrForm
        );
        if (idx >= 0) {
          resolvedItrId = nextItrs[idx].id;
          nextItrs[idx] = { ...stampedItr, id: resolvedItrId };
        } else {
          nextItrs = [stampedItr, ...nextItrs];
        }
      }

      // Upsert Tax Computation Record
      let nextComps = [...(prev.taxComputations || [])];
      let resolvedCompId = parsed.computationRecord?.id;
      if (parsed.computationRecord) {
        const stampedComp: TaxComputationRecord = {
          ...parsed.computationRecord,
          code: resolvedCode,
          fy: targetFy,
          assesseeName:
            parsed.computationRecord.assesseeName ||
            profile?.name ||
            resolvedCode,
        };
        const idx = nextComps.findIndex(
          (c) => c.code === resolvedCode && c.fy === targetFy
        );
        if (idx >= 0) {
          resolvedCompId = nextComps[idx].id;
          nextComps[idx] = { ...stampedComp, id: resolvedCompId };
        } else {
          nextComps = [stampedComp, ...nextComps];
        }
      }

      // Create / Upsert Vault Document for uploaded file (strictly scoped to Income Tax Suite)
      const importLogId = parsed.importLog.id;
      const stampedDoc: ComplianceDocument = {
        ...parsed.documentRecord,
        code: resolvedCode,
        suite: 'Income Tax',
        fy: targetFy,
        linkedImportId: importLogId,
      };
      const existingDocs = prev.documents || [];
      const matchingPriorDocs = existingDocs.filter(
        (d) => d.suite === 'Income Tax' && d.code === resolvedCode && d.fy === targetFy && d.fileName === stampedDoc.fileName
      );
      if (matchingPriorDocs.length > 0) {
        stampedDoc.version = Math.max(...matchingPriorDocs.map((d) => d.version || 1)) + 1;
      }

      const stampedLog: ItImportedRecord = {
        ...parsed.importLog,
        code: resolvedCode,
        fy: targetFy,
        linkedDocumentId: stampedDoc.id,
        linkedItrId: resolvedItrId,
        linkedCompId: resolvedCompId,
        summary: `${parsed.importLog.summary}${
          clientCreated
            ? ` · Created IT Client ${resolvedCode}`
            : resolvedCode
            ? ` · Linked IT Client ${resolvedCode}`
            : ''
        }`,
      };

      const nextClientFilter = resolvedCode || prev.ui.client;

      let assembled: AppState = {
        ...prev,
        clients: finalSynced.clients,
        deductors: finalSynced.deductors,
        itrFilings: nextItrs,
        taxComputations: nextComps,
        documents: [stampedDoc, ...existingDocs],
        itImports: [stampedLog, ...(prev.itImports || [])].slice(0, 50),
        importHistory: [
          {
            id: uid(),
            timestamp: now,
            direction: 'Import',
            suite: 'Income Tax',
            format: stampedLog.docType === 'Form26AS' ? 'TXT/JSON' : 'JSON',
            fileName: stampedLog.fileName,
            recordCount: stampedLog.mappedFieldsCount,
            status: 'Success',
            notes: stampedLog.summary,
          } as ImportExportHistoryItem,
          ...(prev.importHistory || []),
        ].slice(0, 100),
        auditLogs: appendLog(
          prev.auditLogs,
          'Income Tax',
          `${clientCreated ? 'Created IT client & imported' : 'Imported'} ${stampedLog.docType} (${stampedLog.fileName}) · Vault Doc, ${parsed.itrRecord?.itrForm || '26AS'} & Tax Computation`,
          resolvedCode
        ),
        ui: {
          ...prev.ui,
          fy: targetFy,
          ty: tyOf(targetFy),
          client: nextClientFilter,
        },
      };

      const resolvedClientObj = assembled.clients?.find((c) => c.code === resolvedCode);
      if (resolvedClientObj && (clientCreated || existing)) {
        assembled = syncClientToAllSuites(
          assembled,
          resolvedClientObj,
          'IT JSON Importer',
          clientCreated ? 'Create Sync' : 'Update Sync'
        );
      }
      assembled = syncSuiteDocToCentralRepo(assembled, stampedDoc, 'IT JSON Importer');

      return {
        nextState: assembled,
        meta: {
          resolvedCode,
          resolvedFy: targetFy,
          compId: resolvedCompId,
          itrId: resolvedItrId,
          clientCreated,
        },
      };
    };

    const preview = applyToPrev(state);
    updateStateAndSync((prev) => applyToPrev(prev).nextState);
    return preview.meta;
  };

  const handleDeleteItImport = (importId: string, cascadeLinked = false) => {
    updateStateAndSync((prev) => {
      const target = (prev.itImports || []).find((i) => i.id === importId);
      if (!target) return prev;
      const targetFy = target.fy || prev.ui.fy;

      const nextImports = (prev.itImports || []).filter((i) => i.id !== importId);
      const nextDocs = (prev.documents || []).filter(
        (d) => d.id !== target.linkedDocumentId && d.linkedImportId !== importId
      );

      let nextItrs = prev.itrFilings || [];
      let nextComps = prev.taxComputations || [];
      let nextRecon = prev.reconItems || [];

      if (cascadeLinked) {
        nextItrs = nextItrs.filter((i) => {
          if (target.linkedItrId && i.id === target.linkedItrId) return false;
          if (
            !target.linkedItrId &&
            i.code === target.code &&
            i.fy === targetFy &&
            (i.remarks || '').includes(target.fileName)
          ) {
            return false;
          }
          return true;
        });

        nextComps = nextComps.filter((c) => {
          if (target.linkedCompId && c.id === target.linkedCompId) return false;
          if (
            !target.linkedCompId &&
            c.code === target.code &&
            c.fy === targetFy &&
            (c.notes || '').includes(target.fileName)
          ) {
            return false;
          }
          return true;
        });

        nextRecon = nextRecon.filter(
          (r) =>
            !(
              r.code === target.code &&
              r.fy === targetFy &&
              r.remarks === target.fileName
            )
        );
      }

      return {
        ...prev,
        itImports: nextImports,
        documents: nextDocs,
        itrFilings: nextItrs,
        taxComputations: nextComps,
        reconItems: nextRecon,
        auditLogs: appendLog(
          prev.auditLogs,
          'Income Tax',
          `Deleted ${target.docType} (${target.fileName})${cascadeLinked ? ' + linked ITR/Computation/Recon' : ' & Vault Document'}`,
          target.code
        ),
      };
    });
  };

  /* ---------------- FILINGS ---------------- */
  const handleOpenAddFiling = () => {
    if (state.deductors.length === 0) {
      notify('Please add at least one deductor/client first.', 'warning');
      handleOpenSuite('tds', 'deductors');
      return;
    }
    const defaultClient = state.ui.client || state.deductors[0]?.code || '';
    const newRecord = mkRec({
      code: defaultClient,
      fy: state.ui.fy,
      q: state.ui.qtab || 'Q1',
      form: FORMS[0].f,
    });
    setEditingFiling(newRecord);
    setIsNewFiling(true);
    setFilingModalInitialTab('details');
    setFilingModalOpen(true);
  };

  const handleOpenEditFiling = (
    r: FilingRecord,
    tab: 'details' | 'calculator' | 'notes' = 'details'
  ) => {
    setEditingFiling(JSON.parse(JSON.stringify(r)));
    setIsNewFiling(false);
    setFilingModalInitialTab(tab);
    setFilingModalOpen(true);
  };

  const handleViewExistingFiling = (existing: FilingRecord) => {
    setEditingFiling(JSON.parse(JSON.stringify(existing)));
    setIsNewFiling(false);
    setFilingModalInitialTab('details');
    setFilingModalOpen(true);
    notify(
      `Opened existing ${existing.form} record for ${existing.code} (${existing.q} · FY ${existing.fy}).`,
      'info'
    );
  };

  const handleDuplicateFiling = (r: FilingRecord) => {
    const copy = JSON.parse(JSON.stringify(r));
    const newRec = mkRec({
      ...copy,
      id: undefined,
      status: 'Not Started',
      prep: '',
      filed: '',
      ack: '',
    });
    setEditingFiling(newRec);
    setIsNewFiling(true);
    setFilingModalOpen(true);
  };

  const handleSaveFiling = (r: FilingRecord) => {
    updateStateAndSync((prev) => {
      const records = [...prev.records];
      const idx = records.findIndex((x) => x.id === r.id);
      if (idx >= 0) records[idx] = r;
      else records.push(r);
      return {
        ...prev,
        records,
        auditLogs: appendLog(
          prev.auditLogs,
          'Filing',
          `${idx >= 0 ? 'Updated' : 'Added'} ${r.form} (${r.q} · FY ${r.fy}) – Status: ${r.status}`,
          r.code
        ),
      };
    });
    setFilingModalOpen(false);
  };

  const handleBulkSaveFilings = (newRecords: FilingRecord[], summaryNote?: string) => {
    if (!newRecords || newRecords.length === 0) return;
    updateStateAndSync((prev) => {
      const records = [...prev.records];
      for (const rec of newRecords) {
        const idx = records.findIndex((x) => x.id === rec.id);
        if (idx >= 0) records[idx] = rec;
        else records.push(rec);
      }
      const first = newRecords[0];
      return {
        ...prev,
        records,
        auditLogs: appendLog(
          prev.auditLogs,
          'Filing',
          summaryNote ||
            `Bulk duplicated ${newRecords.length} quarterly filing(s) for ${first.code} (FY ${first.fy})`,
          first.code
        ),
      };
    });
    setFilingModalOpen(false);
    notify(
      summaryNote || `Created ${newRecords.length} recurring quarterly filing record(s).`,
      'success'
    );
  };

  const handleDeleteFiling = (id: string) => {
    void confirmAction({
      title: 'Delete Filing Record?',
      message: 'Remove this quarterly TDS/TCS filing record from the tracker?',
      confirmLabel: 'Delete',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      updateStateAndSync((prev) => ({
        ...prev,
        records: prev.records.filter((r) => r.id !== id),
      }));
      notify('Filing record deleted.', 'info');
    });
  };

  const handleBulkUpdateStatus = (
    recordIds: string[],
    newStatus: string,
    options?: { filedDate?: string; prepDate?: string; remarks?: string }
  ) => {
    updateStateAndSync((prev) => {
      const records = prev.records.map((r) => {
        if (!recordIds.includes(r.id)) return r;
        const updated = { ...r, status: newStatus as any };
        if (newStatus === 'Filed') {
          updated.filed = options?.filedDate || r.filed || todayISO();
          if (!updated.prep) updated.prep = updated.filed;
        } else if (newStatus === 'Prepared') {
          updated.prep = options?.prepDate || r.prep || todayISO();
        }
        if (options?.remarks) {
          updated.remarks = updated.remarks
            ? `${updated.remarks}\n${options.remarks}`
            : options.remarks;
        }
        return updated;
      });
      return { ...prev, records };
    });
  };

  const handleQuickAddStandard = () => {
    if (!state.ui.client) {
      notify('Please select a deductor/client first.', 'warning');
      return;
    }
    const clientCode = state.ui.client;
    const fy = state.ui.fy;
    const q = state.ui.qtab;
    let addedCount = 0;
    const newRecords = [...state.records];
    FORMS.forEach((f) => {
      const exists = newRecords.some(
        (r) => r.code === clientCode && r.fy === fy && r.q === q && r.form === f.f
      );
      if (!exists) {
        newRecords.push(mkRec({ code: clientCode, fy, q, form: f.f }));
        addedCount++;
      }
    });
    if (addedCount === 0) {
      notify('All four standard returns already exist for this deductor and quarter.', 'info');
      return;
    }
    updateStateAndSync((prev) => ({ ...prev, records: newRecords }));
    notify(`Added ${addedCount} standard return(s) for ${clientCode}.`, 'success');
  };

  const handleBulkAddForm = (form: string) => {
    if (state.deductors.length === 0) {
      notify('No deductors available. Add deductors first.', 'warning');
      return;
    }
    const fy = state.ui.fy;
    const q = state.ui.qtab;
    let addedCount = 0;
    const newRecords = [...state.records];
    state.deductors.forEach((d) => {
      const exists = newRecords.some(
        (r) => r.code === d.code && r.fy === fy && r.q === q && r.form === form
      );
      if (!exists) {
        newRecords.push(mkRec({ code: d.code, fy, q, form }));
        addedCount++;
      }
    });
    if (addedCount === 0) {
      notify(`Every deductor already has Form ${form} recorded for this quarter.`, 'info');
      return;
    }
    updateStateAndSync((prev) => ({ ...prev, records: newRecords }));
    notify(`Added Form ${form} for ${addedCount} deductor(s).`, 'success');
  };

  /* ---------------- PRINT, EXCEL & JSON BACKUP ---------------- */
  const handleOpenPrintPreview = (
    tab?: NavTab | 'tds_report',
    tdsReport?: TdsReportType,
    tdsFilters?: TdsReconFilters
  ) => {
    if (tdsReport) setPrintTdsReport(tdsReport);
    setPrintTdsFilters(tdsFilters);
    setPrintInitialTab(tab || state.ui.tab);
    setIsPrintPreview(true);
  };

  const handleReturnToMain = () => {
    setIsPrintPreview(false);
  };

  const handleAddChecklistItem = (task: StatutoryChecklistTask) => {
    updateStateAndSync((prev) => ({
      ...prev,
      complianceChecklists: [task, ...(prev.complianceChecklists || [])],
      auditLogs: appendLog(prev.auditLogs, 'Checklist', `Added ${task.returnCategory} checklist task: ${task.title}`),
    }));
  };

  const handleUpdateChecklistItem = (task: StatutoryChecklistTask) => {
    updateStateAndSync((prev) => ({
      ...prev,
      complianceChecklists: (prev.complianceChecklists || []).map((item) =>
        item.id === task.id ? task : item
      ),
    }));
  };

  const handleToggleChecklistItem = (id: string) => {
    const now = new Date().toISOString();
    updateStateAndSync((prev) => ({
      ...prev,
      complianceChecklists: (prev.complianceChecklists || []).map((item) =>
        item.id === id
          ? {
              ...item,
              completed: !item.completed,
              completedAt: !item.completed ? now : undefined,
              updatedAt: now,
            }
          : item
      ),
    }));
  };

  const handleDeleteChecklistItem = (id: string) => {
    updateStateAndSync((prev) => ({
      ...prev,
      complianceChecklists: (prev.complianceChecklists || []).filter((item) => item.id !== id),
    }));
  };

  const handleResetChecklistDefaults = (
    category: ChecklistSuiteReturnType,
    defaults: StatutoryChecklistTask[]
  ) => {
    updateStateAndSync((prev) => ({
      ...prev,
      complianceChecklists: [
        ...defaults,
        ...(prev.complianceChecklists || []).filter((item) => item.returnCategory !== category),
      ],
      auditLogs: appendLog(prev.auditLogs, 'Checklist', `Loaded standard ${category} compliance checklist templates`),
    }));
  };

  const handleExportExcel = () => {
    try {
      exportToExcel(state);
      notify('Exported complete compliance workbook to Excel.', 'success');
    } catch (e: any) {
      notify(`Export failed: ${e.message}`, 'error');
    }
  };

  const handleImportExcelFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseExcelFile(new Uint8Array(buffer));
      setImportData({
        ds: parsed.ds,
        rs: parsed.rs,
        fileName: file.name,
      });
    } catch (e: any) {
      notify(`Could not read Excel file: ${e.message}`, 'error');
    }
  };

  const handleApplyImport = (mode: 'merge' | 'replace') => {
    if (!importData) return;
    const { ds, rs } = importData;

    updateStateAndSync((prev) => {
      let currentDeductors = mode === 'replace' ? [] : [...prev.deductors];
      let currentRecords = mode === 'replace' ? [] : [...prev.records];
      const codeMapping: Record<string, string> = {};

      ds.forEach((d) => {
        const origCode = d.code;
        const existing = currentDeductors.find(
          (x) => (d.code && x.code === d.code) || (d.tan && x.tan === d.tan)
        );
        if (existing) {
          Object.assign(existing, d);
          codeMapping[origCode] = existing.code;
        } else {
          let codeToUse = d.code;
          if (!codeToUse || currentDeductors.some((x) => x.code === codeToUse)) {
            codeToUse = nextCode(currentDeductors);
          }
          currentDeductors.push({ ...d, code: codeToUse });
          codeMapping[origCode] = codeToUse;
        }
      });

      rs.forEach((r) => {
        const mappedCode =
          codeMapping[r.code] ||
          (currentDeductors.some((d) => d.code === r.code) ? r.code : '');
        if (!mappedCode) return;
        const filingToInsert = { ...r, code: mappedCode };
        const existingFiling = currentRecords.find(
          (x) =>
            x.code === mappedCode &&
            x.fy === r.fy &&
            x.q === r.q &&
            x.form === r.form
        );
        if (existingFiling) Object.assign(existingFiling, filingToInsert);
        else currentRecords.push(filingToInsert);
      });

      const synced = syncClientsAndDeductors(currentDeductors, prev.clients || []);
      return {
        ...prev,
        deductors: synced.deductors,
        clients: synced.clients,
        records: currentRecords,
      };
    });

    setImportData(null);
    notify(`Import complete: Processed ${ds.length} deductor(s) and ${rs.length} filing record(s).`, 'success');
  };

  const handleBackupJson = () => {
    const jsonStr = JSON.stringify(state, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TAXMASTER_PRO_Backup_${state.ui.fy}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Full JSON backup downloaded.', 'success');
  };

  const handleRestoreJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const converted = convertAny(parsed);
      if (!converted || !converted.deductors) {
        throw new Error('Unrecognized backup JSON format.');
      }
      const ok = await confirmAction({
        title: `Restore Backup "${file.name}"?`,
        message: `This will restore ${converted.deductors.length} deductors and ${converted.records?.length || 0} filings into the shared workspace.`,
        confirmLabel: 'Restore Database',
        danger: true,
      });
      if (ok) {
        const nextState = ensureBaselineCalendarAndSync(
          hydrateAppState({ ...blankState(), ...converted, ui: { ...blankState().ui, ...(parsed.ui || {}) } })
        );
        updateStateAndSync(() => nextState);
        notify('Database successfully restored and saved to shared server.', 'success');
      }
    } catch (e: any) {
      notify(`Invalid backup JSON: ${e.message}`, 'error');
    }
  };

  const handleQuickMarkStatus = (recordId: string, newStatus: 'Prepared' | 'Filed') => {
    const today = todayISO();
    updateStateAndSync((prev) => ({
      ...prev,
      records: prev.records.map((r) => {
        if (r.id !== recordId) return r;
        const updated: FilingRecord = { ...r, status: newStatus };
        if (newStatus === 'Prepared' && !updated.prep) updated.prep = today;
        if (newStatus === 'Filed') {
          if (!updated.filed) updated.filed = today;
          if (!updated.prep) updated.prep = updated.filed;
        }
        return updated;
      }),
    }));
  };

  const handleNavigateToFiling = (
    q: QuarterKey,
    clientId?: string,
    form?: string,
    recordId?: string,
    fy?: string
  ) => {
    setHighlightedFilingId(recordId || null);
    updateStateAndSync((prev) => {
      const targetFy = fy || prev.ui.fy;
      return {
        ...prev,
        ui: {
          ...prev.ui,
          suite: 'tds',
          tdsSubView: 'filing',
          tab: 'filing',
          qtab: q,
          fy: targetFy,
          ty: tyOf(targetFy),
          yearMode: is2025Act(targetFy, prev.ui.yearMode || 'fy') ? 'ty' : 'fy',
          client: clientId !== undefined ? clientId : prev.ui.client,
          form: form || 'all',
          status: '',
        },
      };
    });
  };

  /* ---------------- ACTIVE SUITE SIDEBAR METADATA ---------------- */
  const activeSuite: SuiteId = state.ui.suite || 'welcome';
  const today = todayISO();
  const alertThresholdDays = state.appSettings?.dueDateAlertThresholdDays || 15;
  const currentFyRecords = state.records.filter((r) => r.fy === state.ui.fy);
  const overdueOrUrgentCount = currentFyRecords.filter(
    (r) => isOpen(r) && r.due && (r.due < today || diff(r.due, today) <= alertThresholdDays)
  ).length;

  const { alertKeys, pendingFilingsCount, urgentAlertsCount } = useMemo(() => {
    const keys: string[] = [];
    let pendingCount = 0;
    let urgentCount = 0;

    currentFyRecords.forEach((r) => {
      if (!isOpen(r)) return;
      pendingCount++;
      const isUrgent = Boolean(r.due && (r.due < today || diff(r.due, today) <= alertThresholdDays));
      if (isUrgent) urgentCount++;
      keys.push(`tds-${r.id}-${r.status}-${r.due || 'nodue'}`);
    });

    (state.gstReturns || []).forEach((g) => {
      if (
        g.fy === state.ui.fy &&
        g.dueDate &&
        g.status !== 'Filed' &&
        g.status !== 'Nil Filed' &&
        diff(g.dueDate, today) <= alertThresholdDays
      ) {
        urgentCount++;
        keys.push(`gst-${g.id}-${g.status}-${g.dueDate}`);
      }
    });

    (state.itrFilings || []).forEach((i) => {
      if (
        i.fy === state.ui.fy &&
        i.dueDate &&
        !['e-Verified', 'Processed u/s 143(1)', 'Filed (Pending e-Verify)'].includes(i.status) &&
        diff(i.dueDate, today) <= alertThresholdDays
      ) {
        urgentCount++;
        keys.push(`itr-${i.id}-${i.status}-${i.dueDate}`);
      }
    });

    (state.rocFilings || []).forEach((rc) => {
      if (
        rc.fy === state.ui.fy &&
        rc.dueDate &&
        rc.status !== 'Filed' &&
        diff(rc.dueDate, today) <= alertThresholdDays
      ) {
        urgentCount++;
        keys.push(`roc-${rc.id}-${rc.status}-${rc.dueDate}`);
      }
    });

    (state.dscTokens || []).forEach((d) => {
      if (d.expiryDate && diff(d.expiryDate, today) <= 30) {
        urgentCount++;
        keys.push(`dsc-${d.id}-${d.expiryDate}`);
      }
    });

    return {
      alertKeys: keys,
      pendingFilingsCount: pendingCount,
      urgentAlertsCount: urgentCount,
    };
  }, [
    currentFyRecords,
    state.gstReturns,
    state.itrFilings,
    state.rocFilings,
    state.dscTokens,
    state.ui.fy,
    today,
    alertThresholdDays,
  ]);

  const unreadAlertsCount = useMemo(
    () => alertKeys.filter((k) => !readAlertKeys.has(k)).length,
    [alertKeys, readAlertKeys]
  );

  const handleOpenDueDateAlerts = () => {
    setReadAlertKeys(new Set(alertKeys));
    handleOpenSuite('tds', 'notifications');
  };

  const gstMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'GST 15-Module Hub', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'returns_hub', label: 'GSTR-1..11 Return Forms', badge: (state.gstReturns || []).length, icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'registers_ledgers', label: 'Sales/Pur/RCM & Ledgers', badge: (state.gstRegisters || []).length, icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'workspace', label: '2B Recon & Register', badge: (state.gstRecon || []).length, icon: <ReceiptText className="w-3.5 h-3.5" /> },
    { id: 'registrations', label: 'GST Registrations', badge: (state.gstRegistrations || []).length, icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'masters', label: 'Vendors, Parties & HSN', badge: (state.gstParties || []).length, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'challans', label: 'Challans & Cash Ledger', badge: (state.gstChallans || []).length, icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'notices', label: 'Notices & AI Reply', badge: (state.gstNotices || []).length, icon: <Gavel className="w-3.5 h-3.5" /> },
    { id: 'json', label: 'GSTN JSON Import / Export', icon: <FileJson className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: 'Due Dates & GSTN Portal', icon: <CalendarClock className="w-3.5 h-3.5" /> },
  ];

  const itMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'IT Compliance Hub', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'statutory_engine', label: '1961 vs 2025 Engine & Map', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'tracker', label: 'Computation & Register', badge: (state.itrFilings || []).length, icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'compare', label: 'Client Comparison', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    {
      id: 'imports',
      label: 'Document Intelligence',
      badge: (state.documentIntelligenceRecords || []).length + (state.itImports || []).length,
      icon: <FileJson className="w-3.5 h-3.5" />,
    },
    { id: 'losses', label: 'Loss C/F & Challan 280', badge: (state.lossCarryForwards || []).length, icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'notices', label: 'IT Notices & Appeals', badge: (state.itNotices || []).length, icon: <Gavel className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: 'IT Due Dates & Portals', icon: <CalendarClock className="w-3.5 h-3.5" /> },
  ];

  const tdsMenu: SuiteMenuItem[] = [
    { id: 'welcome', label: 'TDS / TCS Welcome', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'overview', label: 'Executive Overview', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'statutory_centre', label: 'Statutory Centre (2025/1961)', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'filing', label: 'Quarterly Returns', badge: currentFyRecords.length, icon: <FileCheck2 className="w-3.5 h-3.5" /> },
    { id: 'deductors', label: 'Deductors', badge: state.deductors.length, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'documents', label: 'Docs, 26AS & Notices', icon: <FolderKanban className="w-3.5 h-3.5" /> },
    { id: 'certificates', label: 'Certificates (130–133 / 16)', badge: (state.tdsCertificates || []).length, icon: <Award className="w-3.5 h-3.5" /> },
    { id: 'fvu', label: 'FVU / TXT & AI Audit', icon: <Terminal className="w-3.5 h-3.5" /> },
    { id: 'consolidated', label: 'TRACES Conso Files', badge: (state.tracesConsolidatedFiles || []).length, icon: <Archive className="w-3.5 h-3.5" /> },
    { id: 'justification', label: 'Justification Defaults', badge: (state.justificationReports || []).reduce((s, r) => s + r.defaults.length, 0), icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'master_recon', label: 'Master Tax Recon', badge: (state.masterReconTransfers || []).filter((t) => t.status === 'Preview Pending Approval').length, icon: <GitCompare className="w-3.5 h-3.5" /> },
    { id: 'fvu_recon', label: 'Challan & Q-Recon', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'fvu_deductees', label: 'Deductee Breakup', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'fvu_reports', label: 'TDS Reports (10)', icon: <Printer className="w-3.5 h-3.5" /> },
    { id: 'ai_insights', label: 'AI Insights & Savings', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'control_centre', label: '5-Stage Control Centre', icon: <ListChecks className="w-3.5 h-3.5" /> },
    { id: 'sections', label: 'All Sections & Rates', badge: getAllSectionsForRegime((state.ui.yearMode || 'fy') === 'ty').length, icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'summary', label: 'Client Dossier', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'notifications', label: 'Due Date Alerts', badge: overdueOrUrgentCount, icon: <Bell className="w-3.5 h-3.5" /> },
  ];

  const utilMenu: SuiteMenuItem[] = [
    { id: 'welcome', label: 'Utilities Home', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'clients', label: 'Client Master & Merge', badge: (state.clients || []).length, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'master_data', label: '20 Governance Masters', badge: (state.masterDataRecords || []).length, icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'vault', label: 'Records Storage Vault', badge: (state.documents || []).length, icon: <FileArchive className="w-3.5 h-3.5" /> },
    { id: 'backup', label: 'Backup & DB Health', badge: (state.backupHistory || []).length, icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'dsc', label: 'DSC Maintenance', badge: (state.dscTokens || []).length, icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'users', label: 'Users & Security', badge: (state.appUsers || []).length, icon: <Shield className="w-3.5 h-3.5" /> },
    { id: 'settings', label: 'Firm & App Settings', icon: <Settings className="w-3.5 h-3.5" /> },
    { id: 'maintenance', label: 'Due Dates & Diagnostics', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'checklists', label: 'Compliance Checklist', badge: (state.complianceChecklists || []).length, icon: <ListChecks className="w-3.5 h-3.5" /> },
    { id: 'shared', label: 'Audit / ROC / Connect', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
    { id: 'cloud_sync', label: 'Firebase Cloud Sync', badge: (state.cloudSyncQueue || []).filter((q) => q.syncStatus === 'Pending' || q.syncStatus === 'Failed').length, icon: <Server className="w-3.5 h-3.5" /> },
    ...(currentUser?.role === 'Admin' || currentUser?.role === 'Super Admin'
      ? [{ id: 'support', label: 'Client Support Desk', badge: openSupportCount, icon: <LifeBuoy className="w-3.5 h-3.5" /> }]
      : []),
  ];

  const accountingMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'Accounting Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'masters', label: 'COA & Ledgers', badge: (state.ledgerAccounts || []).length, icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'vouchers', label: 'Vouchers (Dr = Cr)', badge: (state.accountingVouchers || []).length, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'ledger', label: 'Ledger Register', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
    { id: 'statements', label: 'TB · P&L · BS · 43B(h)', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'workbench', label: 'Data Prep Workbench', badge: (state.accountingWorkbench?.scrutinyFindings || []).filter((f) => f.reviewerStatus === 'Open').length, icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'assets_dep', label: 'Fixed Assets & Deferred Tax', badge: (state.fixedAssets || []).length, icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'proforma_books', label: 'Entity Proformas & Books', icon: <Library className="w-3.5 h-3.5" /> },
    { id: 'integrations', label: 'Tally XML & Zoho', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: 'legacy', label: 'Legacy BRS Log', badge: (state.accountingEntries || []).length, icon: <Landmark className="w-3.5 h-3.5" /> },
  ];

  const bankingMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'Banking Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'accounts', label: 'Accounts & Bank Directory', badge: (state.bankAccounts || []).length, icon: <CreditCard className="w-3.5 h-3.5" /> },
    { id: 'portal_access', label: 'Bank Portal Access', icon: <Globe className="w-3.5 h-3.5" /> },
    { id: 'aa_integration', label: 'AA Consent (RBI)', badge: (state.aaConsents || []).filter((c) => c.consentStatus === 'Active').length, icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'import', label: 'Statement Import & Integrity', badge: (state.bankStatementLines || []).length, icon: <Upload className="w-3.5 h-3.5" /> },
    { id: 'brs', label: 'Smart BRS & Match', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: 'reports', label: 'Formal BRS (XLSX / PDF)', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'tax_recon', label: 'Income Tax & Challan Recon', icon: <Scale className="w-3.5 h-3.5" /> },
  ];

  const proformaMenu: SuiteMenuItem[] = [
    { id: 'catalog', label: 'Categories A–M & Editor', icon: <Library className="w-3.5 h-3.5" /> },
    { id: 'saved', label: 'Saved & Approved Register', badge: (state.proformaRecords || []).length, icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
  ];

  const auditMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'Engagement Matrix (23 Areas)', badge: (state.auditWorkpapers || []).length, icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'planning', label: 'Materiality & Risk (SA 315/320)', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'workpapers', label: 'Working Paper Editor', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
    { id: 'reports', label: 'Observations, MRL & 3CD/UDIN', icon: <Award className="w-3.5 h-3.5" /> },
  ];

  const payrollMenu: SuiteMenuItem[] = (
    [
      { id: 'dashboard', label: 'Command Desk', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
      { id: 'employees', label: 'A. Employee Admin', badge: (state.payrollEmployees || []).length, icon: <UsersRound className="w-3.5 h-3.5" /> },
      { id: 'login_access', label: 'B. Logins & RBAC', badge: (state.activeAuthSessions || []).length, icon: <ShieldCheck className="w-3.5 h-3.5" /> },
      { id: 'attendance', label: 'C. Attendance Mgmt', badge: (state.payrollAttendanceRecords || []).length, icon: <CalendarClock className="w-3.5 h-3.5" /> },
      { id: 'leave', label: 'D. Leave Management', badge: (state.payrollLeaveRequests || []).filter((l) => l.status === 'Pending').length, icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
      { id: 'runs', label: 'E. Salary & Payroll', badge: (state.payrollRuns || []).length, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
      { id: 'tds24q', label: 'F. Statutory (EPF/ESI/24Q)', badge: (state.payrollStatutoryChallans || []).length, icon: <Scale className="w-3.5 h-3.5" /> },
      { id: 'tasks_perf', label: 'G. Tasks & Appraisal', badge: (state.payrollTasks || []).filter((t) => t.status !== 'Completed').length, icon: <ListChecks className="w-3.5 h-3.5" /> },
      { id: 'payroll_reports', label: 'H. Reports, ESS & Backup', icon: <Printer className="w-3.5 h-3.5" /> },
    ] as SuiteMenuItem[]
  ).filter((item) => canUserAccessPayrollMenu(currentUser, item.id));

  const misMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'Executive Ratios & KPIs', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'taximpact', label: '1961 vs 2025 Tax & ETR', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'compliance', label: 'Practice Compliance Matrix', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
  ];

  const globalTaxMenu: SuiteMenuItem[] = [
    { id: 'residency', label: 'Residential Status (Sec 6)', badge: (state.residentialAssessments || []).length, icon: <Globe className="w-3.5 h-3.5" /> },
    { id: 'foreign_income', label: 'Foreign Income & Sched FA', badge: (state.globalForeignIncomes || []).length, icon: <Wallet className="w-3.5 h-3.5" /> },
    { id: 'dtaa', label: 'DTAA Matrix & Comparator', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'ftc', label: 'FTC & Form 67 (Rule 128)', badge: (state.ftcComputations || []).length, icon: <FileCheck2 className="w-3.5 h-3.5" /> },
    { id: 'transfer_pricing', label: 'Transfer Pricing & 3CEB', badge: (state.tpTransactions || []).length, icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
    { id: 'global_corp', label: 'Global CIT Matrix', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'structuring', label: 'International Structuring', icon: <Layers className="w-3.5 h-3.5" /> },
  ];

  const companyTaxMenu: SuiteMenuItem[] = [
    { id: 'dashboard', label: 'Corporate Hub', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'tax_mat', label: 'Tax & MAT (115JB / 115BAA)', badge: (state.companyTaxRecords || []).length, icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'assets_dep', label: 'Fixed Assets & Dep (Sch II / IT)', badge: (state.fixedAssets || []).length, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'disallowances', label: '43B(h) · 40(a) · 14A · 197', badge: (state.corporateDisallowances || []).length, icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'mca_filings', label: 'MCA / ROC Filings', badge: (state.rocFilings || []).length, icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'resolutions_registers', label: 'Board & Statutory Registers', badge: (state.boardResolutions || []).length, icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: 'Annual Calendar & ITR-6', icon: <CalendarClock className="w-3.5 h-3.5" /> },
  ];

  const updateMenu: SuiteMenuItem[] = [
    { id: 'overview', label: 'Update Feed & Actions', badge: pendingUpdatesCount, icon: <RefreshCw className="w-3.5 h-3.5" /> },
    { id: 'suites', label: 'Suite Versions (11 + Master)', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'sources', label: 'Official Portal Monitor', icon: <Globe className="w-3.5 h-3.5" /> },
    { id: 'rules', label: 'Statutory Rule Versions', badge: (state.statutoryRuleVersions || []).length, icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'policy', label: 'Admin Policy & Auto-Update', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'history', label: 'History & Rollback', badge: (state.updateHistory || []).length, icon: <History className="w-3.5 h-3.5" /> },
    { id: 'architecture', label: 'Deployment & Security', icon: <Server className="w-3.5 h-3.5" /> },
  ];

  if (authBootstrapping) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex flex-col items-center justify-center p-6 text-[#18243A] font-sans">
        <div className="w-24 h-24 rounded-2xl overflow-hidden border-2 border-[#D6B56D]/75 shadow-md mb-4 bg-white p-2 flex items-center justify-center">
          <img
            src={CA_LOGO_PRIMARY_PATH}
            alt="CA Practice Emblem"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="text-base font-black tracking-wide text-[#102B60] uppercase">
          TAXMASTER PRO PRACTICE HUB
        </div>
        <div className="text-xs font-bold tracking-wider text-[#174EA6] uppercase mt-1">
          Verifying Enterprise Security Session
        </div>
        <div className="text-xs text-slate-500 mt-1">
          Checking server authorization &amp; suite access permissions...
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginLockScreen
        firm={bootstrapFirm || state.firm}
        lockReason={lockReason}
        showDefaultAdminHint={showDefaultAdminHint}
        onAuthenticate={handleAuthenticateUser}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col font-sans text-[#18243A] selection:bg-[#102B60]/15">
      {/* Persistent Top App Header (strictly reflects Welcome vs Single-Suite Locked State) */}
      <Header
        firm={state.firm}
        activeSuite={activeSuite}
        activeSuiteTitle={getSuiteRegistryEntry(activeSuite)?.name}
        onGoWelcome={() => handleBackToWelcome(true)}
        unreadAlertsCount={unreadAlertsCount}
        urgentAlertsCount={urgentAlertsCount}
        pendingFilingsCount={pendingFilingsCount}
        onOpenDueDateAlerts={
          activeSuite === 'welcome' && isUserSuiteAllowed(currentUser, 'tds')
            ? handleOpenDueDateAlerts
            : activeSuite === 'tds'
            ? () => void handleOpenSuite('tds', 'notifications')
            : () => setStorageModalOpen(true)
        }
        onPrint={() => handleOpenPrintPreview(state.ui.tab)}
        onExportExcel={handleExportExcel}
        onImportExcel={handleImportExcelFile}
        onBackupJson={handleBackupJson}
        onRestoreJson={handleRestoreJson}
        onOpenStorageInfo={() => setStorageModalOpen(true)}
        isSyncing={isSyncing}
        theme="light"
        onOpenAiAssistant={() => setAiDrawerOpen(true)}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
        onOpenUniversalImport={() => setUniversalImportOpen(true)}
        canPrint={activeSuite === 'welcome' ? true : hasSuiteFeaturePermission(currentUser, activeSuite, 'print')}
        canExport={activeSuite === 'welcome' ? true : hasSuiteFeaturePermission(currentUser, activeSuite, 'export')}
        canImport={
          activeSuite === 'welcome'
            ? isAdminUser(currentUser) || hasSuiteFeaturePermission(currentUser, 'utilities', 'upload')
            : hasSuiteFeaturePermission(currentUser, activeSuite, 'upload')
        }
        canBackup={isAdminUser(currentUser) || hasSuiteFeaturePermission(currentUser, 'utilities', 'download')}
        canRestore={isAdminUser(currentUser) || hasSuiteFeaturePermission(currentUser, 'utilities', 'upload')}
        activeUserLabel={`${currentUser.name} · @${currentUser.username || currentUser.email.split('@')[0]} (${currentUser.role})`}
        activeUserRole={currentUser.role}
        activeUserPermissions={Object.entries(currentUser.suiteAccess || {})
          .filter(([, allowed]) => Boolean(allowed))
          .map(([suiteKey]) => suiteKey.toUpperCase())}
        lockTimeoutMinutes={currentUser.lockTimeoutMinutes}
        onLockWorkspace={() => handleLockWorkspace('Workspace manually locked by operator.')}
      />

      {isPrintPreview ? (
        <PrintView
          state={state}
          initialTab={printInitialTab}
          initialTdsReport={printTdsReport}
          initialTdsFilters={printTdsFilters}
          onReturnToMain={handleReturnToMain}
        />
      ) : activeSuite === 'welcome' ? (
        <div className="no-print flex-1 flex flex-col lg:flex-row max-w-[1600px] w-full mx-auto min-h-[calc(100vh-58px)]">
          {/* Primary Practice Navigation Sidebar (Dashboard + CA360 AI WORKFORCE + Color-Matched Suites + Settings/Support) */}
          <aside
            aria-label="Primary Practice Navigation"
            className={`shrink-0 bg-gradient-to-b from-[#050C1F] via-[#0A1C42] to-[#050C1F] text-white border-r border-[#D6B56D]/25 transition-all duration-150 flex flex-col justify-between overflow-visible ${
              welcomeSidebarCollapsed ? 'lg:w-[82px]' : 'lg:w-64'
            }`}
          >
            <div className="p-3 space-y-2.5 overflow-visible">
              <div className="flex items-center justify-between gap-2 px-1 pb-2.5 border-b border-white/15">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className={`${welcomeSidebarCollapsed ? 'w-9 h-9' : 'w-7 h-7'} rounded-lg bg-white p-0.5 border border-[#D6B56D]/75 shrink-0 flex items-center justify-center overflow-hidden`}>
                    <img
                      src={state.firm?.logo || CA_LOGO_PRIMARY_PATH}
                      alt="CA Practice Emblem"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  {!welcomeSidebarCollapsed && <CaMonogramBadge size="xs" />}
                  {!welcomeSidebarCollapsed && (
                    <div className="min-w-0 ml-0.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-white truncate">
                        TAXMASTER PRO
                      </div>
                      <div className="text-[9px] font-bold uppercase tracking-widest text-[#D6B56D] truncate">
                        PRACTICE HUB
                      </div>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setWelcomeSidebarCollapsed((c) => !c)}
                  className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#D6B56D] border border-white/15 cursor-pointer ml-auto shrink-0"
                  title={welcomeSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
                  aria-label="Toggle Primary Sidebar"
                >
                  {welcomeSidebarCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" />
                  )}
                </button>
              </div>

              <nav aria-label="Main Portal Menu" className="space-y-1.5 overflow-visible">
                {/* 1. EXISTING DASHBOARD ITEM */}
                <button
                  type="button"
                  onClick={() => {
                    setWelcomeSection('dashboard');
                    if (window.location.pathname !== '/welcome') {
                      window.history.pushState({ suite: 'welcome', section: 'dashboard' }, '', '/welcome');
                    }
                  }}
                  aria-current={welcomeSection === 'dashboard' ? 'page' : undefined}
                  className={`w-full flex items-center ${
                    welcomeSidebarCollapsed ? 'w-11 h-11 mx-auto justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2.5'
                  } rounded-xl text-xs font-bold cursor-pointer transition ${
                    welcomeSection === 'dashboard'
                      ? 'bg-[#174EA6] text-white border border-[#D6B56D]/75 shadow-xs'
                      : 'text-blue-100 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <LayoutDashboard className={`${welcomeSidebarCollapsed ? 'w-5 h-5' : 'w-4 h-4'} text-[#D6B56D] shrink-0`} />
                  {!welcomeSidebarCollapsed && <span className="truncate">Dashboard</span>}
                </button>

                {/* 2. DEDICATED CA360 AI WORKFORCE ITEM IMMEDIATELY BELOW DASHBOARD (NO SCROLLBAR) */}
                <button
                  type="button"
                  onClick={() => handleOpenAiWorkforce('assistant')}
                  aria-current={welcomeSection === 'ai_workforce' ? 'page' : undefined}
                  className={`w-full flex items-center ${
                    welcomeSidebarCollapsed ? 'w-11 h-11 mx-auto justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-xl text-xs font-black tracking-wide cursor-pointer transition border overflow-visible ${
                    welcomeSection === 'ai_workforce'
                      ? 'bg-gradient-to-r from-[#102B60] via-[#174EA6] to-[#2B4C8C] text-white border-[#D6B56D] shadow-md'
                      : 'bg-[#091A38]/85 text-white border-[#D6B56D]/45 hover:border-[#D6B56D] hover:bg-[#102B60]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <BrainCircuit className={`${welcomeSidebarCollapsed ? 'w-5 h-5' : 'w-4 h-4'} text-[#D6B56D] shrink-0`} />
                    {!welcomeSidebarCollapsed && (
                      <span className="truncate">CA360 AI WORKFORCE</span>
                    )}
                  </span>
                  {!welcomeSidebarCollapsed && (
                    <Sparkles className="w-3.5 h-3.5 text-[#D6B56D] shrink-0" />
                  )}
                </button>
              </nav>

              <div className="pt-2 border-t border-white/15 space-y-1.5">
                {!welcomeSidebarCollapsed && (
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-blue-200/75">
                    Authorized Practice Suites
                  </div>
                )}
                <div className={welcomeSidebarCollapsed ? 'space-y-1.5' : 'space-y-1'}>
                  {SUITE_REGISTRY.filter((s) => isUserAuthorizedForSuite(currentUser, s.id).authorized).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void handleOpenSuite(s.id)}
                      title={s.name}
                      className={
                        welcomeSidebarCollapsed
                          ? 'w-11 h-11 mx-auto flex items-center justify-center rounded-xl border border-white/12 bg-[#091A38]/85 hover:bg-[#174EA6]/55 hover:border-[#D6B56D]/60 cursor-pointer transition shadow-xs'
                          : 'w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-xs font-semibold text-blue-100/90 hover:bg-white/10 hover:text-white cursor-pointer transition'
                      }
                    >
                      <span
                        className={`${
                          welcomeSidebarCollapsed ? 'w-8 h-8' : 'w-7 h-7'
                        } shrink-0 flex items-center justify-center`}
                      >
                        <SuitePedestalEmblem
                          suiteId={s.id}
                          size={welcomeSidebarCollapsed ? 'sm' : 'xs'}
                          showPedestal={false}
                          className={welcomeSidebarCollapsed ? '!w-8 !h-8' : '!w-7 !h-7'}
                        />
                      </span>
                      {!welcomeSidebarCollapsed && <span className="truncate">{s.shortName}</span>}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-2.5 border-t border-white/15 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  if (isUserAuthorizedForSuite(currentUser, 'utilities').authorized) {
                    void handleOpenSuite('utilities', 'firm');
                  } else {
                    setStorageModalOpen(true);
                  }
                }}
                title="Firm Settings & Governance"
                className={
                  welcomeSidebarCollapsed
                    ? 'w-11 h-11 mx-auto flex items-center justify-center rounded-xl text-blue-100/90 hover:bg-white/10 hover:text-white cursor-pointer transition'
                    : 'w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-blue-100/90 hover:bg-white/10 hover:text-white cursor-pointer transition'
                }
              >
                <Settings className={`${welcomeSidebarCollapsed ? 'w-5 h-5' : 'w-3.5 h-3.5'} text-[#D6B56D] shrink-0`} />
                {!welcomeSidebarCollapsed && <span className="truncate">Settings</span>}
              </button>
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(true)}
                title="Help, Shortcuts & Support Desk"
                className={
                  welcomeSidebarCollapsed
                    ? 'w-11 h-11 mx-auto flex items-center justify-center rounded-xl text-blue-100/90 hover:bg-white/10 hover:text-white cursor-pointer transition'
                    : 'w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-blue-100/90 hover:bg-white/10 hover:text-white cursor-pointer transition'
                }
              >
                <LifeBuoy className={`${welcomeSidebarCollapsed ? 'w-5 h-5' : 'w-3.5 h-3.5'} text-[#D6B56D] shrink-0`} />
                {!welcomeSidebarCollapsed && <span className="truncate">Help &amp; Support</span>}
              </button>
              {!welcomeSidebarCollapsed && (
                <div className="px-2 pt-1 text-[10px] text-blue-200/70">
                  Client &amp; RBAC Isolated
                </div>
              )}
            </div>
          </aside>

          <main className="flex-1 min-w-0 px-3 sm:px-6 py-6">
            {welcomeSection === 'ai_workforce' ? (
              <AiWorkforceCommandCenter
                key={`fullpage-${aiWorkforceInitialTab}`}
                fullPage
                initialTab={aiWorkforceInitialTab}
                state={state}
                currentUser={currentUser}
                onMutateState={updateStateAndSync}
                onBackToDashboard={() => handleBackToWelcome(true)}
                onOpenSuite={(suite, subTab) => void handleOpenSuite(suite, subTab)}
                onNotify={notify}
              />
            ) : (
              <MainWelcomeScreen
                state={state}
                currentUser={currentUser}
                activeDesignOption={state.appSettings?.dashboardDesignOption || 'option_e'}
                onSelectDesignOption={(opt) => {
                  updateStateAndSync((prev) => ({
                    ...prev,
                    appSettings: {
                      ...(prev.appSettings || defaultAppSettings(prev.ui.fy)),
                      dashboardDesignOption: opt,
                    },
                  }));
                  notify(`Applied dashboard design theme (${opt.toUpperCase()}).`, 'success');
                }}
                pendingUpdatesCount={pendingUpdatesCount}
                openingSuiteId={openingSuiteId}
                openSupportRequestsCount={openSupportCount}
                onOpenAdminSupportPanel={
                  isAdminUser(currentUser)
                    ? () => setAdminSupportModalOpen(true)
                    : undefined
                }
                onSupportRequestSubmitted={({ requestNumber, clientName, method }) => {
                  notify(
                    `Support request ${requestNumber} submitted for ${clientName} (${method}).`,
                    'success'
                  );
                  void refreshSupportSummary();
                }}
                onOpenSuite={(suite, subTab) => void handleOpenSuite(suite, subTab)}
                onLockedSuiteClick={(suiteName, reason) =>
                  setVaultGateInfo({ suiteName, reason })
                }
                onLockWorkspace={() =>
                  handleLockWorkspace('Workspace locked to switch operator login.')
                }
                onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
                onSelectClientAndOpenSuite={(clientCode, suite, subTab) =>
                  void handleOpenSuite(suite, subTab, { overrideClientCode: clientCode })
                }
                onChangeFY={handleChangeFY}
                onChangeTY={handleChangeTY}
                onToggleYearMode={handleToggleYearMode}
              />
            )}
          </main>
        </div>
      ) : activeSuite === 'gst' ? (
        <SuiteShell
          suite="gst"
          suiteTitle={getSuiteRegistryEntry('gst')?.name || 'GST Suite'}
          suiteSubtitle={getSuiteRegistryEntry('gst')?.subtitle || 'GSTR-1..11 · CMP-08 · ITC-04 · 2B Recon'}
          menuItems={gstMenu}
          activeMenuId={state.ui.gstTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'gst' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('gst', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <GstSuiteWorkspace
            state={state}
            currentUser={currentUser}
            activeTab={state.ui.gstTab || 'dashboard'}
            subFocus={suiteSubFocus?.suite === 'gst' ? suiteSubFocus : null}
            onChangeTab={(id) => handleOpenSuite('gst', id)}
            onAddReturn={(rec: GstReturnRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstReturns: [rec, ...(prev.gstReturns || [])],
                auditLogs: appendLog(
                  prev.auditLogs,
                  'GST',
                  `Added ${rec.returnType} (${rec.period} · FY ${rec.fy}) – ${rec.status}`,
                  rec.code
                ),
              }))
            }
            onUpdateReturn={(rec: GstReturnRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstReturns: (prev.gstReturns || []).map((g) => (g.id === rec.id ? rec : g)),
              }))
            }
            onDeleteReturn={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstReturns: (prev.gstReturns || []).filter((g) => g.id !== id),
              }))
            }
            onAddRecon={(item: Gst2bReconItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstRecon: [item, ...(prev.gstRecon || [])],
              }))
            }
            onUpdateRecon={(item: Gst2bReconItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstRecon: (prev.gstRecon || []).map((r) => (r.id === item.id ? item : r)),
              }))
            }
            onDeleteRecon={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstRecon: (prev.gstRecon || []).filter((r) => r.id !== id),
              }))
            }
            onAddRegistration={(reg: GstRegistrationRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstRegistrations: [reg, ...(prev.gstRegistrations || [])],
                auditLogs: appendLog(prev.auditLogs, 'GST', `Added GSTIN ${reg.gstin}`, reg.code),
              }))
            }
            onDeleteRegistration={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstRegistrations: (prev.gstRegistrations || []).filter((r) => r.id !== id),
              }))
            }
            onAddChallan={(ch: GstChallanRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstChallans: [ch, ...(prev.gstChallans || [])],
                auditLogs: appendLog(prev.auditLogs, 'GST', `Logged PMT-06 challan (${ch.cpin || ch.period})`, ch.code),
              }))
            }
            onDeleteChallan={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstChallans: (prev.gstChallans || []).filter((c) => c.id !== id),
              }))
            }
            onAddNotice={(n: GstNoticeRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstNotices: [n, ...(prev.gstNotices || [])],
                auditLogs: appendLog(prev.auditLogs, 'GST', `Logged GST Notice ${n.formRef} (${n.refNo})`, n.code),
              }))
            }
            onDeleteNotice={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstNotices: (prev.gstNotices || []).filter((n) => n.id !== id),
              }))
            }
            onLogJsonImport={(imp: GstJsonImportRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                gstImports: [imp, ...(prev.gstImports || [])].slice(0, 50),
                importHistory: [
                  {
                    id: uid(),
                    timestamp: new Date().toISOString(),
                    direction: 'Import',
                    suite: 'GST',
                    format: 'JSON',
                    fileName: imp.fileName,
                    recordCount: imp.mappedCount,
                    status: 'Success',
                    notes: imp.summary,
                  } as ImportExportHistoryItem,
                  ...(prev.importHistory || []),
                ].slice(0, 100),
              }))
            }
            onLogPortalCheck={(log: PortalDiagnosticLog) =>
              updateStateAndSync((prev) => ({
                ...prev,
                portalLogs: [log, ...(prev.portalLogs || [])].slice(0, 30),
                auditLogs: appendLog(prev.auditLogs, 'Portal', `${log.portal}: ${log.status} – ${log.message}`),
              }))
            }
            onPrintTab={() => handleOpenPrintPreview('gst')}
            onToggleChecklistItem={handleToggleChecklistItem}
            onAddChecklistItem={handleAddChecklistItem}
            onManageChecklists={undefined}
            onMutateState={(updater, auditSummary) =>
              updateStateAndSync((prev) => {
                const next = updater(prev);
                return auditSummary
                  ? { ...next, auditLogs: appendLog(next.auditLogs, 'GST', auditSummary) }
                  : next;
              })
            }
          />
        </SuiteShell>
      ) : activeSuite === 'incometax' ? (
        <SuiteShell
          suite="incometax"
          suiteTitle={getSuiteRegistryEntry('incometax')?.name || 'Income Tax & ITR Suite'}
          suiteSubtitle={getSuiteRegistryEntry('incometax')?.subtitle || 'ITR-1..7 & ITR-U · 1961 / 2025 Engine · AIS/26AS'}
          menuItems={itMenu}
          activeMenuId={state.ui.itTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'incometax' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('incometax', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <IncomeTaxWorkspace
            state={state}
            currentUser={currentUser}
            activeTab={state.ui.itTab || 'dashboard'}
            subFocus={suiteSubFocus?.suite === 'incometax' ? suiteSubFocus : null}
            onChangeTab={(id) => void handleOpenSuite('incometax', id)}
            onAddItr={(rec: ItrFilingRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                itrFilings: [rec, ...(prev.itrFilings || [])],
                auditLogs: appendLog(
                  prev.auditLogs,
                  'Income Tax',
                  `Added ${rec.itrForm} (${rec.regime}) – ${rec.status}`,
                  rec.code
                ),
              }))
            }
            onUpdateItr={(rec: ItrFilingRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                itrFilings: (prev.itrFilings || []).map((i) => (i.id === rec.id ? rec : i)),
              }))
            }
            onDeleteItr={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                itrFilings: (prev.itrFilings || []).filter((i) => i.id !== id),
              }))
            }
            onSaveComputation={(comp: TaxComputationRecord) =>
              updateStateAndSync((prev) => {
                const exists = (prev.taxComputations || []).some((c) => c.id === comp.id);
                const taxComputations = exists
                  ? (prev.taxComputations || []).map((c) => (c.id === comp.id ? comp : c))
                  : [comp, ...(prev.taxComputations || [])];
                return {
                  ...prev,
                  taxComputations,
                  auditLogs: appendLog(
                    prev.auditLogs,
                    'Income Tax',
                    `Saved tax computation (${comp.recommendedRegime} Regime recommended)`,
                    comp.code
                  ),
                };
              })
            }
            onDeleteComputation={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                taxComputations: (prev.taxComputations || []).filter((c) => c.id !== id),
              }))
            }
            onAddReconItem={(item: TdsReconRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                reconItems: [item, ...(prev.reconItems || [])],
              }))
            }
            onLogItImport={(log: ItImportedRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                itImports: [log, ...(prev.itImports || [])].slice(0, 50),
                importHistory: [
                  {
                    id: uid(),
                    timestamp: new Date().toISOString(),
                    direction: 'Import',
                    suite: 'Income Tax',
                    format: 'JSON',
                    fileName: log.fileName,
                    recordCount: log.mappedFieldsCount,
                    status: 'Success',
                    notes: log.summary,
                  } as ImportExportHistoryItem,
                  ...(prev.importHistory || []),
                ].slice(0, 100),
              }))
            }
            onProcessItImport={handleProcessIncomeTaxImport}
            onDeleteItImport={handleDeleteItImport}
            onAddDocument={(doc: ComplianceDocument) =>
              updateStateAndSync((prev) => {
                const base = {
                  ...prev,
                  documents: [doc, ...(prev.documents || [])],
                  auditLogs: appendLog(prev.auditLogs, 'Documents', `Added IT document: ${doc.category} – ${doc.title}`, doc.code),
                };
                return syncSuiteDocToCentralRepo(base, doc, currentUser?.name || 'Income Tax Desk');
              })
            }
            onUpdateDocument={(doc: ComplianceDocument) =>
              updateStateAndSync((prev) => {
                const base = {
                  ...prev,
                  documents: (prev.documents || []).map((d) => (d.id === doc.id ? doc : d)),
                };
                return syncSuiteDocToCentralRepo(base, doc, currentUser?.name || 'Income Tax Desk');
              })
            }
            onDeleteDocument={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                documents: (prev.documents || []).filter((d) => d.id !== id),
                auditLogs: appendLog(prev.auditLogs, 'Documents', `Deleted document ${id}`),
              }))
            }
            onChangeClient={handleChangeClient}
            onOpenClientMaster={(code) =>
              void handleOpenSuite('utilities', 'clients', {
                allowSuiteSwitch: true,
                overrideClientCode: code,
              })
            }
            onLogPortalCheck={(log: PortalDiagnosticLog) =>
              updateStateAndSync((prev) => ({
                ...prev,
                portalLogs: [log, ...(prev.portalLogs || [])].slice(0, 30),
                auditLogs: appendLog(prev.auditLogs, 'Portal', `${log.portal}: ${log.status} – ${log.message}`),
              }))
            }
            onPrintTab={() => handleOpenPrintPreview('incometax')}
            onToggleChecklistItem={handleToggleChecklistItem}
            onAddChecklistItem={handleAddChecklistItem}
            onManageChecklists={undefined}
            onMutateState={(updater, auditSummary) =>
              updateStateAndSync((prev) => {
                let next = updater(prev);
                const prevCodes = new Set((prev.clients || []).map((c) => c.code));
                const addedCodes = (next.clients || [])
                  .filter((c) => !prevCodes.has(c.code))
                  .map((c) => c.code);
                if (
                  addedCodes.length > 0 &&
                  currentUser?.id &&
                  currentUser.clientAllocation?.mode === 'selected'
                ) {
                  next = {
                    ...next,
                    appUsers: (next.appUsers || []).map((u) => {
                      if (u.id !== currentUser.id) return u;
                      const mergedAlloc = Array.from(
                        new Set([...(u.clientAllocation?.clientCodes || []), ...addedCodes])
                      );
                      const mergedAllowed = Array.from(
                        new Set([...(u.allowedClientCodes || []), ...addedCodes])
                      );
                      return {
                        ...u,
                        allowedClientCodes: mergedAllowed,
                        clientAllocation: u.clientAllocation
                          ? { ...u.clientAllocation, clientCodes: mergedAlloc }
                          : { mode: 'selected', clientCodes: mergedAlloc, clientGroupIds: [], departments: [] },
                      };
                    }),
                  };
                }
                return auditSummary
                  ? { ...next, auditLogs: appendLog(next.auditLogs, 'Income Tax', auditSummary) }
                  : next;
              })
            }
            onOpenUniversalImport={() => setUniversalImportOpen(true)}
            onNavigateSuite={(suiteId, subTab) => void handleOpenSuite(suiteId, subTab, { allowSuiteSwitch: true })}
          />
        </SuiteShell>
      ) : activeSuite === 'tds' ? (
        <SuiteShell
          suite="tds"
          suiteTitle={getSuiteRegistryEntry('tds')?.name || 'TDS / TCS Suite'}
          suiteSubtitle={getSuiteRegistryEntry('tds')?.subtitle || '24Q · 26Q · 27Q · 27EQ · 1961 / 2025 Section Mapping'}
          menuItems={tdsMenu}
          activeMenuId={state.ui.tdsSubView || 'welcome'}
          activeSubItemId={suiteSubFocus?.suite === 'tds' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('tds', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <TdsSuiteWorkspace
            state={state}
            currentUser={currentUser}
            activeView={state.ui.tdsSubView || 'welcome'}
            subFocus={suiteSubFocus?.suite === 'tds' ? suiteSubFocus : null}
            onChangeView={(v) => void handleOpenSuite('tds', v)}
            onOpenPrintPreview={handleOpenPrintPreview}
            onOpenPrintPreviewReport={(reportType, filters) =>
              handleOpenPrintPreview('tds_report', reportType, filters)
            }
            onNavigateToClientFilings={(clientCode) =>
              handleNavigateToFiling(state.ui.qtab, clientCode)
            }
            onAddFiling={handleOpenAddFiling}
            onQuickAddStandard={handleQuickAddStandard}
            onBulkAddForm={handleBulkAddForm}
            onEditFiling={handleOpenEditFiling}
            onDuplicateFiling={handleDuplicateFiling}
            onDeleteFiling={handleDeleteFiling}
            onSaveFiling={handleSaveFiling}
            onBulkUpdateStatus={handleBulkUpdateStatus}
            onChangeClient={handleChangeClient}
            highlightedFilingId={highlightedFilingId}
            onClearHighlight={() => setHighlightedFilingId(null)}
            onSearchDeductors={(dsearch) =>
              updateStateAndSync((prev) => ({ ...prev, ui: { ...prev.ui, dsearch } }))
            }
            onTogglePasswords={(showPw) =>
              updateStateAndSync((prev) => ({ ...prev, ui: { ...prev.ui, showPw } }))
            }
            onAddDeductor={handleOpenAddDeductor}
            onAutoCreateDeductor={(ded) =>
              updateStateAndSync((prev) => {
                if (prev.deductors.some((d) => d.code === ded.code || (ded.tan && d.tan === ded.tan))) {
                  return prev;
                }
                const synced = syncClientsAndDeductors([ded, ...prev.deductors], prev.clients || []);
                return {
                  ...prev,
                  deductors: synced.deductors,
                  clients: synced.clients,
                };
              })
            }
            onEditDeductor={handleOpenEditDeductor}
            onDeleteDeductor={handleDeleteDeductor}
            onImportExcelClick={() => tdsExcelInputRef.current?.click()}
            onExportExcel={handleExportExcel}
            onSelectQuarter={(qtab) =>
              updateStateAndSync((prev) => ({ ...prev, ui: { ...prev.ui, qtab } }))
            }
            onSelectFy={handleChangeFY}
            onFilterForm={(form) =>
              updateStateAndSync((prev) => ({ ...prev, ui: { ...prev.ui, form } }))
            }
            onFilterStatus={(status) =>
              updateStateAndSync((prev) => ({ ...prev, ui: { ...prev.ui, status } }))
            }
            onSearchFilings={(search) =>
              updateStateAndSync((prev) => ({ ...prev, ui: { ...prev.ui, search } }))
            }
            onAddDocument={(doc: ComplianceDocument) =>
              updateStateAndSync((prev) => {
                const base = {
                  ...prev,
                  documents: [doc, ...(prev.documents || [])],
                  auditLogs: appendLog(prev.auditLogs, 'Documents', `Logged document: ${doc.category} – ${doc.title}`, doc.code),
                };
                return syncSuiteDocToCentralRepo(base, doc, currentUser?.name || 'TDS Desk');
              })
            }
            onUpdateDocument={(doc: ComplianceDocument) =>
              updateStateAndSync((prev) => {
                const base = {
                  ...prev,
                  documents: (prev.documents || []).map((d) => (d.id === doc.id ? doc : d)),
                };
                return syncSuiteDocToCentralRepo(base, doc, currentUser?.name || 'TDS Desk');
              })
            }
            onDeleteDocument={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                documents: (prev.documents || []).filter((d) => d.id !== id),
              }))
            }
            onBulkCreateDocsChecklist={(docs: ComplianceDocument[]) =>
              updateStateAndSync((prev) => {
                let next: AppState = {
                  ...prev,
                  documents: [...docs, ...(prev.documents || [])],
                  auditLogs: appendLog(prev.auditLogs, 'Documents', `Created ${docs.length} checklist docs`, docs[0]?.code),
                };
                for (const d of docs) {
                  next = syncSuiteDocToCentralRepo(next, d, currentUser?.name || 'TDS Desk');
                }
                return next;
              })
            }
            onAddRecon={(item: TdsReconRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                reconItems: [item, ...(prev.reconItems || [])],
              }))
            }
            onUpdateRecon={(item: TdsReconRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                reconItems: (prev.reconItems || []).map((r) => (r.id === item.id ? item : r)),
              }))
            }
            onDeleteRecon={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                reconItems: (prev.reconItems || []).filter((r) => r.id !== id),
              }))
            }
            onBulkPullRecon={(items: TdsReconRecord[]) =>
              updateStateAndSync((prev) => ({
                ...prev,
                reconItems: [...items, ...(prev.reconItems || [])],
              }))
            }
            onAddNotice={(notice: NoticeRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                notices: [notice, ...(prev.notices || [])],
                auditLogs: appendLog(prev.auditLogs, 'Notices', `Logged notice ${notice.noticeType} (${notice.dinOrRef})`, notice.code),
              }))
            }
            onUpdateNotice={(notice: NoticeRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                notices: (prev.notices || []).map((n) => (n.id === notice.id ? notice : n)),
              }))
            }
            onDeleteNotice={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                notices: (prev.notices || []).filter((n) => n.id !== id),
              }))
            }
            onAddAuditNote={(summary: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                auditLogs: appendLog(prev.auditLogs, 'System', summary, prev.ui.client || undefined),
              }))
            }
            onQuickMarkStatus={handleQuickMarkStatus}
            onNavigateToFiling={handleNavigateToFiling}
            onAddCertificate={(cert: TdsCertificateRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                tdsCertificates: [cert, ...(prev.tdsCertificates || [])],
                auditLogs: appendLog(prev.auditLogs, 'Filing', `Issued ${cert.certType} for ${cert.deducteeName}`, cert.code),
              }))
            }
            onDeleteCertificate={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                tdsCertificates: (prev.tdsCertificates || []).filter((c) => c.id !== id),
              }))
            }
            onLogFvuResult={(rec: FvuProcessingRecord) =>
              updateStateAndSync((prev) => {
                const existing = prev.fvuRecords || [];
                const mappedExisting = rec.replacedRecordId
                  ? existing.map((f) =>
                      f.id === rec.replacedRecordId ? { ...f, supersededById: rec.id } : f
                    )
                  : existing;
                const nextList = [rec, ...mappedExisting.filter((f) => f.id !== rec.id)];
                return {
                  ...prev,
                  fvuRecords: nextList.slice(0, 30),
                  auditLogs: appendLog(
                    prev.auditLogs,
                    'FVU / TXT',
                    `${rec.processingStatus || 'Validated'} [${rec.importMode || 'import'}] ${rec.fileName} · ${rec.form} ${rec.quarter} FY ${rec.fy} (Errors: ${rec.errorCount}, Warnings: ${rec.warningCount})`,
                    rec.code
                  ),
                };
              })
            }
            onDeleteFvuRecord={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                fvuRecords: (prev.fvuRecords || []).filter((f) => f.id !== id),
                auditLogs: appendLog(prev.auditLogs, 'FVU / TXT', `Deleted uploaded FVU / TXT log`),
              }))
            }
            onLogImportExport={(item: ImportExportHistoryItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                importHistory: [item, ...(prev.importHistory || [])].slice(0, 100),
              }))
            }
            onToggleChecklistItem={handleToggleChecklistItem}
            onAddChecklistItem={handleAddChecklistItem}
            onManageChecklists={undefined}
            onMutateState={(updater, options) => {
              if (options?.highlightedFilingId !== undefined) {
                setHighlightedFilingId(options.highlightedFilingId);
              }
              updateStateAndSync(updater);
            }}
          />
        </SuiteShell>
      ) : activeSuite === 'utilities' ? (
        <SuiteShell
          suite="utilities"
          suiteTitle={getSuiteRegistryEntry('utilities')?.name || 'Common Utilities & Maintenance Suite'}
          suiteSubtitle={getSuiteRegistryEntry('utilities')?.subtitle || 'Master Data · Vault · Backups · DSC · Audit & Settings'}
          menuItems={utilMenu}
          activeMenuId={state.ui.utilTab || 'welcome'}
          activeSubItemId={suiteSubFocus?.suite === 'utilities' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('utilities', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <CommonUtilitiesWorkspace
            state={state}
            activeTab={state.ui.utilTab || 'welcome'}
            onChangeTab={(id) => void handleOpenSuite('utilities', id)}
            onSaveClientMaster={handleSaveClientMaster}
            onToggleClientArchive={(code: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                clients: (prev.clients || []).map((c) =>
                  c.code === code
                    ? {
                        ...c,
                        archived: !c.archived,
                        active: Boolean(c.archived),
                        auditHistory: [
                          {
                            id: uid(),
                            timestamp: new Date().toISOString(),
                            action: c.archived ? 'Restored' : 'Archived',
                            fieldSummary: c.archived ? 'Restored from Archive' : 'Moved to Archive',
                            actor: 'Practice Admin',
                          },
                          ...(c.auditHistory || []),
                        ],
                      }
                    : c
                ),
              }))
            }
            onDeleteClient={handleDeleteDeductor}
            onAddDocument={(doc: ComplianceDocument) =>
              updateStateAndSync((prev) => {
                const base = {
                  ...prev,
                  documents: [doc, ...(prev.documents || [])],
                };
                return syncSuiteDocToCentralRepo(base, doc, currentUser?.name || 'Master Repository');
              })
            }
            onUpdateDocument={(doc: ComplianceDocument) =>
              updateStateAndSync((prev) => {
                const base = {
                  ...prev,
                  documents: (prev.documents || []).map((d) => (d.id === doc.id ? doc : d)),
                };
                return syncSuiteDocToCentralRepo(base, doc, currentUser?.name || 'Master Repository');
              })
            }
            onDeleteDocument={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                documents: (prev.documents || []).filter((d) => d.id !== id),
              }))
            }
            onAddDsc={(dsc: DscTokenRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                dscTokens: [dsc, ...(prev.dscTokens || [])],
                auditLogs: appendLog(prev.auditLogs, 'DSC', `Added DSC metadata for ${dsc.holderName}`, dsc.code),
              }))
            }
            onDeleteDsc={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                dscTokens: (prev.dscTokens || []).filter((d) => d.id !== id),
              }))
            }
            onSaveUser={(user: AppUser) =>
              updateStateAndSync((prev) => {
                const list = prev.appUsers || [];
                const exists = list.some((u) => u.id === user.id);
                return {
                  ...prev,
                  appUsers: exists ? list.map((u) => (u.id === user.id ? user : u)) : [user, ...list],
                  auditLogs: appendLog(prev.auditLogs, 'Security', `${exists ? 'Updated' : 'Added'} user ${user.name} (${user.role})`),
                };
              })
            }
            onDeleteUser={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                appUsers: (prev.appUsers || []).filter((u) => u.id !== id),
              }))
            }
            onUpdateSettings={(appSettings: AppSettings) =>
              updateStateAndSync((prev) => ({
                ...prev,
                appSettings,
                auditLogs: appendLog(prev.auditLogs, 'Settings', 'Updated global application preferences & fee rates'),
              }))
            }
            onUpdateFirm={handleUpdateFirm}
            onUpdateSigner={handleUpdateSigner}
            onSaveDueDateItem={(item: DueDateCalendarItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                dueDateCalendar: (prev.dueDateCalendar || []).map((c) => (c.id === item.id ? item : c)),
                auditLogs: appendLog(
                  prev.auditLogs,
                  'Settings',
                  `Extended due date for ${item.returnType} (${item.quarterOrPeriod}) to ${item.extendedDueDate} [${item.notificationRef}]`
                ),
              }))
            }
            onLogBackup={(item: BackupHistoryItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                backupHistory: [item, ...(prev.backupHistory || [])].slice(0, 40),
                auditLogs: appendLog(prev.auditLogs, 'Backup', `Created ${item.scope} backup (${item.fileName})`),
              }))
            }
            onRestoreBackupState={(restoredRaw: any, autoBackupFirst: boolean) => {
              if (autoBackupFirst) handleBackupJson();
              updateStateAndSync((prev) =>
                ensureBaselineCalendarAndSync(
                  hydrateAppState({
                    ...prev,
                    ...restoredRaw,
                    ui: prev.ui,
                  })
                )
              );
            }}
            onResolveErrorLog={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                errorLogs: (prev.errorLogs || []).map((e) => (e.id === id ? { ...e, resolved: true } : e)),
              }))
            }
            onAddTask={(task: ComplianceTaskItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                complianceTasks: [task, ...(prev.complianceTasks || [])],
              }))
            }
            onToggleTask={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                complianceTasks: (prev.complianceTasks || []).map((t) =>
                  t.id === id
                    ? { ...t, checklistDone: !t.checklistDone, status: !t.checklistDone ? 'Completed' : 'Open' }
                    : t
                ),
              }))
            }
            onDeleteTask={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                complianceTasks: (prev.complianceTasks || []).filter((t) => t.id !== id),
              }))
            }
            onAddChecklistItem={handleAddChecklistItem}
            onUpdateChecklistItem={handleUpdateChecklistItem}
            onToggleChecklistItem={handleToggleChecklistItem}
            onDeleteChecklistItem={handleDeleteChecklistItem}
            onResetChecklistDefaults={handleResetChecklistDefaults}
            onSelectClient={handleChangeClient}
            onBulkSeedClauses={(items: AuditClauseItem[]) =>
              updateStateAndSync((prev) => ({
                ...prev,
                auditClauses: [...items, ...(prev.auditClauses || [])],
              }))
            }
            onUpdateClause={(item: AuditClauseItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                auditClauses: (prev.auditClauses || []).map((c) => (c.id === item.id ? item : c)),
              }))
            }
            onDeleteClause={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                auditClauses: (prev.auditClauses || []).filter((c) => c.id !== id),
              }))
            }
            onAddMsme={(item: Msme43bhItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                msmeEntries: [item, ...(prev.msmeEntries || [])],
              }))
            }
            onUpdateMsme={(item: Msme43bhItem) =>
              updateStateAndSync((prev) => ({
                ...prev,
                msmeEntries: (prev.msmeEntries || []).map((m) => (m.id === item.id ? item : m)),
              }))
            }
            onDeleteMsme={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                msmeEntries: (prev.msmeEntries || []).filter((m) => m.id !== id),
              }))
            }
            onAddUdin={(item: UdinRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                udinRegister: [item, ...(prev.udinRegister || [])],
              }))
            }
            onDeleteUdin={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                udinRegister: (prev.udinRegister || []).filter((u) => u.id !== id),
              }))
            }
            onAddRoc={(item: RocFilingRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                rocFilings: [item, ...(prev.rocFilings || [])],
              }))
            }
            onDeleteRoc={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                rocFilings: (prev.rocFilings || []).filter((r) => r.id !== id),
              }))
            }
            onAddInvoice={(item: FeeInvoiceRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                feeInvoices: [item, ...(prev.feeInvoices || [])],
              }))
            }
            onUpdateInvoice={(item: FeeInvoiceRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                feeInvoices: (prev.feeInvoices || []).map((v) => (v.id === item.id ? item : v)),
              }))
            }
            onDeleteInvoice={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                feeInvoices: (prev.feeInvoices || []).filter((v) => v.id !== id),
              }))
            }
            onAddComm={(entry: ClientCommEntry) =>
              updateStateAndSync((prev) => ({
                ...prev,
                clientComms: [entry, ...(prev.clientComms || [])],
              }))
            }
            onDeleteComm={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                clientComms: (prev.clientComms || []).filter((c) => c.id !== id),
              }))
            }
            onOpenPrintPreview={handleOpenPrintPreview}
            onOpenUpdateCenter={undefined}
            pendingUpdatesCount={pendingUpdatesCount}
            onMergeClients={(primaryCode, duplicateCodes) =>
              updateStateAndSync((prev) =>
                duplicateCodes.reduce(
                  (acc, dup) => mergeClientsNonDestructive(acc, primaryCode, dup).state,
                  prev
                )
              )
            }
            onUpdateState={(updater, auditSummary) =>
              updateStateAndSync((prev) => {
                const next = updater(prev);
                return auditSummary
                  ? { ...next, auditLogs: appendLog(next.auditLogs, 'Master Data', auditSummary) }
                  : next;
              })
            }
            currentUser={currentUser}
            onNotify={notify}
            onSupportSummaryUpdated={() => void refreshSupportSummary()}
            onOpenUniversalImport={() => setUniversalImportOpen(true)}
          />
        </SuiteShell>
      ) : activeSuite === 'accounting' ? (
        <SuiteShell
          suite="accounting"
          suiteTitle={getSuiteRegistryEntry('accounting')?.name || 'Accounting & Financial Management'}
          suiteSubtitle={getSuiteRegistryEntry('accounting')?.subtitle || 'Schedule III COA · Double-Entry Vouchers · TB / P&L / BS'}
          menuItems={accountingMenu}
          activeMenuId={state.ui.accountingTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'accounting' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('accounting', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <AccountingSuiteWorkspace
            state={state}
            activeTab={state.ui.accountingTab || 'dashboard'}
            currentUser={currentUser}
            onChangeTab={(id) => void handleOpenSuite('accounting', id)}
            onAddEntry={(entry: AccountingReconEntry) =>
              updateStateAndSync((prev) => ({
                ...prev,
                accountingEntries: [entry, ...(prev.accountingEntries || [])],
                auditLogs: appendLog(
                  prev.auditLogs,
                  'Accounting',
                  `Logged BRS entry: ${entry.bankName} – ${entry.particulars}`,
                  entry.code
                ),
              }))
            }
            onUpdateEntry={(entry: AccountingReconEntry) =>
              updateStateAndSync((prev) => ({
                ...prev,
                accountingEntries: (prev.accountingEntries || []).map((e) =>
                  e.id === entry.id ? entry : e
                ),
              }))
            }
            onDeleteEntry={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                accountingEntries: (prev.accountingEntries || []).filter((e) => e.id !== id),
              }))
            }
            onOpenUpdateCenter={undefined}
            onOpenBankingSuite={undefined}
            onMutateAccounting={(updater, auditSummary) =>
              updateStateAndSync((prev) => {
                const next = updater(prev);
                return auditSummary
                  ? { ...next, auditLogs: appendLog(next.auditLogs, 'Accounting', auditSummary) }
                  : next;
              })
            }
            onOpenUniversalImport={() => setUniversalImportOpen(true)}
          />
        </SuiteShell>
      ) : activeSuite === 'banking' ? (
        <SuiteShell
          suite="banking"
          suiteTitle={getSuiteRegistryEntry('banking')?.name || 'Banking & Bank Reconciliation Suite'}
          suiteSubtitle={getSuiteRegistryEntry('banking')?.subtitle || 'Accounts · AI Statement Extraction · Auto-Match BRS'}
          menuItems={bankingMenu}
          activeMenuId={state.ui.bankingTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'banking' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('banking', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <BankingSuiteWorkspace
            state={state}
            activeTab={state.ui.bankingTab || 'dashboard'}
            onChangeTab={(id) => void handleOpenSuite('banking', id)}
            onOpenAccountingSuite={undefined}
            onMutateBanking={(updater, auditSummary) =>
              updateStateAndSync((prev) => {
                const next = updater(prev);
                return auditSummary
                  ? { ...next, auditLogs: appendLog(next.auditLogs, 'Banking', auditSummary) }
                  : next;
              })
            }
          />
        </SuiteShell>
      ) : activeSuite === 'proformas' ? (
        <SuiteShell
          suite="proformas"
          suiteTitle={getSuiteRegistryEntry('proformas')?.name || 'ICAI & Statutory Proforma Library'}
          suiteSubtitle={getSuiteRegistryEntry('proformas')?.subtitle || 'Categories A–M · Dual-Act · Sign-Off & Export'}
          menuItems={proformaMenu}
          activeMenuId={state.ui.proformaTab || 'catalog'}
          activeSubItemId={suiteSubFocus?.suite === 'proformas' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('proformas', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <ProformaLibraryWorkspace
            state={state}
            activeTab={state.ui.proformaTab || 'catalog'}
            onChangeTab={(id) => void handleOpenSuite('proformas', id)}
            onSaveProforma={(record: ProformaEntryRecord) =>
              updateStateAndSync((prev) => {
                const list = prev.proformaRecords || [];
                const exists = list.some((r) => r.id === record.id);
                return {
                  ...prev,
                  proformaRecords: exists
                    ? list.map((r) => (r.id === record.id ? record : r))
                    : [record, ...list],
                  auditLogs: appendLog(
                    prev.auditLogs,
                    'Proformas',
                    `${exists ? 'Updated' : 'Saved'} ${record.templateId} (${record.status}) for ${record.code}`,
                    record.code
                  ),
                };
              })
            }
            onDeleteProforma={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                proformaRecords: (prev.proformaRecords || []).filter((r) => r.id !== id),
                auditLogs: appendLog(prev.auditLogs, 'Proformas', `Deleted proforma ${id}`),
              }))
            }
          />
        </SuiteShell>
      ) : activeSuite === 'audit' ? (
        <SuiteShell
          suite="audit"
          suiteTitle={getSuiteRegistryEntry('audit')?.name || 'Audit & Assurance Suite'}
          suiteSubtitle={getSuiteRegistryEntry('audit')?.subtitle || '23 Engagement Areas · SA 320 Materiality · Form 3CD'}
          menuItems={auditMenu}
          activeMenuId={state.ui.auditTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'audit' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('audit', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <AuditSuiteWorkspace
            state={state}
            activeTab={state.ui.auditTab || 'dashboard'}
            currentUser={currentUser}
            onChangeTab={(id) => void handleOpenSuite('audit', id)}
            onSaveWorkpaper={(wp: AuditEngagementPaper) =>
              updateStateAndSync((prev) => {
                const list = prev.auditWorkpapers || [];
                const exists = list.some((w) => w.id === wp.id);
                return {
                  ...prev,
                  auditWorkpapers: exists
                    ? list.map((w) => (w.id === wp.id ? wp : w))
                    : [wp, ...list],
                  auditLogs: appendLog(
                    prev.auditLogs,
                    'Audit',
                    `Saved ${wp.area} workpaper (${wp.status})`,
                    wp.code
                  ),
                };
              })
            }
            onSeedAll23Areas={(papers: AuditEngagementPaper[]) =>
              updateStateAndSync((prev) => ({
                ...prev,
                auditWorkpapers: [...papers, ...(prev.auditWorkpapers || [])],
                auditLogs: appendLog(
                  prev.auditLogs,
                  'Audit',
                  `Initialized ${papers.length} ICAI SA engagement area workpaper(s)`,
                  papers[0]?.code
                ),
              }))
            }
            onDeleteWorkpaper={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                auditWorkpapers: (prev.auditWorkpapers || []).filter((w) => w.id !== id),
                auditLogs: appendLog(prev.auditLogs, 'Audit', `Deleted audit workpaper ${id}`),
              }))
            }
          />
        </SuiteShell>
      ) : activeSuite === 'payroll' ? (
        <SuiteShell
          suite="payroll"
          suiteTitle={getSuiteRegistryEntry('payroll')?.name || 'Payroll & HR Compliance Suite'}
          suiteSubtitle={getSuiteRegistryEntry('payroll')?.subtitle || 'EPF · ESI · PT · Sec 192 / Cl. 392 TDS · 24Q'}
          menuItems={payrollMenu}
          activeMenuId={state.ui.payrollTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'payroll' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('payroll', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <PayrollSuiteWorkspace
            state={state}
            currentUser={currentUser}
            subFocus={suiteSubFocus?.suite === 'payroll' ? suiteSubFocus : null}
            onUpdateState={updateStateAndSync}
            activeTab={state.ui.payrollTab || 'dashboard'}
            onChangeTab={(id) => void handleOpenSuite('payroll', id)}
            onSaveEmployee={(emp: PayrollEmployeeRecord) =>
              updateStateAndSync((prev) => {
                const list = prev.payrollEmployees || [];
                const exists = list.some((e) => e.id === emp.id);
                return {
                  ...prev,
                  payrollEmployees: exists
                    ? list.map((e) => (e.id === emp.id ? emp : e))
                    : [emp, ...list],
                  auditLogs: appendLog(
                    prev.auditLogs,
                    'Payroll',
                    `${exists ? 'Updated' : 'Added'} employee ${emp.fullName} (${emp.empCode})`,
                    emp.code
                  ),
                };
              })
            }
            onDeleteEmployee={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                payrollEmployees: (prev.payrollEmployees || []).filter((e) => e.id !== id),
              }))
            }
            onLogPayrollRun={(runs: PayrollMonthlyRun[]) =>
              updateStateAndSync((prev) => ({
                ...prev,
                payrollRuns: [...runs, ...(prev.payrollRuns || [])],
                auditLogs: appendLog(
                  prev.auditLogs,
                  'Payroll',
                  `Processed monthly payroll run for ${runs.length} employee(s) (${runs[0]?.monthYear || ''})`,
                  runs[0]?.code
                ),
              }))
            }
            onDeletePayrollRun={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                payrollRuns: (prev.payrollRuns || []).filter((r) => r.id !== id),
              }))
            }
          />
        </SuiteShell>
      ) : activeSuite === 'mis' ? (
        <SuiteShell
          suite="mis"
          suiteTitle={getSuiteRegistryEntry('mis')?.name || 'MIS & Financial Analytics Suite'}
          suiteSubtitle={getSuiteRegistryEntry('mis')?.subtitle || 'Ratios · Deferred Tax · Effective Tax Rate · Progress'}
          menuItems={misMenu}
          activeMenuId={state.ui.misTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'mis' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('mis', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <MisSuiteWorkspace
            state={state}
            activeTab={state.ui.misTab || 'dashboard'}
            onChangeTab={(id) => void handleOpenSuite('mis', id)}
          />
        </SuiteShell>
      ) : activeSuite === 'global_tax' ? (
        <SuiteShell
          suite="global_tax"
          suiteTitle={getSuiteRegistryEntry('global_tax')?.name || 'Global Taxation & International Tax Advisory'}
          suiteSubtitle={getSuiteRegistryEntry('global_tax')?.subtitle || 'Sec 6 Residency · DTAA · Form 67 FTC · Form 3CEB TP'}
          menuItems={globalTaxMenu}
          activeMenuId={state.ui.globalTaxTab || 'residency'}
          activeSubItemId={suiteSubFocus?.suite === 'global_tax' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('global_tax', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <GlobalTaxSuiteWorkspace
            state={state}
            activeTab={state.ui.globalTaxTab || 'residency'}
            onChangeTab={(id) => void handleOpenSuite('global_tax', id)}
            onSaveForeignIncome={(entry: ForeignIncomeEntry) =>
              updateStateAndSync((prev) => ({
                ...prev,
                globalForeignIncomes: [entry, ...(prev.globalForeignIncomes || [])],
                auditLogs: appendLog(prev.auditLogs, 'Global Tax', `Logged ${entry.incomeCategory} (${entry.countryName})`, entry.code),
              }))
            }
            onDeleteForeignIncome={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                globalForeignIncomes: (prev.globalForeignIncomes || []).filter((x) => x.id !== id),
              }))
            }
            onSaveResidency={(entry: ResidentialStatusAssessment) =>
              updateStateAndSync((prev) => ({
                ...prev,
                residentialAssessments: [entry, ...(prev.residentialAssessments || [])],
                auditLogs: appendLog(prev.auditLogs, 'Global Tax', `Assessed Sec 6 Status: ${entry.computedStatus} (${entry.assesseeName})`, entry.code),
              }))
            }
            onSaveFtc={(entry: FtcComputationRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                ftcComputations: [entry, ...(prev.ftcComputations || [])],
                auditLogs: appendLog(prev.auditLogs, 'Global Tax', `Computed Rule 128 FTC ₹${entry.allowedFtcInr} (${entry.countryName})`, entry.code),
              }))
            }
            onDeleteFtc={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                ftcComputations: (prev.ftcComputations || []).filter((x) => x.id !== id),
              }))
            }
            onSaveTp={(entry: TransferPricingTransaction) =>
              updateStateAndSync((prev) => ({
                ...prev,
                tpTransactions: [entry, ...(prev.tpTransactions || [])],
                auditLogs: appendLog(prev.auditLogs, 'Global Tax', `Logged Form 3CEB TP with ${entry.aeName} (${entry.methodSelected})`, entry.code),
              }))
            }
            onDeleteTp={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                tpTransactions: (prev.tpTransactions || []).filter((x) => x.id !== id),
              }))
            }
          />
        </SuiteShell>
      ) : activeSuite === 'company_tax' ? (
        <SuiteShell
          suite="company_tax"
          suiteTitle={getSuiteRegistryEntry('company_tax')?.name || 'Company Taxation & Corporate Compliance'}
          suiteSubtitle={getSuiteRegistryEntry('company_tax')?.subtitle || '115BAA/BAB vs MAT 115JB · 43B(h) · ITR-6/3CD · MCA Filings'}
          menuItems={companyTaxMenu}
          activeMenuId={state.ui.companyTaxTab || 'dashboard'}
          activeSubItemId={suiteSubFocus?.suite === 'company_tax' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('company_tax', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <CompanyTaxSuiteWorkspace
            state={state}
            currentUser={currentUser}
            activeTab={state.ui.companyTaxTab || 'dashboard'}
            onChangeTab={(id) => void handleOpenSuite('company_tax', id)}
            onSaveCompanyTax={(rec: CompanyTaxComputationRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                companyTaxRecords: [rec, ...(prev.companyTaxRecords || [])],
                auditLogs: appendLog(prev.auditLogs, 'Company Tax', `Saved Corporate Tax & MAT working for ${rec.companyName}`, rec.code),
              }))
            }
            onDeleteCompanyTax={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                companyTaxRecords: (prev.companyTaxRecords || []).filter((r) => r.id !== id),
              }))
            }
            onSaveDisallowance={(rec: CorporateDisallowanceRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                corporateDisallowances: [rec, ...(prev.corporateDisallowances || [])],
                auditLogs: appendLog(prev.auditLogs, 'Company Tax', `Logged Sec ${rec.sectionCode} disallowance ₹${rec.disallowedAmount}`, rec.code),
              }))
            }
            onDeleteDisallowance={(id: string) =>
              updateStateAndSync((prev) => ({
                ...prev,
                corporateDisallowances: (prev.corporateDisallowances || []).filter((r) => r.id !== id),
              }))
            }
            onSaveResolution={(rec: BoardResolutionRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                boardResolutions: [rec, ...(prev.boardResolutions || [])],
                auditLogs: appendLog(prev.auditLogs, 'Company Tax', `Added Board Resolution ${rec.resolutionNo}`, rec.code),
              }))
            }
            onSaveRegisterEntry={(rec: StatutoryRegisterEntry) =>
              updateStateAndSync((prev) => ({
                ...prev,
                statutoryRegisters: [rec, ...(prev.statutoryRegisters || [])],
                auditLogs: appendLog(prev.auditLogs, 'Company Tax', `Updated ${rec.registerName}`, rec.code),
              }))
            }
            onAddRocFiling={(rec: RocFilingRecord) =>
              updateStateAndSync((prev) => ({
                ...prev,
                rocFilings: [rec, ...(prev.rocFilings || [])],
                auditLogs: appendLog(prev.auditLogs, 'MCA / ROC', `Logged ${rec.form} (${rec.status})`, rec.code),
              }))
            }
            onMutateState={updateStateAndSync}
            onOpenItr6Workbench={() => void handleOpenSuite('incometax', 'itr_form_wise', { allowSuiteSwitch: true })}
          />
        </SuiteShell>
      ) : (
        <SuiteShell
          suite="updates"
          suiteTitle={getSuiteRegistryEntry('updates')?.name || 'Software Update Center'}
          suiteSubtitle={getSuiteRegistryEntry('updates')?.subtitle || 'All 5 Suites · Official Monitoring · Safe Rollback'}
          menuItems={updateMenu}
          activeMenuId={state.ui.updateTab || 'overview'}
          activeSubItemId={suiteSubFocus?.suite === 'updates' ? suiteSubFocus.subItemId : null}
          onSelectMenu={(id, subAction, subItemId) => handleSuiteMenuSelect('updates', id, subAction, subItemId)}
          onBackToWelcome={() => handleBackToWelcome(true)}
          state={state}
          onChangeFY={handleChangeFY}
          onChangeTY={handleChangeTY}
          onToggleYearMode={handleToggleYearMode}
          onChangeClient={handleChangeClient}
          currentUser={currentUser}
          onOpenUpdateCenter={handleSwitchToUpdateCenter}
          onPendingUpdatesChange={setPendingUpdatesCount}
          onOpenPortalManager={() => setGovPortalModalOpen(true)}
          onOpenClientMaster={() =>
            void handleOpenSuite('utilities', 'clients', { allowSuiteSwitch: true })
          }
          onOpenDocRepository={() =>
            void handleOpenSuite('utilities', 'vault', { allowSuiteSwitch: true })
          }
          onOpenShortcutsHelp={() => setShortcutsModalOpen(true)}
          onOpenAiWorkforce={() => handleOpenAiWorkforce()}
          onMutateState={updateStateAndSync}
        >
          <UpdateCenter
            state={state}
            activeTab={state.ui.updateTab || 'overview'}
            onChangeTab={(id) => void handleOpenSuite('updates', id)}
            onUpdatePolicy={(updatePolicy: UpdateSettingsPolicy) =>
              updateStateAndSync((prev) => ({
                ...prev,
                appSettings: {
                  ...prev.appSettings!,
                  updatePolicy,
                },
                auditLogs: appendLog(
                  prev.auditLogs,
                  'Update Center',
                  `Updated Software Update Policy (${updatePolicy.monitoringFrequency} monitoring)`
                ),
              }))
            }
            onApplyServerUpdateResult={(res) => {
              updateStateAndSync((prev) => ({
                ...prev,
                appVersion: res.appVersion || prev.appVersion,
                suiteVersions: res.suiteVersions || prev.suiteVersions,
                statutoryRuleVersions: res.statutoryRuleVersions || prev.statutoryRuleVersions,
                dueDateCalendar: res.dueDateCalendar || prev.dueDateCalendar,
                updateHistory: res.updateHistory || prev.updateHistory,
                auditLogs: appendLog(prev.auditLogs, 'Update Center', res.summary),
              }));
              void refreshPendingUpdates();
            }}
          />
        </SuiteShell>
      )}

      {/* AI Compliance Assistant Slide-Over Drawer */}
      <AiComplianceDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        state={state}
        currentUser={currentUser}
        onMutateState={updateStateAndSync}
      />

      {/* Modals */}
      {deductorModalOpen && (
        <DeductorModal
          deductor={editingDeductor}
          isNew={isNewDeductor}
          onSave={handleSaveDeductor}
          onClose={() => setDeductorModalOpen(false)}
          existingCodes={state.deductors.map((d) => d.code)}
        />
      )}

      {filingModalOpen && (
        <FilingModal
          record={editingFiling}
          isNew={isNewFiling}
          deductors={state.deductors}
          onSave={handleSaveFiling}
          onBulkSave={handleBulkSaveFilings}
          onViewExisting={handleViewExistingFiling}
          onClose={() => setFilingModalOpen(false)}
          existingRecords={state.records}
          initialTab={filingModalInitialTab}
          yearMode={state.ui.yearMode}
          noteTemplates={state.noteTemplates}
          onSaveTemplates={(noteTemplates) =>
            updateStateAndSync((prev) => ({ ...prev, noteTemplates }))
          }
          appSettings={state.appSettings}
          dueDateCalendar={state.dueDateCalendar}
        />
      )}

      {importData && (
        <ImportModal
          importData={importData}
          onApply={handleApplyImport}
          onClose={() => setImportData(null)}
        />
      )}

      {storageModalOpen && (
        <StorageInfoModal
          serverInfo={serverInfo}
          onClose={() => setStorageModalOpen(false)}
          onForceSync={async () => {
            setIsSyncing(true);
            await saveServerState(state);
            const info = await fetchServerInfo();
            if (info) setServerInfo(info);
            setIsSyncing(false);
          }}
          isSyncing={isSyncing}
        />
      )}

      {/* Ctrl+K Authorized Global Search Palette */}
      <GlobalSearchPalette
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        state={state}
        currentUser={currentUser}
        recentRecords={recentSearchRecords}
        onSelectResult={handleSelectGlobalSearchResult}
        onSelectRecent={handleSelectRecentSearch}
      />

      {/* Keyboard Shortcuts Reference Modal */}
      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        currentUser={currentUser}
      />

      {/* Dedicated Hidden Excel File Input for Deductors Tab Excel Import */}
      <input
        ref={tdsExcelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportExcelFile(f);
          e.target.value = '';
        }}
      />

      {/* Universal 9-Step File Import & XML Financial Engine Modal */}
      <UniversalDataImporterModal
        open={universalImportOpen}
        onClose={() => setUniversalImportOpen(false)}
        state={state}
        initialSuite={activeSuite}
        actorName={currentUser.name}
        onCommitState={(updater, auditSummary) =>
          updateStateAndSync((prev) => {
            const rawNext = updater(prev);
            const next = migrateLegacyDataToCentralMaster(rawNext);
            return auditSummary && !auditSummary.startsWith('Universal Import')
              ? { ...next, auditLogs: appendLog(next.auditLogs, 'Universal Import', auditSummary) }
              : next;
          })
        }
        onNavigateToDestination={handleNavigateToImportDestination}
      />

      {/* Administrator-Only Client Support & Remote Assistance Desk Modal */}
      {adminSupportModalOpen && (currentUser.role === 'Admin' || currentUser.role === 'Super Admin') && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Administrator Client Support Desk"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdminSupportModalOpen(false);
          }}
        >
          <div className="bg-[#f8fafc] rounded-2xl max-w-6xl w-full max-h-[90vh] flex flex-col border border-slate-200 border-t-4 border-t-[#881337] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-[#fff1f2] text-[#881337]">
                  <LifeBuoy className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                    Administrator Client Support &amp; Remote Desk
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Manage support requests, assign CA staff, schedule Teams sessions &amp; track resolution.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminSupportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close Admin Support Desk"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <AdminSupportPanel
                currentUser={currentUser}
                staffUsers={state.appUsers || []}
                onNotify={notify}
                onSummaryUpdated={() => void refreshSupportSummary()}
              />
            </div>
          </div>
        </div>
      )}

      {/* Universal Government Portal Access & Client Credential Vault Modal */}
      <GovPortalAccessModal
        open={govPortalModalOpen}
        onClose={() => setGovPortalModalOpen(false)}
        state={state}
        activeSuite={activeSuite}
        actorName={currentUser.name}
        onMutateState={(updater, summary) =>
          updateStateAndSync((prev) => {
            const next = updater(prev);
            return summary
              ? { ...next, auditLogs: appendLog(next.auditLogs, 'Portal', summary, prev.ui.client) }
              : next;
          })
        }
      />

      {/* Suite Access Locked Dialog */}
      {vaultGateInfo && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Suite Access Restricted"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVaultGateInfo(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 border-t-4 border-t-[#881337] shadow-2xl overflow-hidden animate-toast-enter">
            <div className="bg-slate-50 px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#881337] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Lock className="w-4 h-4 text-[#f5d061]" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#881337]">
                    Security Vault · Suite Locked
                  </div>
                  <h3 className="text-sm font-extrabold text-[#0f2145] truncate">{vaultGateInfo.suiteName}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVaultGateInfo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close access dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="p-3.5 rounded-xl bg-[#fff1f2] border border-[#fecdd3] text-[#881337] font-semibold leading-relaxed">
                {vaultGateInfo.reason ||
                  `Your active account (${currentUser.role}) does not hold permission to access ${vaultGateInfo.suiteName}.`}
              </div>
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Current Operator
                  </div>
                  <div className="font-bold text-[#0f2145] truncate mt-0.5">{currentUser.name}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Role Clearance
                  </div>
                  <div className="font-bold text-[#881337] mt-0.5">{currentUser.role}</div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setVaultGateInfo(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold cursor-pointer"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const suiteTitle = vaultGateInfo.suiteName;
                    setVaultGateInfo(null);
                    handleLockWorkspace(`Switch operator login to access ${suiteTitle}.`);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#f5d061]" />
                  <span>Switch Operator Login</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Native Print Container */}
      {!isPrintPreview && <PrintReport state={state} />}
    </div>
  );
}
