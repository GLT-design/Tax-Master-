import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  AppState,
  AppUser,
  DashboardCardConfig,
  DashboardDesignOptionId,
  DashboardSectionId,
  DashboardWidgetId,
  SuiteId,
  UserDashboardConfig,
} from '../types';
import {
  ManagedSuiteId,
  SUITE_REGISTRY,
  SuiteRegistryItem,
  SuiteIconKey,
  isUserAuthorizedForSuite,
} from '../config/suiteRegistry';
import {
  WELCOME_FREQUENT_SHORTCUTS,
  WELCOME_SUITE_GROUPS,
  WelcomeSuiteGroupId,
  getSuiteQuickLinks,
  getWelcomeSuiteCategoryLabel,
} from '../config/suiteMenus';
import { renderSuiteMenuIcon } from './SuiteMenuIcon';
import { DigitalClock } from './DigitalClock';
import {
  ayOf,
  diff,
  fmtD,
  is2025Act,
  isOpen,
  isOverdue,
  todayISO,
} from '../utils/tds';
import {
  buildDefaultDueDateCalendar,
  getEffectiveCalendarDate,
  PORTAL_URLS,
} from '../utils/dueDateCalendar';
import { searchClientsAcrossSuites } from '../utils/masterSync';
import { computeClientMasterKpis } from '../utils/clientMasterEngine';
import { buildMissingDocsAggregateCount } from '../utils/documentRepositoryEngine';
import {
  DEFAULT_SECTION_ORDER,
  filterAppStateForUser,
  getDesignationMatrixSpec,
  hasSuiteFeaturePermission,
  isAdminUser,
  isClientLoginUser,
  resolveUserDashboardConfig,
} from '../utils/accessGovernanceEngine';
import {
  BRAND_PALETTE,
  CA_LOGO_PRIMARY_PATH,
  CA_RECEPTION_IMG_PATH,
  getSuiteTheme,
} from '../config/suiteThemes';
import {
  CaMonogramBadge,
  getSuiteGlowSpec,
  SuitePedestalEmblem,
} from './SuitePedestalEmblem';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  CreditCard,
  ExternalLink,
  Eye,
  FileCheck2,
  FolderArchive,
  FolderCog,
  FolderOpen,
  Globe,
  Keyboard,
  Landmark,
  Layers,
  LayoutGrid,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Unlock,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { ClientAssistancePanel } from './ClientAssistancePanel';
import { isMacPlatform } from '../utils/keyboardShortcuts';

interface MainWelcomeScreenProps {
  state: AppState;
  currentUser?: AppUser | null;
  previewMode?: boolean;
  previewUser?: AppUser | null;
  dashboardConfigOverride?: UserDashboardConfig;
  activeDesignOption?: DashboardDesignOptionId;
  onSelectDesignOption?: (designId: DashboardDesignOptionId) => void;
  pendingUpdatesCount?: number;
  openingSuiteId?: SuiteId | null;
  openSupportRequestsCount?: number;
  onOpenAdminSupportPanel?: () => void;
  onSupportRequestSubmitted?: (info: { requestNumber: string; clientName: string; method: string }) => void;
  onOpenSuite: (suite: SuiteId, subTab?: string) => void;
  onLockedSuiteClick?: (suiteName: string, reason?: string) => void;
  onSelectClientAndOpenSuite: (clientCode: string, suite: SuiteId, subTab?: string) => void;
  onLockWorkspace?: () => void;
  onOpenShortcutsHelp?: () => void;
  onChangeFY: (fy: string) => void;
  onChangeTY: (ty: string) => void;
  onToggleYearMode: (mode: 'fy' | 'ty') => void;
}

interface DashboardDesignOptionSpec {
  id: DashboardDesignOptionId;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  paletteHint: string;
  galleryStyle: '3d' | 'light';
  recommended?: boolean;
  highlights: string[];
}

export const DASHBOARD_DESIGN_OPTIONS: DashboardDesignOptionSpec[] = [
  {
    id: 'option_a',
    code: 'OPTION A',
    title: 'Executive Command Centre',
    subtitle: 'Structured CA Command Intelligence & Light Launcher',
    description:
      'High-clarity executive KPI strips, 3-column statutory triage, and crisp light-surface suite cards designed for audit & partner review.',
    paletteHint: 'Corporate Navy #102B60 + Crisp White',
    galleryStyle: 'light',
    highlights: ['4 Executive KPI Cards', 'Light Suite Launcher Grid', 'Compliance Deadlines Feed'],
  },
  {
    id: 'option_b',
    code: 'OPTION B',
    title: 'Premium 3D Sliding Suite Gallery',
    subtitle: 'Panoramic Midnight Navy + 5-Panel 3D Pedestal Carousel',
    description:
      'Dark-glass horizontal 3D sliding gallery with luminous suite pedestals, keyboard/wheel sliding, and elevated spotlight stage.',
    paletteHint: 'Midnight Navy #050C1F + Champagne Gold #E6C265',
    galleryStyle: '3d',
    highlights: ['5-Panel 3D Sliding Gallery', 'Obsidian Dark-Glass Cards', 'Elevated 3D Pedestal Stage'],
  },
  {
    id: 'option_c',
    code: 'OPTION C',
    title: 'Futuristic Enterprise Workspace',
    subtitle: 'Dark-Glass Finance Intelligence & Neural Telemetry',
    description:
      'End-to-end midnight obsidian intelligence cards, luminous neon-accent metrics, and high-contrast compliance calendar telemetry.',
    paletteHint: 'Obsidian #040B1C + Electric Cyan & Violet',
    galleryStyle: '3d',
    highlights: ['Dark-Glass KPI Telemetry', 'Midnight Pipeline Matrix', 'Luminous Calendar Grid'],
  },
  {
    id: 'option_d',
    code: 'OPTION D',
    title: 'Modern Professional CA Workspace',
    subtitle: 'Minimalist Pearl Daylight + Streamlined Task Queue',
    description:
      'Ultra-clean minimalist workspace pairing daylight suite tiles with dedicated my-tasks queue and direct statutory portal links.',
    paletteHint: 'Pearl Light #F8FAFC + Royal Blue #174EA6',
    galleryStyle: 'light',
    highlights: ['Minimalist Daylight Surface', 'Compact Quick Suite Strip', 'Direct IT / GST / MCA Links'],
  },
  {
    id: 'option_e',
    code: 'OPTION E',
    title: 'Recommended Fusion (A + B)',
    subtitle: 'Executive Command Intelligence + 5-Panel 3D Sliding Gallery',
    description:
      'Best-of-both enterprise cockpit combining Executive Command Centre KPIs and 3-column review queues with the 5-panel horizontal 3D suite carousel.',
    paletteHint: 'Executive Cockpit + Midnight 3D Suite Carousel',
    galleryStyle: '3d',
    recommended: true,
    highlights: ['Recommended Default', 'Executive KPIs + 3-Col Review', '5-Panel 3D Sliding Gallery'],
  },
];

function renderSuiteIcon(iconKey: SuiteIconKey, className = 'w-5 h-5') {
  switch (iconKey) {
    case 'receipt':
      return <ReceiptText className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'file-check':
      return <FileCheck2 className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'credit-card':
      return <CreditCard className={className} />;
    case 'library':
      return <BookOpen className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'users-round':
      return <UsersRound className={className} />;
    case 'bar-chart':
      return <BarChart3 className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'building-2':
      return <Building2 className={className} />;
    case 'folder-cog':
      return <FolderCog className={className} />;
    case 'refresh-cw':
      return <RefreshCw className={className} />;
  }
}

export const MainWelcomeScreen: React.FC<MainWelcomeScreenProps> = ({
  state,
  currentUser,
  previewMode = false,
  previewUser,
  dashboardConfigOverride,
  activeDesignOption,
  onSelectDesignOption,
  pendingUpdatesCount = 0,
  openingSuiteId = null,
  openSupportRequestsCount = 0,
  onOpenAdminSupportPanel,
  onSupportRequestSubmitted,
  onOpenSuite,
  onLockedSuiteClick,
  onSelectClientAndOpenSuite,
  onLockWorkspace,
  onOpenShortcutsHelp,
  onChangeFY,
  onChangeTY,
  onToggleYearMode,
}) => {
  const effectiveUser = previewUser ?? currentUser ?? null;

  // Enforce strict per-user client & suite isolation across all dashboard metrics & searches
  const scopedState = useMemo(
    () => filterAppStateForUser(state, effectiveUser),
    [state, effectiveUser]
  );

  // Resolve individual dashboard configuration bounded strictly by allocated suites
  const dashboardConfig = useMemo(() => {
    if (dashboardConfigOverride) {
      const uidKey = effectiveUser?.id || 'guest';
      return resolveUserDashboardConfig(effectiveUser, {
        ...scopedState,
        dashboardConfigs: {
          ...(scopedState.dashboardConfigs || {}),
          [uidKey]: dashboardConfigOverride,
        },
      });
    }
    return resolveUserDashboardConfig(effectiveUser, scopedState);
  }, [dashboardConfigOverride, effectiveUser, scopedState]);

  const { firm, ui, records, gstReturns = [], itrFilings = [], dscTokens = [], documents = [] } = scopedState;
  const designationSpec = useMemo(
    () => getDesignationMatrixSpec(effectiveUser),
    [effectiveUser]
  );
  const isClientPortal = useMemo(
    () => isClientLoginUser(effectiveUser),
    [effectiveUser]
  );

  const resolvedDesignOption: DashboardDesignOptionId =
    activeDesignOption || state.appSettings?.dashboardDesignOption || 'option_e';
  const activeDesignMeta = useMemo(
    () =>
      DASHBOARD_DESIGN_OPTIONS.find((d) => d.id === resolvedDesignOption) ||
      DASHBOARD_DESIGN_OPTIONS[4],
    [resolvedDesignOption]
  );

  const [quickQuery, setQuickQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<WelcomeSuiteGroupId>('all');
  const [galleryStyle, setGalleryStyle] = useState<'3d' | 'light'>(activeDesignMeta.galleryStyle);
  const [showAllGalleryGrid, setShowAllGalleryGrid] = useState(false);
  const [carouselStart, setCarouselStart] = useState(0);
  const carouselDragStartX = useRef<number | null>(null);

  // Design Gallery Modal state
  const [designGalleryOpen, setDesignGalleryOpen] = useState(false);
  const [galleryOptionIdx, setGalleryOptionIdx] = useState(() =>
    Math.max(0, DASHBOARD_DESIGN_OPTIONS.findIndex((d) => d.id === resolvedDesignOption))
  );
  const [selectedDesignDraft, setSelectedDesignDraft] = useState<DashboardDesignOptionId>(
    resolvedDesignOption
  );
  const [designCompareMode, setDesignCompareMode] = useState(false);
  const [designFullScreen, setDesignFullScreen] = useState(false);

  useEffect(() => {
    setGalleryStyle(activeDesignMeta.galleryStyle);
    const idx = DASHBOARD_DESIGN_OPTIONS.findIndex((d) => d.id === resolvedDesignOption);
    if (idx >= 0) setGalleryOptionIdx(idx);
    setSelectedDesignDraft(resolvedDesignOption);
  }, [activeDesignMeta.galleryStyle, resolvedDesignOption]);

  const isDarkTelemetryTheme = resolvedDesignOption === 'option_c';
  const isMinimalDaylightTheme = resolvedDesignOption === 'option_d';

  const handleAuraMove = useCallback(
    (e: React.MouseEvent<HTMLElement>, maxTilt = 5, liftPx = -4, scale = 1.01) => {
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const px = Math.max(-0.5, Math.min(0.5, x / rect.width - 0.5));
      const py = Math.max(-0.5, Math.min(0.5, y / rect.height - 0.5));
      const rx = (-py * maxTilt * 2).toFixed(2);
      const ry = (px * maxTilt * 2).toFixed(2);
      el.style.setProperty('--mx', `${x.toFixed(1)}px`);
      el.style.setProperty('--my', `${y.toFixed(1)}px`);
      el.style.setProperty('--rx', `${rx}deg`);
      el.style.setProperty('--ry', `${ry}deg`);
      el.style.setProperty('--ty', `${liftPx}px`);
      el.style.setProperty('--sc', `${scale}`);
    },
    []
  );

  const handleAuraLeave = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const el = e.currentTarget;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--ty', '0px');
    el.style.setProperty('--sc', '1');
  }, []);

  const clientsCount = scopedState.clients?.length || scopedState.deductors.length;
  const activeMode = ui.yearMode || 'fy';
  const act2025 = is2025Act(activeMode === 'ty' ? ui.ty : ui.fy, activeMode);

  const fyTds = records.filter((r) => r.fy === ui.fy);
  const tdsOverdue = fyTds.filter(isOverdue).length;
  const tdsOpen = fyTds.filter(isOpen).length;
  const tdsFiled = fyTds.filter((r) => r.status === 'Filed').length;

  const fyGst = gstReturns.filter((g) => g.fy === ui.fy);
  const gstFiled = fyGst.filter((g) => g.status === 'Filed' || g.status === 'Nil Filed').length;

  const fyItr = itrFilings.filter((i) => i.fy === ui.fy);
  const itrVerified = fyItr.filter(
    (i) => i.status === 'e-Verified' || i.status === 'Processed u/s 143(1)'
  ).length;

  const totalScheduledReturns = fyTds.length + fyGst.length + fyItr.length;
  const totalFiledReturns = tdsFiled + gstFiled + itrVerified;
  const practiceCompliancePct =
    totalScheduledReturns > 0
      ? Math.round((totalFiledReturns / totalScheduledReturns) * 100)
      : 0;
  const openNoticesCount =
    (scopedState.notices || []).filter((n) => n.status === 'Open').length +
    (scopedState.gstNotices || []).filter((n) => n.status === 'Open').length;
  const urgentActionsCount = tdsOverdue + openNoticesCount;

  const searchMatches = useMemo(() => {
    if (!quickQuery.trim()) return [];
    return searchClientsAcrossSuites(scopedState, quickQuery).slice(0, 6);
  }, [scopedState, quickQuery]);

  const authorizedSuitesList = useMemo(
    () => SUITE_REGISTRY.filter((s) => isUserAuthorizedForSuite(effectiveUser, s.id).authorized),
    [effectiveUser]
  );
  const authorizedCount = authorizedSuitesList.length;

  // Individual Dashboard: only allocated, visible, non-restricted suite cards ordered per user's config
  const visibleAllocatedCards = useMemo(() => {
    const cardMap = new Map<ManagedSuiteId, DashboardCardConfig>(
      dashboardConfig.cards.map((c) => [c.suiteId, c])
    );
    const items: Array<{ suite: SuiteRegistryItem; cardConfig: DashboardCardConfig }> = [];
    SUITE_REGISTRY.forEach((suite, idx) => {
      const auth = isUserAuthorizedForSuite(effectiveUser, suite.id);
      if (!auth.authorized) return;
      const cfg = cardMap.get(suite.id);
      if (
        cfg &&
        (!cfg.visible || cfg.permissionState === 'Hidden' || cfg.permissionState === 'Restricted')
      ) {
        return;
      }
      items.push({
        suite,
        cardConfig: cfg || {
          suiteId: suite.id,
          order: idx,
          size: idx < 4 ? 'md' : 'sm',
          visible: true,
          permissionState: 'Interactive',
        },
      });
    });
    return items.sort((a, b) => a.cardConfig.order - b.cardConfig.order);
  }, [dashboardConfig.cards, effectiveUser]);

  const visibleSuiteIdSet = useMemo(
    () => new Set(visibleAllocatedCards.map((item) => item.suite.id)),
    [visibleAllocatedCards]
  );

  const visibleGroupTabs = useMemo(() => {
    return WELCOME_SUITE_GROUPS.map((grp) => {
      const count =
        grp.id === 'all'
          ? visibleAllocatedCards.length
          : grp.suiteIds.filter((id) => visibleSuiteIdSet.has(id)).length;
      return { ...grp, visibleCount: count };
    }).filter((grp) => grp.id === 'all' || grp.visibleCount > 0);
  }, [visibleAllocatedCards.length, visibleSuiteIdSet]);

  const activeGroupSafe: WelcomeSuiteGroupId = visibleGroupTabs.some((g) => g.id === activeGroup)
    ? activeGroup
    : 'all';

  const activeGroupMeta = useMemo(
    () => WELCOME_SUITE_GROUPS.find((g) => g.id === activeGroupSafe) || WELCOME_SUITE_GROUPS[0],
    [activeGroupSafe]
  );

  const clientKpis = useMemo(() => computeClientMasterKpis(scopedState), [scopedState]);
  const missingDocsCount = useMemo(
    () => buildMissingDocsAggregateCount(scopedState, ui.fy || '2026-27'),
    [scopedState, ui.fy]
  );
  const centralDocsTotal = (scopedState.centralDocuments || []).length || documents.length;
  const pendingApprovalsCount = useMemo(
    () => (scopedState.clientChangeApprovals || []).filter((r) => r.status === 'Pending Approval').length,
    [scopedState.clientChangeApprovals]
  );
  const portalCredsCount = (scopedState.clientPortalCredentials || []).length;
  const utilitiesAuth = useMemo(
    () => isUserAuthorizedForSuite(effectiveUser, 'utilities'),
    [effectiveUser]
  );

  const filteredSuites = useMemo(() => {
    if (activeGroupSafe === 'all') return visibleAllocatedCards;
    const allowedSet = new Set(activeGroupMeta.suiteIds);
    return visibleAllocatedCards.filter((item) => allowedSet.has(item.suite.id));
  }, [activeGroupSafe, activeGroupMeta, visibleAllocatedCards]);

  // Visible Frequent Shortcuts bounded by both user's suite authorization and Individual Dashboard Config
  const visibleShortcuts = useMemo(() => {
    const scConfigMap = new Map(dashboardConfig.shortcuts.map((s) => [s.shortcutId, s]));
    return WELCOME_FREQUENT_SHORTCUTS.filter((sc) => {
      if (!isUserAuthorizedForSuite(effectiveUser, sc.suiteId).authorized) return false;
      const cfg = scConfigMap.get(sc.id);
      if (cfg) {
        return cfg.visible && cfg.permissionState !== 'Hidden' && cfg.permissionState !== 'Restricted';
      }
      return true;
    });
  }, [dashboardConfig.shortcuts, effectiveUser]);

  const metricsBySuite: Record<ManagedSuiteId, Array<{ label: string; value: string | number }>> = {
    accounting: [
      { label: 'Ledgers', value: (scopedState.ledgerAccounts || []).length },
      { label: 'Vouchers (FY)', value: (scopedState.accountingVouchers || []).filter((v) => v.fy === ui.fy).length },
      { label: 'Fixed Assets', value: (scopedState.fixedAssets || []).length },
    ],
    incometax: [
      { label: 'ITRs (FY ' + ui.fy.slice(2) + ')', value: fyItr.length },
      { label: 'e-Verified', value: itrVerified },
      { label: 'Computations', value: (scopedState.taxComputations || []).length },
    ],
    gst: [
      { label: 'Returns (FY)', value: fyGst.length },
      { label: 'Filed', value: gstFiled },
      { label: 'GSTINs', value: (scopedState.gstRegistrations || []).length },
    ],
    tds: [
      { label: 'Returns (FY)', value: fyTds.length },
      { label: 'Filed', value: tdsFiled },
      { label: tdsOverdue > 0 ? 'Overdue' : 'Pending', value: tdsOverdue > 0 ? tdsOverdue : tdsOpen },
    ],
    audit: [
      { label: 'Audit Areas', value: 23 },
      { label: 'Workpapers', value: (scopedState.auditWorkpapers || []).length },
      { label: 'UDINs', value: (scopedState.udinRegister || []).length },
    ],
    proformas: [
      { label: 'Categories', value: 'A – M (13)' },
      { label: 'Regimes', value: '1961 & 2025' },
      { label: 'Saved WPs', value: (scopedState.proformaRecords || []).length },
    ],
    payroll: [
      { label: 'Employees', value: (scopedState.payrollEmployees || []).length },
      { label: 'Runs', value: (scopedState.payrollRuns || []).length },
      { label: 'TDS Basis', value: act2025 ? 'Cl. 392' : 'Sec 192' },
    ],
    banking: [
      { label: 'Bank Accts', value: (scopedState.bankAccounts || []).length },
      { label: 'Stmt Lines', value: (scopedState.bankStatementLines || []).length },
      {
        label: 'Unmatched',
        value: (scopedState.bankStatementLines || []).filter((l) => l.reconStatus === 'Unmatched').length,
      },
    ],
    mis: [
      { label: 'Dual Acts', value: '1961 / 2025' },
      { label: 'Computations', value: (scopedState.taxComputations || []).length },
      { label: 'ITRs / GST', value: fyItr.length + fyGst.length },
    ],
    global_tax: [
      { label: 'Foreign', value: (scopedState.globalForeignIncomes || []).length },
      { label: 'Form 67', value: (scopedState.ftcComputations || []).length },
      { label: '3CEB / TP', value: (scopedState.tpTransactions || []).length },
    ],
    company_tax: [
      { label: 'MAT', value: (scopedState.companyTaxRecords || []).length },
      { label: 'ROC', value: (scopedState.rocFilings || []).length },
      { label: 'Board', value: (scopedState.boardResolutions || []).length },
    ],
    utilities: [
      { label: 'Clients', value: clientsCount },
      { label: 'Vault Docs', value: centralDocsTotal },
      { label: 'DSC', value: dscTokens.length },
    ],
    updates: [
      { label: 'Version', value: `v${scopedState.appVersion || '4.2'}` },
      { label: 'Pending', value: pendingUpdatesCount },
      { label: 'Rules', value: (scopedState.statutoryRuleVersions || []).length },
    ],
  };

  const workloadBySuite = useMemo(() => {
    const activeFy = ui.fy || '2026-27';
    const today = todayISO();
    const fyStartYear = parseInt(activeFy, 10) || 2026;
    const fyEndYear = fyStartYear + 1;

    const storedCalendarForFy = (scopedState.dueDateCalendar || []).filter((c) => c.fy === activeFy);
    const activeCalendar =
      storedCalendarForFy.length > 0 ? storedCalendarForFy : buildDefaultDueDateCalendar(activeFy);

    const resolveCalendarCountdown = (
      calSuites: Array<'GST' | 'Income Tax' | 'TDS/TCS' | 'Tax Audit'>,
      fallbackLabel: string
    ) => {
      const matching = activeCalendar
        .filter((item) => calSuites.includes(item.suite))
        .map((item) => {
          const eff = getEffectiveCalendarDate(item);
          return {
            item,
            effectiveDate: eff,
            daysLeft: diff(eff, today),
          };
        })
        .filter((entry) => Boolean(entry.effectiveDate) && !Number.isNaN(entry.daysLeft));

      const upcoming = matching
        .filter((e) => e.daysLeft >= 0)
        .sort((a, b) => a.daysLeft - b.daysLeft);
      const picked =
        upcoming[0] || matching.sort((a, b) => b.daysLeft - a.daysLeft)[0];

      if (!picked) {
        return {
          dueCountdown: 'Scheduled',
          dueTone: 'clear' as const,
          dueDateDisplay: `FY ${activeFy}`,
          nextReturn: fallbackLabel,
        };
      }

      const d = picked.daysLeft;
      const dueCountdown =
        d === 0
          ? 'Due Today'
          : d < 0
            ? `Overdue ${Math.abs(d)}d`
            : `${d}d left`;
      const dueTone: 'urgent' | 'soon' | 'normal' | 'clear' =
        d <= 0 ? 'urgent' : d <= 15 ? 'soon' : 'normal';

      return {
        dueCountdown,
        dueTone,
        dueDateDisplay: fmtD(picked.effectiveDate),
        nextReturn: picked.item.returnType || fallbackLabel,
      };
    };

    const resolveFixedCountdown = (targetIso: string, returnLabel: string) => {
      const d = diff(targetIso, today);
      if (Number.isNaN(d)) {
        return {
          dueCountdown: 'Scheduled',
          dueTone: 'clear' as const,
          dueDateDisplay: fmtD(targetIso),
          nextReturn: returnLabel,
        };
      }
      return {
        dueCountdown: d === 0 ? 'Due Today' : d < 0 ? `Overdue ${Math.abs(d)}d` : `${d}d left`,
        dueTone: (d <= 0 ? 'urgent' : d <= 15 ? 'soon' : 'normal') as 'urgent' | 'soon' | 'normal',
        dueDateDisplay: fmtD(targetIso),
        nextReturn: returnLabel,
      };
    };

    const openComplianceFor = (
      suites: Array<'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Common'>
    ) =>
      (scopedState.complianceTasks || []).filter(
        (t) =>
          (!t.fy || t.fy === activeFy) &&
          !t.checklistDone &&
          t.status !== 'Completed' &&
          suites.includes(t.suite)
      ).length;

    const [curY, curM, curD] = today.split('-').map((n) => parseInt(n, 10));
    const pfMonth = curD > 15 ? (curM === 12 ? 1 : curM + 1) : curM;
    const pfYear = curD > 15 && curM === 12 ? curY + 1 : curY;
    const nextPfIso = `${pfYear}-${String(pfMonth).padStart(2, '0')}-15`;

    const pendingRocs = (scopedState.rocFilings || []).filter(
      (r) => r.fy === activeFy && r.status !== 'Filed' && r.status !== 'Approved'
    );
    const earliestRocDue = pendingRocs
      .map((r) => r.dueDate)
      .filter((d) => Boolean(d) && !Number.isNaN(Date.parse(d)))
      .sort()[0];

    const earliestDsc = (dscTokens || [])
      .map((d) => d.expiryDate)
      .filter((d) => Boolean(d) && !Number.isNaN(Date.parse(d)) && diff(d, today) >= -30)
      .sort()[0];

    const draftVouchers = (scopedState.accountingVouchers || []).filter(
      (v) => v.fy === activeFy && v.status === 'Draft'
    ).length;
    const openScrutiny = (scopedState.accountingWorkbench?.scrutinyFindings || []).filter(
      (f) => f.fy === activeFy && f.reviewerStatus === 'Open'
    ).length;
    const accountingTasks = openComplianceFor(['Accounting']);
    const accountingPending = draftVouchers + openScrutiny + accountingTasks;

    const itPendingReturns = fyItr.filter(
      (i) => i.status !== 'e-Verified' && i.status !== 'Processed u/s 143(1)'
    ).length;
    const itNoticesOpen = (scopedState.itNotices || []).filter((n) => n.status === 'Open').length;
    const itTasks = openComplianceFor(['Income Tax']);
    const itPending = itPendingReturns + itNoticesOpen + itTasks;

    const gstPendingReturns = fyGst.filter(
      (g) => g.status !== 'Filed' && g.status !== 'Nil Filed'
    ).length;
    const gstNoticesOpen = (scopedState.gstNotices || []).filter((n) => n.status === 'Open').length;
    const gstReconPending = (scopedState.gstRecon || []).filter(
      (r) => r.fy === activeFy && r.status !== 'Matched'
    ).length;
    const gstTasks = openComplianceFor(['GST']);
    const gstPending = gstPendingReturns + gstNoticesOpen + gstReconPending + gstTasks;

    const tdsNoticesOpen = (scopedState.notices || []).filter((n) => n.status === 'Open').length;
    const tdsTasks = openComplianceFor(['TDS/TCS']);
    const tdsPending = tdsOpen + tdsOverdue + tdsNoticesOpen + tdsTasks;

    const auditPapersOpen = (scopedState.auditWorkpapers || []).filter(
      (w) => w.fy === activeFy && w.status !== 'Approved'
    ).length;
    const auditClausesOpen = (scopedState.auditClauses || []).filter(
      (c) => c.fy === activeFy && c.status === 'Pending Working Paper'
    ).length;
    const auditPending = auditPapersOpen + auditClausesOpen;

    const proformaDrafts = (scopedState.proformaRecords || []).filter(
      (p) => p.fy === activeFy && p.status !== 'Approved' && p.status !== 'Archived'
    ).length;

    const payrollLeaves = (scopedState.payrollLeaveRequests || []).filter(
      (l) => l.status === 'Pending'
    ).length;
    const payrollOpenTasks = (scopedState.payrollTasks || []).filter(
      (t) => t.status !== 'Completed'
    ).length;
    const payrollPending = payrollLeaves + payrollOpenTasks;

    const bankUnmatched = (scopedState.bankStatementLines || []).filter(
      (l) => l.reconStatus === 'Unmatched'
    ).length;
    const bankTasks = openComplianceFor(['Banking']);
    const bankPending = bankUnmatched + bankTasks;

    const misPending =
      (scopedState.itrGapRegister || []).filter((g) => g.status !== 'USER_VERIFIED').length +
      openComplianceFor(['Common']);

    const ftcPending = (scopedState.ftcComputations || []).filter(
      (f) => f.fy === activeFy && f.form67Status === 'Pending'
    ).length;
    const tpPending = (scopedState.tpTransactions || []).filter(
      (t) => t.fy === activeFy && t.form3cebStatus !== 'Filed' && t.form3cebStatus !== 'Certified (CA)'
    ).length;
    const globalPending = ftcPending + tpPending;

    const rocPending = pendingRocs.length;
    const utilitiesPending =
      clientKpis.pendingKycCount + missingDocsCount + pendingApprovalsCount;

    const result: Record<
      ManagedSuiteId,
      {
        pendingTasks: number;
        pendingLabel: string;
        dueCountdown: string;
        dueTone: 'urgent' | 'soon' | 'normal' | 'clear';
        dueDateDisplay: string;
        nextReturn: string;
      }
    > = {
      accounting: {
        pendingTasks: accountingPending,
        pendingLabel:
          accountingPending > 0
            ? `${draftVouchers} draft · ${openScrutiny} scrutiny`
            : 'All ledgers balanced',
        ...resolveCalendarCountdown(['Tax Audit'], 'Schedule III & Audit Close'),
      },
      incometax: {
        pendingTasks: itPending,
        pendingLabel:
          itPending > 0
            ? `${itPendingReturns} ITRs · ${itNoticesOpen} notices`
            : 'All ITRs e-verified',
        ...resolveCalendarCountdown(['Income Tax'], 'ITR Filing Window'),
      },
      gst: {
        pendingTasks: gstPending,
        pendingLabel:
          gstPending > 0
            ? `${gstPendingReturns} returns · ${gstReconPending} 2B recon`
            : 'GSTR-1 / 3B up to date',
        ...resolveCalendarCountdown(['GST'], 'Monthly GSTR-1 / 3B'),
      },
      tds: {
        pendingTasks: tdsPending,
        pendingLabel:
          tdsPending > 0
            ? `${tdsOverdue} overdue · ${tdsOpen} open · ${tdsNoticesOpen} notices`
            : 'Quarterly statements filed',
        ...resolveCalendarCountdown(['TDS/TCS'], '24Q / 26Q / 27Q / 27EQ'),
      },
      audit: {
        pendingTasks: auditPending,
        pendingLabel:
          auditPending > 0
            ? `${auditPapersOpen} workpapers · ${auditClausesOpen} 3CD clauses`
            : 'Workpapers signed off',
        ...resolveCalendarCountdown(['Tax Audit'], 'Form 3CA/3CB-3CD'),
      },
      proformas: {
        pendingTasks: proformaDrafts,
        pendingLabel:
          proformaDrafts > 0
            ? `${proformaDrafts} workpapers in review`
            : 'All proformas approved',
        dueCountdown: proformaDrafts > 0 ? 'Active Cycle' : 'Ready',
        dueTone: proformaDrafts > 0 ? 'normal' : 'clear',
        dueDateDisplay: `13 Categories`,
        nextReturn: 'A–M Working Paper Templates',
      },
      payroll: {
        pendingTasks: payrollPending,
        pendingLabel:
          payrollPending > 0
            ? `${payrollLeaves} leaves · ${payrollOpenTasks} tasks`
            : 'Payroll queue clear',
        ...resolveFixedCountdown(nextPfIso, 'Monthly PF / ESIC Remittance'),
      },
      banking: {
        pendingTasks: bankPending,
        pendingLabel:
          bankPending > 0
            ? `${bankUnmatched} unmatched BRS lines`
            : 'Bank statements reconciled',
        dueCountdown: bankUnmatched > 0 ? `${bankUnmatched} Unmatched` : 'Reconciled',
        dueTone: bankUnmatched > 0 ? 'soon' : 'clear',
        dueDateDisplay: `Live BRS`,
        nextReturn: 'Statement Auto-Match & Recon',
      },
      mis: {
        pendingTasks: misPending,
        pendingLabel:
          misPending > 0
            ? `${misPending} schema / review items`
            : 'Partner MIS synchronized',
        ...resolveCalendarCountdown(['Tax Audit', 'Income Tax'], 'Quarterly MIS & ITR Close'),
      },
      global_tax: {
        pendingTasks: globalPending,
        pendingLabel:
          globalPending > 0
            ? `${ftcPending} Form 67 · ${tpPending} Form 3CEB`
            : 'Cross-border filings current',
        ...resolveFixedCountdown(`${fyEndYear}-10-31`, 'Form 3CEB / Transfer Pricing'),
      },
      company_tax: {
        pendingTasks: rocPending,
        pendingLabel:
          rocPending > 0 ? `${rocPending} pending MCA / ROC forms` : 'MCA / MAT filings current',
        ...resolveFixedCountdown(
          earliestRocDue || `${fyEndYear}-10-30`,
          pendingRocs[0]?.form ? `ROC ${pendingRocs[0].form}` : 'AOC-4 / Annual Filing'
        ),
      },
      utilities: {
        pendingTasks: utilitiesPending,
        pendingLabel:
          utilitiesPending > 0
            ? `${clientKpis.pendingKycCount} KYC · ${missingDocsCount} missing docs`
            : 'Masters & vault healthy',
        ...(earliestDsc
          ? resolveFixedCountdown(earliestDsc, 'Next DSC Token Renewal')
          : {
              dueCountdown: pendingApprovalsCount > 0 ? `${pendingApprovalsCount} Approvals` : 'Synced',
              dueTone: (pendingApprovalsCount > 0 ? 'soon' : 'clear') as 'soon' | 'clear',
              dueDateDisplay: `${clientsCount} Clients`,
              nextReturn: 'Client Master & Cloud Vault',
            }),
      },
      updates: {
        pendingTasks: pendingUpdatesCount,
        pendingLabel:
          pendingUpdatesCount > 0
            ? `${pendingUpdatesCount} statutory updates queued`
            : 'All statutory rules current',
        dueCountdown: pendingUpdatesCount > 0 ? 'Action Needed' : 'Up to Date',
        dueTone: pendingUpdatesCount > 0 ? 'soon' : 'clear',
        dueDateDisplay: `v${scopedState.appVersion || '4.2'}`,
        nextReturn: 'CBDT / CBIC Rulebook Engine',
      },
    };

    return result;
  }, [
    ui.fy,
    scopedState.dueDateCalendar,
    scopedState.complianceTasks,
    scopedState.rocFilings,
    scopedState.accountingVouchers,
    scopedState.accountingWorkbench?.scrutinyFindings,
    scopedState.itNotices,
    scopedState.gstNotices,
    scopedState.gstRecon,
    scopedState.notices,
    scopedState.auditWorkpapers,
    scopedState.auditClauses,
    scopedState.proformaRecords,
    scopedState.payrollLeaveRequests,
    scopedState.payrollTasks,
    scopedState.bankStatementLines,
    scopedState.itrGapRegister,
    scopedState.ftcComputations,
    scopedState.tpTransactions,
    scopedState.appVersion,
    dscTokens,
    fyItr,
    fyGst,
    tdsOpen,
    tdsOverdue,
    clientKpis.pendingKycCount,
    missingDocsCount,
    pendingApprovalsCount,
    clientsCount,
    pendingUpdatesCount,
  ]);

  const widgetMap = useMemo(
    () => new Map(dashboardConfig.widgets.map((w) => [w.widgetId, w])),
    [dashboardConfig.widgets]
  );

  const isWidgetShown = useCallback(
    (widgetId: DashboardWidgetId) => {
      const w = widgetMap.get(widgetId);
      if (!w) return true;
      return w.visible && w.permissionState !== 'Hidden' && w.permissionState !== 'Restricted';
    },
    [widgetMap]
  );

  const orderedSections = useMemo(() => {
    const base =
      dashboardConfig.sectionOrder && dashboardConfig.sectionOrder.length > 0
        ? dashboardConfig.sectionOrder
        : DEFAULT_SECTION_ORDER;
    const seen = new Set<DashboardSectionId>();
    const list: DashboardSectionId[] = [];
    [...base, ...DEFAULT_SECTION_ORDER].forEach((sec) => {
      if (!seen.has(sec)) {
        seen.add(sec);
        list.push(sec);
      }
    });
    return list.filter((sec) => dashboardConfig.sectionVisibility[sec] !== false);
  }, [dashboardConfig.sectionOrder, dashboardConfig.sectionVisibility]);

  const upcomingDeadlinesForWidgets = useMemo(() => {
    const activeFy = ui.fy || '2026-27';
    const today = todayISO();
    const cal = (scopedState.dueDateCalendar || []).filter((c) => c.fy === activeFy);
    const list = cal.length > 0 ? cal : buildDefaultDueDateCalendar(activeFy);
    const allowedSuiteNames = new Set(
      authorizedSuitesList.map((s) =>
        s.id === 'gst'
          ? 'GST'
          : s.id === 'incometax'
          ? 'Income Tax'
          : s.id === 'tds'
          ? 'TDS/TCS'
          : s.id === 'audit'
          ? 'Tax Audit'
          : s.shortName
      )
    );
    return list
      .filter((item) => isAdminUser(effectiveUser) || allowedSuiteNames.has(item.suite))
      .map((item) => {
        const eff = getEffectiveCalendarDate(item);
        return { item, eff, daysLeft: diff(eff, today) };
      })
      .filter((entry) => Boolean(entry.eff) && !Number.isNaN(entry.daysLeft))
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 4);
  }, [authorizedSuitesList, effectiveUser, scopedState.dueDateCalendar, ui.fy]);

  const openScopedTasks = useMemo(
    () =>
      (scopedState.complianceTasks || [])
        .filter((t) => !t.checklistDone && t.status !== 'Completed')
        .slice(0, 4),
    [scopedState.complianceTasks]
  );

  const calendarMonthCells = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const label = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(now);
    const dueDays = new Set<number>();
    upcomingDeadlinesForWidgets.forEach(({ eff }) => {
      if (eff) {
        const dt = new Date(eff);
        if (!Number.isNaN(dt.getTime()) && dt.getMonth() === month && dt.getFullYear() === year) {
          dueDays.add(dt.getDate());
        }
      }
    });
    return {
      label,
      todayDate: now.getDate(),
      leadingEmpty: firstDay,
      daysInMonth,
      dueDays,
    };
  }, [upcomingDeadlinesForWidgets]);

  const renderSection = (secId: DashboardSectionId) => {
    if (secId === 'hero') {
      return (
        <section
          key="hero"
          className="relative rounded-3xl overflow-hidden border border-[#1E3A7A]/70 shadow-[0_20px_54px_rgba(4,12,34,0.28)] bg-[#050E26] text-white"
        >
          {/* Panoramic Midnight Navy -> Royal Blue Silk & Architectural Glow Backdrop (Concept Option A/B/C/D) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 78% 24%, rgba(230, 194, 101, 0.22) 0%, rgba(23, 78, 166, 0.45) 38%, rgba(5, 14, 38, 0.98) 82%)',
            }}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 280"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
          >
            <defs>
              <linearGradient id="welcomeHeroWave" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#174EA6" stopOpacity="0.1" />
                <stop offset="55%" stopColor="#E6C265" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.15" />
              </linearGradient>
            </defs>
            <path
              d="M0,235 Q320,170 640,210 T1200,155 L1200,280 L0,280 Z"
              fill="url(#welcomeHeroWave)"
              opacity="0.35"
            />
            <path
              d="M0,250 Q380,190 760,225 T1200,175"
              fill="none"
              stroke="#E6C265"
              strokeOpacity="0.48"
              strokeWidth="1.8"
            />
          </svg>

          <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            {/* Left 5 Columns: Preserved CA Logo + Gold CA Monogram + Brand Title + Period Switcher & Client Search */}
            <div className="lg:col-span-5 space-y-4">
              <div className="flex flex-wrap items-center gap-3.5">
                {/* Preserved Firm CA Logo */}
                <div className="w-20 h-20 rounded-2xl bg-white p-2 border-2 border-[#E6C265] shadow-[0_12px_32px_rgba(0,0,0,0.5)] shrink-0 flex items-center justify-center overflow-hidden">
                  <img
                    src={firm.logo || CA_LOGO_PRIMARY_PATH}
                    alt={firm.name || 'TAXMASTER PRO PRACTICE HUB Emblem'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain object-center rounded-xl"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F3E6C5] text-[#091A38] text-[10px] font-extrabold uppercase tracking-wider">
                      <ShieldCheck className="w-3 h-3 text-[#102B60]" />
                      <span>{designationSpec.label}</span>
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/10 border border-[#E6C265]/40 text-[10px] font-mono text-[#F3E6C5]">
                      Vault: {effectiveUser?.documentAccessLevel || designationSpec.docAccessLevel}
                    </span>
                    <CaMonogramBadge size="xs" />
                  </div>

                  <h1 className="text-lg sm:text-xl xl:text-2xl font-black uppercase tracking-tight text-white leading-tight">
                    {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
                  </h1>
                  <p className="text-[11.5px] font-medium text-[#F3E6C5]/90 leading-snug">
                    {isClientPortal
                      ? 'Client Self-Service Compliance & Document Vault Portal'
                      : firm.tagline || 'Your Complete CA Practice Companion • Accounting, Tax, Audit & AI Workforce'}
                    {firm.frn ? ` · FRN ${firm.frn}` : ''}
                  </p>
                </div>
              </div>

              {/* Controls Row: Regime Toggle + Client Search */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                <div className="sm:col-span-5 rounded-xl bg-[#091B42]/90 border border-white/15 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#F3E6C5] shrink-0">
                    {activeMode === 'ty' ? `TY ${ui.ty}` : `FY ${ui.fy}`}
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={previewMode}
                      onClick={() => {
                        onToggleYearMode('fy');
                        if (parseInt(ui.fy, 10) >= 2026) onChangeFY('2025-26');
                      }}
                      className={`px-2 py-1 rounded-md text-[10px] font-extrabold cursor-pointer transition whitespace-nowrap disabled:opacity-60 ${
                        !act2025
                          ? 'bg-[#2563EB] text-white shadow-xs'
                          : 'bg-white/10 text-blue-100 hover:bg-white/20'
                      }`}
                    >
                      1961-Act
                    </button>
                    <button
                      type="button"
                      disabled={previewMode}
                      onClick={() => {
                        onToggleYearMode('ty');
                        if (ui.ty === 'N/A' || parseInt(ui.ty, 10) < 2026) onChangeTY('2026-27');
                      }}
                      className={`px-2 py-1 rounded-md text-[10px] font-extrabold cursor-pointer transition whitespace-nowrap disabled:opacity-60 ${
                        act2025
                          ? 'bg-[#16835B] text-white shadow-xs'
                          : 'bg-white/10 text-blue-100 hover:bg-white/20'
                      }`}
                    >
                      2025-Act
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-7 relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#E6C265]" />
                  <input
                    type="search"
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder={
                      isClientPortal
                        ? 'Search my entity filings & documents...'
                        : 'Search Clients, PAN, TAN, GSTIN...'
                    }
                    aria-label="Jump to allocated client by Name, Code, PAN, TAN"
                    className="w-full bg-[#091B42]/90 border border-white/20 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-blue-200/70 focus:outline-none focus:ring-2 focus:ring-[#E6C265]/40 focus:border-[#E6C265] transition"
                  />
                  {searchMatches.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1.5 bg-white text-[#18243A] rounded-xl shadow-2xl border border-[#DCE3EC] z-40 overflow-hidden divide-y divide-slate-100">
                      {searchMatches.map((m) => {
                        const gstAuth = visibleSuiteIdSet.has('gst');
                        const itAuth = visibleSuiteIdSet.has('incometax');
                        const tdsAuth = visibleSuiteIdSet.has('tds');
                        return (
                          <div
                            key={m.code}
                            className="p-2.5 text-xs hover:bg-[#F4F7FC] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold truncate">
                                {m.code} · {m.name || 'Unnamed Client'}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                PAN: {m.pan || '—'} · TAN: {m.tan || '—'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {gstAuth && (
                                <button
                                  type="button"
                                  onClick={() => onSelectClientAndOpenSuite(m.code, 'gst')}
                                  className="px-2 py-1 rounded bg-[#EDF8F9] hover:bg-[#087F8C] hover:text-white text-[#087F8C] text-[10.5px] font-bold cursor-pointer"
                                >
                                  GST
                                </button>
                              )}
                              {itAuth && (
                                <button
                                  type="button"
                                  onClick={() => onSelectClientAndOpenSuite(m.code, 'incometax')}
                                  className="px-2 py-1 rounded bg-[#F3F1FC] hover:bg-[#5745A5] hover:text-white text-[#5745A5] text-[10.5px] font-bold cursor-pointer"
                                >
                                  ITR
                                </button>
                              )}
                              {tdsAuth && (
                                <button
                                  type="button"
                                  onClick={() => onSelectClientAndOpenSuite(m.code, 'tds', 'filing')}
                                  className="px-2 py-1 rounded bg-[#FBF2F5] hover:bg-[#963D59] hover:text-white text-[#963D59] text-[10.5px] font-bold cursor-pointer"
                                >
                                  TDS
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Center 4 Columns: Centered CA Advisory Reception Showcase Photo (zero edge-cramping) */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center">
              <div className="w-full max-w-[360px] mx-auto rounded-2xl bg-[#071434]/90 border-2 border-[#E6C265]/55 p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.45)] overflow-hidden">
                <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden bg-[#050E26]">
                  <img
                    src={CA_RECEPTION_IMG_PATH}
                    alt="CA Advisory Practice Reception Showcase"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-[center_22%]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#050E26]/90 to-transparent"
                  />
                  <div className="absolute bottom-2 inset-x-2.5 flex items-center justify-between gap-2 text-[9.5px] font-extrabold uppercase tracking-wider text-[#F3E6C5]">
                    <span>Practice Command Showcase</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#091A38]/85 border border-[#E6C265]/45 text-[#E6C265]">
                      {activeDesignMeta.code}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right 3 Columns: Live Digital Clock + Practice Counts + Design Gallery & Lock Shortcuts */}
            <div className="lg:col-span-3 flex flex-col justify-between gap-3">
              {dashboardConfig.summaryPreferences.showComplianceClock !== false ? (
                <DigitalClock
                  variant="blue"
                  timeZone={
                    (firm as { timezone?: string } | undefined)?.timezone ||
                    (scopedState as { timezone?: string } | undefined)?.timezone
                  }
                  className="!bg-[#08173A]/90 !border-[#E6C265]/40"
                />
              ) : (
                <div className="rounded-xl bg-[#08173A]/90 border border-[#E6C265]/40 p-3 flex flex-col justify-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#E6C265]">
                    Active Statutory Scope
                  </div>
                  <div className="text-sm font-black text-white mt-0.5">
                    AY {ayOf(ui.fy)} · {visibleAllocatedCards.length}/{SUITE_REGISTRY.length} Suites
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-blue-100/90 px-1">
                <span>
                  Suites:{' '}
                  <strong className="font-mono text-[#E6C265]">
                    {visibleAllocatedCards.length}/{SUITE_REGISTRY.length}
                  </strong>
                  {' · '}
                  Clients: <strong className="font-mono text-white">{clientsCount}</strong>
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!previewMode && (
                    <button
                      type="button"
                      onClick={() => setDesignGalleryOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#174EA6] hover:bg-[#1E5EC5] border border-[#E6C265]/55 text-[10px] font-bold text-white cursor-pointer transition"
                      title="Browse, Compare & Preview Dashboard Design Options (Options A–E)"
                    >
                      <Palette className="w-3 h-3 text-[#E6C265]" />
                      <span>Designs (A–E)</span>
                    </button>
                  )}
                  {!isClientPortal && onOpenShortcutsHelp && (
                    <button
                      type="button"
                      onClick={onOpenShortcutsHelp}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <Keyboard className="w-3 h-3 text-[#E6C265]" />
                      <span>?</span>
                    </button>
                  )}
                  {onLockWorkspace && (
                    <button
                      type="button"
                      onClick={onLockWorkspace}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#E6C265]/20 hover:bg-[#E6C265]/30 border border-[#E6C265]/50 text-[10px] font-bold text-[#F3E6C5] cursor-pointer"
                    >
                      <span>{isMacPlatform() ? '⌘⇧L' : 'Ctrl+Shift+L'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      );
    }

    if (secId === 'kpis') {
      const showCompliance = isWidgetShown('kpiOpenDeadlines');
      const showClients =
        dashboardConfig.summaryPreferences.showClientCounts !== false && isWidgetShown('kpiActiveEntities');
      const showUrgent =
        dashboardConfig.summaryPreferences.showAuditAlerts !== false && isWidgetShown('kpiPendingTasks');
      const showVault = utilitiesAuth.authorized || isWidgetShown('kpiTaxableTurnover');
      if (!showCompliance && !showClients && !showUrgent && !showVault) return null;

      const auditPapersOpen = (scopedState.auditWorkpapers || []).filter(
        (w) => w.fy === ui.fy && w.status !== 'Approved'
      ).length;
      const pendingRocs = (scopedState.rocFilings || []).filter(
        (r) => r.fy === ui.fy && r.status !== 'Filed' && r.status !== 'Approved'
      ).length;
      const draftVouchersCount = (scopedState.accountingVouchers || []).filter(
        (v) => v.fy === ui.fy && v.status === 'Draft'
      ).length;
      const openScrutinyCount = (scopedState.accountingWorkbench?.scrutinyFindings || []).filter(
        (f) => f.fy === ui.fy && f.reviewerStatus === 'Open'
      ).length;
      const canGenerateReports = hasSuiteFeaturePermission(effectiveUser, 'mis', 'generateReports');
      const canManageSettings = hasSuiteFeaturePermission(effectiveUser, 'utilities', 'manageSettings');

      const kpiCardClass = isDarkTelemetryTheme
        ? 'bg-gradient-to-br from-[#081534] to-[#040B1E] border-[#38BDF8]/30 text-white hover:border-[#38BDF8]/70'
        : isMinimalDaylightTheme
        ? 'bg-[#FAFCFF] border-[#E2E8F0] hover:border-[#174EA6]/45'
        : 'bg-white border-[#DCE3EC] hover:border-[#174EA6]/55';
      const kpiTitleClass = isDarkTelemetryTheme ? 'text-blue-200/80' : 'text-slate-500';
      const kpiSubClass = isDarkTelemetryTheme ? 'text-slate-300' : 'text-slate-500';
      const kpiValClass = isDarkTelemetryTheme ? 'text-white' : 'text-[#102B60]';

      return (
        <div key="kpis" className="space-y-4">
          {/* Option A / C / D / E Style Executive 4-Card KPI Strip */}
          <section aria-label="Practice compliance KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {showClients && (
              <button
                type="button"
                onClick={() => {
                  if (utilitiesAuth.authorized) onOpenSuite('utilities', 'clients');
                  else onLockedSuiteClick?.('Centralized Client Master', utilitiesAuth.reason);
                }}
                className={`text-left rounded-2xl border p-4 shadow-xs transition cursor-pointer flex items-center gap-3.5 ${kpiCardClass}`}
              >
                <div className="w-12 h-12 rounded-xl bg-[#EEF4FF] border border-[#C7D7F4] text-[#174EA6] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className={`text-[11px] font-bold truncate ${kpiTitleClass}`}>
                    {isClientPortal ? 'Linked Entity & Portals' : 'Total Clients'}
                  </div>
                  <div className={`text-2xl font-black font-mono tabular-nums leading-tight mt-0.5 ${kpiValClass}`}>
                    {clientsCount}
                  </div>
                  <div className={`text-[11px] truncate ${kpiSubClass}`}>
                    {visibleAllocatedCards.length} suites active
                  </div>
                </div>
              </button>
            )}

            {showCompliance && (
              <div className={`rounded-2xl border p-4 shadow-xs flex items-center gap-3.5 ${kpiCardClass}`}>
                <div className="w-12 h-12 rounded-xl bg-[#EEF9F4] border border-[#C5E8D7] text-[#16835B] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className={`text-[11px] font-bold truncate ${kpiTitleClass}`}>
                    {isClientPortal ? `My Compliance (FY ${ui.fy})` : `Compliance On Track`}
                  </div>
                  <div className={`text-2xl font-black font-mono tabular-nums leading-tight mt-0.5 ${isDarkTelemetryTheme ? 'text-[#6EE7B7]' : 'text-[#16835B]'}`}>
                    {practiceCompliancePct}%
                  </div>
                  <div className={`text-[11px] truncate ${kpiSubClass}`}>
                    {totalFiledReturns} of {totalScheduledReturns} returns filed
                  </div>
                </div>
              </div>
            )}

            {showUrgent && (
              <button
                type="button"
                onClick={() => {
                  const tdsAuth = isUserAuthorizedForSuite(effectiveUser, 'tds');
                  if (tdsAuth.authorized) onOpenSuite('tds', 'notifications');
                  else onLockedSuiteClick?.('TDS, TCS & Withholding Tax Management', tdsAuth.reason);
                }}
                className={`text-left rounded-2xl border p-4 shadow-xs transition cursor-pointer flex items-center gap-3.5 ${kpiCardClass}`}
              >
                <div
                  className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${
                    urgentActionsCount > 0
                      ? 'bg-[#FCF7EC] border-[#E5C88C] text-[#B17A27]'
                      : 'bg-[#EEF9F4] border-[#C5E8D7] text-[#16835B]'
                  }`}
                >
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className={`text-[11px] font-bold truncate ${kpiTitleClass}`}>
                    Overdue &amp; Open Notices
                  </div>
                  <div
                    className={`text-2xl font-black font-mono tabular-nums leading-tight mt-0.5 ${
                      urgentActionsCount > 0
                        ? isDarkTelemetryTheme ? 'text-[#FDA4AF]' : 'text-[#963D59]'
                        : isDarkTelemetryTheme ? 'text-[#6EE7B7]' : 'text-[#16835B]'
                    }`}
                  >
                    {urgentActionsCount}
                  </div>
                  <div className={`text-[11px] truncate ${kpiSubClass}`}>
                    {tdsOverdue} overdue · {openNoticesCount} notices
                  </div>
                </div>
              </button>
            )}

            {showVault && (
              <button
                type="button"
                onClick={() => {
                  if (utilitiesAuth.authorized) onOpenSuite('utilities', 'vault');
                  else onLockedSuiteClick?.('Master Data & Document Repository', utilitiesAuth.reason);
                }}
                className={`text-left rounded-2xl border p-4 shadow-xs transition cursor-pointer flex items-center gap-3.5 ${kpiCardClass}`}
              >
                <div className="w-12 h-12 rounded-xl bg-[#F3F1FC] border border-[#D8D1F5] text-[#5745A5] flex items-center justify-center shrink-0">
                  <FolderArchive className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className={`text-[11px] font-bold truncate ${kpiTitleClass}`}>
                    Client Vault &amp; Tasks
                  </div>
                  <div className={`text-2xl font-black font-mono tabular-nums leading-tight mt-0.5 ${kpiValClass}`}>
                    {centralDocsTotal} Docs
                  </div>
                  <div className={`text-[11px] truncate ${kpiSubClass}`}>
                    {openScopedTasks.length} open tasks · {dscTokens.length} DSC
                  </div>
                </div>
              </button>
            )}
          </section>

          {/* Designation-Adaptive Filing Pipeline + 3-Column Operational Status */}
          {isClientPortal ? (
            <section className="rounded-2xl bg-white border border-[#DCE3EC] border-t-4 border-t-[#102B60] p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#174EA6]">
                    CLIENT PORTAL · ZERO-LEAKAGE SELF-SERVICE OVERVIEW
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#102B60]">
                    My Statutory Filings, Pending Uploads &amp; Compliance Standing
                  </h2>
                </div>
                {utilitiesAuth.authorized && (
                  <button
                    type="button"
                    onClick={() => onOpenSuite('utilities', 'vault')}
                    className="px-3 py-1.5 rounded-lg bg-[#B17A27] hover:bg-[#8F611D] text-white text-xs font-bold cursor-pointer"
                  >
                    Open My Document Vault ({centralDocsTotal})
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-[#F4F7FC] border border-[#DCE3EC] p-3.5 space-y-1">
                  <div className="font-bold text-[#102B60]">Filing Status Summary (FY {ui.fy})</div>
                  <div className="text-slate-600">Income Tax ITRs: <strong className="font-mono text-[#5745A5]">{itrVerified}/{fyItr.length}</strong></div>
                  <div className="text-slate-600">GST Returns: <strong className="font-mono text-[#087F8C]">{gstFiled}/{fyGst.length}</strong></div>
                  <div className="text-slate-600">TDS Statements: <strong className="font-mono text-[#963D59]">{tdsFiled}/{fyTds.length}</strong></div>
                </div>
                <div className="rounded-xl bg-[#FCF7EC] border border-[#E5C88C] p-3.5 space-y-1">
                  <div className="font-bold text-[#754F14]">Pending Document Requests</div>
                  <div className="text-2xl font-black font-mono text-[#B17A27]">{missingDocsCount}</div>
                  <div className="text-[11px] text-[#8F611D]">Mandatory files awaited for FY {ui.fy}</div>
                </div>
                <div className="rounded-xl bg-[#FBF2F5] border border-[#EED0D9] p-3.5 space-y-1">
                  <div className="font-bold text-[#722B42]">Open Tax Notices &amp; Deadlines</div>
                  <div className="text-2xl font-black font-mono text-[#963D59]">{openNoticesCount}</div>
                  <div className="text-[11px] text-[#722B42]">Active statutory notices on your entity</div>
                </div>
              </div>
            </section>
          ) : (
            <section
              className={`rounded-2xl border p-4 sm:p-5 shadow-xs space-y-4 ${
                isDarkTelemetryTheme
                  ? 'bg-gradient-to-br from-[#071330] to-[#040B1C] border-[#38BDF8]/30 text-white'
                  : 'bg-white border-[#DCE3EC]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div
                    className={`text-[10.5px] font-extrabold uppercase tracking-wider ${
                      isDarkTelemetryTheme ? 'text-[#38BDF8]' : 'text-[#174EA6]'
                    }`}
                  >
                    {isDarkTelemetryTheme ? 'NEURAL PRACTICE TELEMETRY' : 'EXECUTIVE COMMAND INTELLIGENCE'} · {designationSpec.label.toUpperCase()}
                  </div>
                  <h2
                    className={`text-sm sm:text-base font-extrabold ${
                      isDarkTelemetryTheme ? 'text-white' : 'text-[#102B60]'
                    }`}
                  >
                    Filing Pipeline &amp; 3-Column Operational Status
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {utilitiesAuth.authorized && visibleSuiteIdSet.has('incometax') && (
                    <button
                      type="button"
                      onClick={() => onOpenSuite('incometax', 'imports')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white text-[11px] font-bold cursor-pointer transition"
                    >
                      <FolderArchive className="w-3.5 h-3.5 text-[#d4af37]" /> Upload &amp; Scan Docs
                    </button>
                  )}
                  {canGenerateReports && visibleSuiteIdSet.has('mis') && (
                    <button
                      type="button"
                      onClick={() => onOpenSuite('mis', 'dashboard')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF4FF] border border-[#C7D7F4] text-[#174EA6] hover:bg-[#174EA6] hover:text-white text-[11px] font-bold cursor-pointer transition"
                    >
                      <BarChart3 className="w-3.5 h-3.5" /> Executive MIS Reports
                    </button>
                  )}
                  {canManageSettings && utilitiesAuth.authorized && (
                    <button
                      type="button"
                      onClick={() => onOpenSuite('utilities', 'firm')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F4F7FC] border border-[#DCE3EC] text-[#102B60] hover:bg-[#102B60] hover:text-white text-[11px] font-bold cursor-pointer transition"
                    >
                      <Settings className="w-3.5 h-3.5" /> Practice Settings
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                {visibleSuiteIdSet.has('incometax') && (
                  <button
                    type="button"
                    onClick={() => onOpenSuite('incometax', 'dashboard')}
                    className="text-left rounded-xl p-3 border transition hover:shadow-xs cursor-pointer"
                    style={{ backgroundColor: '#F3F1FC', borderColor: '#D8D1F5' }}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5745A5]">Income Tax ITR</div>
                    <div className="text-base font-black font-mono text-[#3F307E] mt-0.5">{itrVerified} / {fyItr.length}</div>
                    <div className="text-[10px] text-slate-600">e-Verified / Total ITRs</div>
                  </button>
                )}
                {visibleSuiteIdSet.has('gst') && (
                  <button
                    type="button"
                    onClick={() => onOpenSuite('gst', 'dashboard')}
                    className="text-left rounded-xl p-3 border transition hover:shadow-xs cursor-pointer"
                    style={{ backgroundColor: '#EDF8F9', borderColor: '#BCE5E8' }}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#087F8C]">GST Pipeline</div>
                    <div className="text-base font-black font-mono text-[#065A63] mt-0.5">{gstFiled} / {fyGst.length}</div>
                    <div className="text-[10px] text-slate-600">Filed / Scheduled GSTR</div>
                  </button>
                )}
                {visibleSuiteIdSet.has('tds') && (
                  <button
                    type="button"
                    onClick={() => onOpenSuite('tds', 'welcome')}
                    className="text-left rounded-xl p-3 border transition hover:shadow-xs cursor-pointer"
                    style={{ backgroundColor: '#FBF2F5', borderColor: '#EED0D9' }}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#963D59]">TDS 138/140/144/143</div>
                    <div className="text-base font-black font-mono text-[#722B42] mt-0.5">{tdsFiled} / {fyTds.length}</div>
                    <div className="text-[10px] text-slate-600">{tdsOverdue} overdue · {tdsOpen} open</div>
                  </button>
                )}
                {visibleSuiteIdSet.has('audit') && (
                  <button
                    type="button"
                    onClick={() => onOpenSuite('audit', 'dashboard')}
                    className="text-left rounded-xl p-3 border transition hover:shadow-xs cursor-pointer"
                    style={{ backgroundColor: '#F1F5FA', borderColor: '#CEDCEB' }}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#426A91]">Audit &amp; 3CD</div>
                    <div className="text-base font-black font-mono text-[#2A4865] mt-0.5">{auditPapersOpen}</div>
                    <div className="text-[10px] text-slate-600">Open Working Papers</div>
                  </button>
                )}
                {visibleSuiteIdSet.has('company_tax') && (
                  <button
                    type="button"
                    onClick={() => onOpenSuite('company_tax', 'dashboard')}
                    className="text-left rounded-xl p-3 border transition hover:shadow-xs cursor-pointer"
                    style={{ backgroundColor: '#F5F2FB', borderColor: '#DDD5F2' }}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#6950A2]">Company &amp; ROC</div>
                    <div className="text-base font-black font-mono text-[#493576] mt-0.5">{pendingRocs}</div>
                    <div className="text-[10px] text-slate-600">Pending AOC-4 / MGT-7</div>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-[#F4F7FC] border border-[#DCE3EC] p-3.5 space-y-1.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#B17A27]">
                    1. Pending Client Actions
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Missing Mandatory Docs</span>
                    <strong className="font-mono text-[#102B60]">{missingDocsCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Client KYC Incomplete</span>
                    <strong className="font-mono text-[#102B60]">{clientKpis.pendingKycCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Maker-Checker Approvals</span>
                    <strong className="font-mono text-[#102B60]">{pendingApprovalsCount}</strong>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F4F7FC] border border-[#DCE3EC] p-3.5 space-y-1.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#174EA6]">
                    2. Internal Review Queue
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Draft Accounting Vouchers</span>
                    <strong className="font-mono text-[#102B60]">{draftVouchersCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Open Scrutiny Findings</span>
                    <strong className="font-mono text-[#102B60]">{openScrutinyCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Open Workpapers (FY)</span>
                    <strong className="font-mono text-[#102B60]">{auditPapersOpen}</strong>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F4F7FC] border border-[#DCE3EC] p-3.5 space-y-1.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#963D59]">
                    3. Critical Compliance Alerts
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Overdue TDS Statements</span>
                    <strong className="font-mono text-[#963D59]">{tdsOverdue}</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Open TDS &amp; GST Notices</span>
                    <strong className="font-mono text-[#963D59]">{openNoticesCount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Active Practice DSCs</span>
                    <strong className="font-mono text-[#102B60]">{dscTokens.length}</strong>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      );
    }

    if (secId === 'suitesGrid') {
      const is3dGallery = galleryStyle === '3d';
      const slideWindowSize = 5;
      const maxCarouselStart = Math.max(0, filteredSuites.length - slideWindowSize);
      const safeCarouselStart = Math.min(carouselStart, maxCarouselStart);
      const visible3dSuites =
        showAllGalleryGrid || filteredSuites.length <= slideWindowSize
          ? filteredSuites
          : filteredSuites.slice(safeCarouselStart, safeCarouselStart + slideWindowSize);

      const totalPages = Math.max(1, Math.ceil(filteredSuites.length / slideWindowSize));
      const activeSlideDot = Math.min(
        totalPages - 1,
        Math.floor((safeCarouselStart + (safeCarouselStart === maxCarouselStart && filteredSuites.length > slideWindowSize ? slideWindowSize - 1 : 0)) / slideWindowSize)
      );

      const handleSlidePrev = () => {
        setCarouselStart((prev) =>
          prev <= 0 ? maxCarouselStart : Math.max(0, prev - 1)
        );
      };
      const handleSlideNext = () => {
        setCarouselStart((prev) =>
          prev >= maxCarouselStart ? 0 : Math.min(maxCarouselStart, prev + 1)
        );
      };

      return (
        <section
          key="suitesGrid"
          className={`rounded-3xl p-4 sm:p-6 space-y-5 transition-colors ${
            is3dGallery
              ? 'bg-[#050C1F] border border-[#1E3A7A]/70 shadow-[0_24px_64px_rgba(4,12,34,0.34)] text-white'
              : 'bg-white border border-[#DCE3EC] shadow-xs text-[#18243A]'
          }`}
        >
          {/* Gallery Header + Domain Group Tabs + 3D Sliding / Executive Switch */}
          <div className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b ${is3dGallery ? 'border-white/10' : 'border-[#DCE3EC]'}`}>
            <div>
              <div className="flex items-center gap-2">
                <CaMonogramBadge size="xs" />
                <span
                  className={`text-[10.5px] font-extrabold uppercase tracking-widest ${
                    is3dGallery ? 'text-[#E6C265]' : 'text-[#174EA6]'
                  }`}
                >
                  {is3dGallery ? '3D Sliding Suite Gallery · 5-Panel Luminous Stage' : 'Suite Launcher · Executive View'}
                </span>
              </div>
              <h2
                className={`text-base sm:text-lg font-black mt-0.5 ${
                  is3dGallery ? 'text-white' : 'text-[#102B60]'
                }`}
              >
                Your Authorized Practice Suites ({filteredSuites.length} Allocated)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {visibleGroupTabs.length > 1 && (
                <div role="tablist" aria-label="Filter allocated suites by practice domain" className="flex flex-wrap items-center gap-1.5">
                  {visibleGroupTabs.map((grp) => {
                    const isSelected = activeGroupSafe === grp.id;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => {
                          setActiveGroup(grp.id);
                          setCarouselStart(0);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition whitespace-nowrap ${
                          isSelected
                            ? is3dGallery
                              ? 'bg-[#E6C265] text-[#091A38] border-[#E6C265] shadow-xs'
                              : 'bg-[#102B60] text-white border-[#102B60] shadow-xs'
                            : is3dGallery
                            ? 'bg-white/8 text-blue-100 border-white/15 hover:bg-white/15'
                            : 'bg-[#F4F7FC] text-[#102B60] border-[#DCE3EC] hover:bg-slate-100'
                        }`}
                      >
                        {grp.label} ({grp.visibleCount})
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 3D Yottaverse vs Light Command Switch */}
              <div
                className={`inline-flex rounded-lg border p-0.5 ${
                  is3dGallery ? 'bg-[#091738] border-white/15' : 'bg-[#F4F7FC] border-[#DCE3EC]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setGalleryStyle('3d')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-bold cursor-pointer transition ${
                    is3dGallery
                      ? 'bg-[#174EA6] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#102B60]'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>3D Sliding</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGalleryStyle('light')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-bold cursor-pointer transition ${
                    !is3dGallery
                      ? 'bg-[#102B60] text-white shadow-xs'
                      : 'text-blue-200 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>Executive</span>
                </button>
              </div>
            </div>
          </div>

          {filteredSuites.length === 0 ? (
            <div className="rounded-2xl bg-[#091738] border border-white/15 p-8 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-[#E6C265] mx-auto" />
              <h3 className="text-sm font-extrabold text-white">No Suites Currently Allocated</h3>
              <p className="text-xs text-blue-100/80 max-w-md mx-auto">
                Under Zero-Trust Default-Deny governance, unallocated suites remain hidden until an Administrator assigns suites and configures your dashboard in Users &amp; Security.
              </p>
            </div>
          ) : is3dGallery ? (
            /* YOTTAVERSE + CONCEPT B 5-PANEL HORIZONTAL 3D SLIDING SUITE GALLERY */
            <div
              tabIndex={0}
              aria-label="3D Sliding Suite Gallery. Use Left and Right arrow keys or Previous and Next buttons to slide through suites."
              onKeyDown={(e) => {
                if (showAllGalleryGrid || filteredSuites.length <= slideWindowSize) return;
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  handleSlidePrev();
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  handleSlideNext();
                }
              }}
              onWheel={(e) => {
                if (showAllGalleryGrid || filteredSuites.length <= slideWindowSize) return;
                if (Math.abs(e.deltaX) > 25) {
                  if (e.deltaX > 0) handleSlideNext();
                  else handleSlidePrev();
                }
              }}
              onPointerDown={(e) => {
                carouselDragStartX.current = e.clientX;
              }}
              onPointerUp={(e) => {
                if (carouselDragStartX.current === null || showAllGalleryGrid || filteredSuites.length <= slideWindowSize) {
                  carouselDragStartX.current = null;
                  return;
                }
                const delta = e.clientX - carouselDragStartX.current;
                carouselDragStartX.current = null;
                if (Math.abs(delta) > 55) {
                  if (delta < 0) handleSlideNext();
                  else handleSlidePrev();
                }
              }}
              className="space-y-4 focus:outline-none"
            >
              {/* Slider Controls Strip */}
              {filteredSuites.length > slideWindowSize && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2 text-[11px] text-blue-100/85">
                    <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15 font-mono text-[#E6C265] font-bold">
                      {showAllGalleryGrid
                        ? `All ${filteredSuites.length} Suites`
                        : `Showing ${safeCarouselStart + 1}–${Math.min(filteredSuites.length, safeCarouselStart + slideWindowSize)} of ${filteredSuites.length}`}
                    </span>
                    <span className="hidden sm:inline text-slate-300">
                      Drag, scroll horizontally, or use ← / → arrows to explore suites
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!showAllGalleryGrid && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleSlidePrev}
                          aria-label="Previous Suite Slide"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#091738] hover:bg-[#174EA6] border border-[#E6C265]/40 text-xs font-bold text-white cursor-pointer transition"
                        >
                          <ChevronLeft className="w-3.5 h-3.5 text-[#E6C265]" />
                          <span className="hidden sm:inline">Prev</span>
                        </button>
                        <div className="hidden md:flex items-center gap-1 px-1">
                          {Array.from({ length: totalPages }).map((_, dotIdx) => (
                            <button
                              key={dotIdx}
                              type="button"
                              aria-label={`Slide group ${dotIdx + 1}`}
                              onClick={() => setCarouselStart(Math.min(maxCarouselStart, dotIdx * slideWindowSize))}
                              className={`h-2 rounded-full transition-all cursor-pointer ${
                                dotIdx === activeSlideDot
                                  ? 'w-5 bg-[#E6C265]'
                                  : 'w-2 bg-white/25 hover:bg-white/45'
                              }`}
                            />
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={handleSlideNext}
                          aria-label="Next Suite Slide"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#091738] hover:bg-[#174EA6] border border-[#E6C265]/40 text-xs font-bold text-white cursor-pointer transition"
                        >
                          <span className="hidden sm:inline">Next</span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#E6C265]" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowAllGalleryGrid((v) => !v)}
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-bold text-[#F3E6C5] cursor-pointer transition"
                    >
                      {showAllGalleryGrid ? '5-Panel Carousel' : `Show All (${filteredSuites.length})`}
                    </button>
                  </div>
                </div>
              )}

              <div
                className={`aura-stage grid gap-3.5 items-stretch ${
                  showAllGalleryGrid
                    ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
                }`}
              >
                {visible3dSuites.map(({ suite, cardConfig }, idx) => {
                  const globalIdx = showAllGalleryGrid ? idx : safeCarouselStart + idx;
                  const isCenterStage = !showAllGalleryGrid && visible3dSuites.length >= 3 && idx === Math.floor(visible3dSuites.length / 2);
                  const isOpening = openingSuiteId === suite.id;
                  const isBusyOther = Boolean(openingSuiteId) && !isOpening;
                  const suiteMetrics = metricsBySuite[suite.id] || [];
                  const quickLinks = getSuiteQuickLinks(suite.id, 2);
                  const workload = workloadBySuite[suite.id];
                  const glowSpec = getSuiteGlowSpec(suite.id, suite.defaultSubTab);
                  const isReadOnlyCard =
                    cardConfig.permissionState === 'Read-Only' ||
                    (!hasSuiteFeaturePermission(effectiveUser, suite.id, 'edit') &&
                      !hasSuiteFeaturePermission(effectiveUser, suite.id, 'create'));
                  const isViewOnlyTile = cardConfig.permissionState === 'Visible';

                  return (
                    <article
                      key={`3d-${activeGroupSafe}-${suite.id}`}
                      style={{
                        animationDelay: `${Math.min(idx, 12) * 40}ms`,
                        borderColor: isCenterStage ? '#E6C265' : glowSpec.borderGlow,
                      }}
                      onMouseMove={(e) => handleAuraMove(e, 4.5, -4, 1.015)}
                      onMouseLeave={handleAuraLeave}
                      className={`group aura-suite-card animate-suite-enter relative rounded-2xl border bg-gradient-to-b from-[#0A1736] via-[#071026] to-[#050B19] flex flex-col justify-between overflow-hidden transition-shadow ${
                        isCenterStage
                          ? 'shadow-[0_18px_44px_rgba(230,194,101,0.22)] ring-1 ring-[#E6C265]/40'
                          : 'shadow-[0_14px_34px_rgba(0,0,0,0.45)]'
                      }`}
                    >
                      {/* Top Luminous 3D Pedestal Showcase Stage */}
                      <div
                        className="relative px-3.5 pt-4 pb-3 flex flex-col items-center justify-center border-b border-white/10"
                        style={{ backgroundImage: glowSpec.radialBg }}
                      >
                        <div className="w-full flex items-center justify-between gap-2 mb-1">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9.5px] font-bold uppercase tracking-wider border border-white/10 bg-black/30"
                            style={{ color: glowSpec.badgeTextHex }}
                          >
                            {isReadOnlyCard ? (
                              <>
                                <Eye className="w-3 h-3" /> Read-Only
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" /> Active
                              </>
                            )}
                          </span>
                          <kbd className="px-1.5 py-0.5 rounded bg-black/35 border border-white/15 font-mono text-[9.5px] text-blue-100/80">
                            {globalIdx < 9
                              ? isMacPlatform()
                                ? `⌥${globalIdx + 1}`
                                : `Ctrl+${globalIdx + 1}`
                              : 'SUITE'}
                          </kbd>
                        </div>

                        <SuitePedestalEmblem
                          suiteId={suite.id}
                          subTab={suite.defaultSubTab}
                          size="lg"
                          showPedestal
                          showMonogramTag
                          className="transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>

                      {/* Middle Body: Command Centre Tag + Title + Hover Description Reveal + Metrics */}
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-1.5">
                          <div
                            className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-widest"
                            style={{ color: glowSpec.badgeTextHex }}
                          >
                            {renderSuiteIcon(suite.iconKey, 'w-3.5 h-3.5 shrink-0')}
                            <span className="truncate">{glowSpec.domainTag}</span>
                          </div>

                          <h3 className="text-[14.5px] font-extrabold text-white leading-snug tracking-tight">
                            {cardConfig.customLabel || suite.shortName}
                          </h3>

                          <p className="text-[11px] text-slate-300/85 leading-relaxed line-clamp-2 group-hover:line-clamp-none transition-all">
                            {suite.description}
                          </p>
                        </div>

                        <div className="space-y-2">
                          {dashboardConfig.summaryPreferences.showFinancialFigures !== false && (
                            <div className="rounded-xl bg-[#040A18]/85 border border-white/12 grid grid-cols-3 divide-x divide-white/10 py-1.5 text-center">
                              {suiteMetrics.map((m) => (
                                <div key={m.label} className="px-1">
                                  <div className="text-[9px] font-medium text-slate-400 truncate">
                                    {m.label}
                                  </div>
                                  <div className="text-[11px] font-extrabold font-mono tabular-nums text-white mt-0.5">
                                    {m.value}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {quickLinks.length > 0 && !isViewOnlyTile && (
                            <div className="flex flex-wrap gap-1">
                              {quickLinks.map((ql) => (
                                <button
                                  key={ql.id}
                                  type="button"
                                  disabled={Boolean(openingSuiteId)}
                                  onClick={() => onOpenSuite(suite.id, ql.id)}
                                  className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/16 border border-white/12 text-[10px] font-semibold text-blue-100 hover:text-white cursor-pointer transition truncate max-w-full"
                                >
                                  {ql.label}
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-1.5 text-[10px] text-slate-300 bg-white/5 border border-white/10 rounded-lg px-2 py-1">
                            <span className="truncate">
                              <strong className="font-mono text-white">{workload.pendingTasks}</strong>{' '}
                              {workload.pendingLabel}
                            </span>
                            <span
                              className="font-mono font-bold shrink-0"
                              style={{
                                color:
                                  workload.dueTone === 'urgent'
                                    ? '#FDA4AF'
                                    : workload.dueTone === 'soon'
                                    ? '#FDE68A'
                                    : '#6EE7B7',
                              }}
                            >
                              {workload.dueCountdown}
                            </span>
                          </div>
                        </div>
                      </div>

                      {!isViewOnlyTile && (
                        <button
                          type="button"
                          disabled={Boolean(openingSuiteId)}
                          aria-busy={isOpening}
                          onClick={() => {
                            if (!openingSuiteId) {
                              onOpenSuite(suite.id, suite.defaultSubTab);
                            }
                          }}
                          className={`w-full px-3.5 py-2.5 border-t border-white/12 bg-black/30 hover:bg-white/10 flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-widest cursor-pointer transition ${
                            isBusyOther ? 'opacity-55' : ''
                          }`}
                          style={{ color: isCenterStage ? '#E6C265' : glowSpec.badgeTextHex }}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {isOpening && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                            <span>
                              {isOpening
                                ? 'OPENING...'
                                : isReadOnlyCard
                                ? 'VIEW SUITE'
                                : 'LAUNCH SUITE'}
                            </span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          ) : (
            /* EXECUTIVE LIGHT GRID MODE (Concept Option A Suite Launcher) */
            <div className="aura-stage grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-stretch">
              {filteredSuites.map(({ suite, cardConfig }, idx) => {
                const isOpening = openingSuiteId === suite.id;
                const isBusyOther = Boolean(openingSuiteId) && !isOpening;
                const suiteMetrics = metricsBySuite[suite.id] || [];
                const domainLabel = getWelcomeSuiteCategoryLabel(suite.id);
                const quickLinks = getSuiteQuickLinks(suite.id, 3);
                const workload = workloadBySuite[suite.id];
                const suiteTheme = getSuiteTheme(suite.id, suite.defaultSubTab);
                const isReadOnlyCard =
                  cardConfig.permissionState === 'Read-Only' ||
                  (!hasSuiteFeaturePermission(effectiveUser, suite.id, 'edit') &&
                    !hasSuiteFeaturePermission(effectiveUser, suite.id, 'create'));
                const isViewOnlyTile = cardConfig.permissionState === 'Visible';
                const countdownToneClass =
                  workload.dueTone === 'urgent'
                    ? 'text-[#963D59] bg-[#FBF2F5] border-[#EED0D9]'
                    : workload.dueTone === 'soon'
                    ? 'text-[#754F14] bg-[#FCF7EC] border-[#E5C88C]'
                    : workload.dueTone === 'clear'
                    ? 'text-[#0E5B3E] bg-[#EEF9F4] border-[#C5E8D7]'
                    : 'text-[#102B60] bg-[#F4F7FC] border-[#DCE3EC]';

                return (
                  <article
                    key={`light-${activeGroupSafe}-${suite.id}`}
                    style={{
                      animationDelay: `${Math.min(idx, 12) * 40}ms`,
                      borderTopWidth: '3px',
                      borderTopColor: suiteTheme.primary,
                    }}
                    onMouseMove={(e) => handleAuraMove(e, 4, -4, 1.01)}
                    onMouseLeave={handleAuraLeave}
                    className={`group suite-card aura-suite-card animate-suite-enter w-full rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-3.5 shadow-xs bg-white border-[#DCE3EC] ${
                      cardConfig.size === 'lg' ? 'md:col-span-2' : ''
                    }`}
                  >
                    <div className="aura-card-content space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="rounded-xl bg-[#071434] p-1 border border-[#D6B56D]/50 shrink-0">
                            <SuitePedestalEmblem suiteId={suite.id} size="xs" showPedestal={false} />
                          </div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 truncate">
                            {domainLabel}
                          </div>
                        </div>

                        <div
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                            isReadOnlyCard
                              ? 'bg-[#FCF7EC] border-[#E5C88C] text-[#B17A27]'
                              : 'bg-[#EEF9F4] border-[#C5E8D7] text-[#16835B]'
                          }`}
                        >
                          {isReadOnlyCard ? <Eye className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-sm font-extrabold leading-snug text-[#102B60]">
                          {cardConfig.customLabel || suite.name}
                        </h3>
                        <p className="text-[11px] font-bold leading-snug" style={{ color: suiteTheme.primary }}>
                          {suite.subtitle}
                        </p>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {suite.description}
                      </p>

                      {dashboardConfig.summaryPreferences.showFinancialFigures !== false && (
                        <div
                          className="rounded-xl border grid grid-cols-3 divide-x py-2 text-center"
                          style={{
                            backgroundColor: suiteTheme.tintBg,
                            borderColor: suiteTheme.tintBorder,
                          }}
                        >
                          {suiteMetrics.map((m) => (
                            <div key={m.label} className="px-1.5" style={{ borderColor: suiteTheme.tintBorder }}>
                              <div className="text-[10px] font-medium text-slate-500 truncate">{m.label}</div>
                              <div className="text-xs font-extrabold font-mono tabular-nums text-[#102B60] mt-0.5">
                                {m.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {quickLinks.length > 0 && !isViewOnlyTile && (
                        <div className="divide-y divide-slate-100">
                          {quickLinks.map((ql) => (
                            <button
                              key={ql.id}
                              type="button"
                              disabled={Boolean(openingSuiteId)}
                              onClick={() => onOpenSuite(suite.id, ql.id)}
                              className="w-full flex items-center justify-between gap-2 py-1.5 text-[11px] font-semibold text-[#18243A] hover:text-[#174EA6] text-left cursor-pointer transition"
                            >
                              <span className="truncate">{ql.label}</span>
                              <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="rounded-lg border border-[#DCE3EC] bg-[#F4F7FC] px-2.5 py-2 flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="truncate font-semibold text-slate-700">
                          <strong className="font-mono text-[#102B60]">{workload.pendingTasks}</strong> {workload.pendingLabel}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold shrink-0 ${countdownToneClass}`}>
                          {workload.dueCountdown}
                        </span>
                      </div>
                    </div>

                    {!isViewOnlyTile && (
                      <button
                        type="button"
                        disabled={Boolean(openingSuiteId)}
                        aria-busy={isOpening}
                        onClick={() => {
                          if (!openingSuiteId) onOpenSuite(suite.id, suite.defaultSubTab);
                        }}
                        style={{
                          backgroundColor: isReadOnlyCard ? BRAND_PALETTE.deepRoyalBlue : suiteTheme.primary,
                        }}
                        className={`w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-white font-bold text-xs uppercase tracking-wider cursor-pointer shadow-xs hover:opacity-95 ${
                          isBusyOther ? 'opacity-55' : ''
                        }`}
                      >
                        {isOpening && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                        <span>{isOpening ? 'Opening Suite...' : isReadOnlyCard ? 'Open Suite (Read-Only)' : 'Open Suite'}</span>
                        {!isOpening && <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      );
    }

    if (secId === 'widgets') {
      const showDeadlines = isWidgetShown('calendarDeadlines');
      const showWorkload = isWidgetShown('taskWorkload');
      if (!showDeadlines && !showWorkload) return null;

      const wCardClass = isDarkTelemetryTheme
        ? 'bg-gradient-to-br from-[#071330] to-[#040B1C] border-[#38BDF8]/30 text-white'
        : isMinimalDaylightTheme
        ? 'bg-[#FAFCFF] border-[#E2E8F0]'
        : 'bg-white border-[#DCE3EC]';
      const wHeadClass = isDarkTelemetryTheme ? 'text-[#E6C265]' : 'text-[#102B60]';

      return (
        <section key="widgets" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Option A Style Compliance Deadlines with Date Tiles */}
          {showDeadlines && (
            <div className={`lg:col-span-4 rounded-2xl border p-4 shadow-xs space-y-3 ${wCardClass}`}>
              <div className="flex items-center justify-between gap-2">
                <div className={`flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider ${wHeadClass}`}>
                  <CalendarClock className="w-4 h-4 text-[#963D59]" />
                  <span>Compliance Deadlines</span>
                </div>
                <span className={`text-[10.5px] font-mono ${isDarkTelemetryTheme ? 'text-blue-200/80' : 'text-slate-500'}`}>FY {ui.fy}</span>
              </div>
              {upcomingDeadlinesForWidgets.length === 0 ? (
                <div className={`text-xs py-2 ${isDarkTelemetryTheme ? 'text-slate-300' : 'text-slate-500'}`}>No active deadlines in your allocated suites.</div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {upcomingDeadlinesForWidgets.map(({ item, eff, daysLeft }) => {
                    const dObj = eff ? new Date(eff) : null;
                    const dayNum = dObj && !Number.isNaN(dObj.getTime()) ? String(dObj.getDate()).padStart(2, '0') : '—';
                    const monTxt =
                      dObj && !Number.isNaN(dObj.getTime())
                        ? new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(dObj).toUpperCase()
                        : 'DUE';
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2.5 p-2 rounded-xl border ${
                          isDarkTelemetryTheme
                            ? 'bg-white/6 border-white/12'
                            : 'bg-[#F4F7FC] border-[#DCE3EC]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-10 h-10 rounded-lg border flex flex-col items-center justify-center shrink-0 ${
                            isDarkTelemetryTheme ? 'bg-[#091A38] border-white/15' : 'bg-white border-[#DCE3EC]'
                          }`}>
                            <span className={`text-xs font-black font-mono leading-none ${isDarkTelemetryTheme ? 'text-[#FDA4AF]' : 'text-[#963D59]'}`}>{dayNum}</span>
                            <span className={`text-[9px] font-bold uppercase leading-none mt-0.5 ${isDarkTelemetryTheme ? 'text-blue-200' : 'text-slate-500'}`}>{monTxt}</span>
                          </div>
                          <div className="min-w-0">
                            <div className={`font-bold truncate ${isDarkTelemetryTheme ? 'text-white' : 'text-[#102B60]'}`}>
                              {item.returnType} · {item.quarterOrPeriod}
                            </div>
                            <div className={`text-[10.5px] truncate ${isDarkTelemetryTheme ? 'text-blue-200/75' : 'text-slate-500'}`}>{item.suite}</div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold shrink-0 ${
                            daysLeft <= 0
                              ? 'bg-[#FBF2F5] text-[#963D59] border-[#EED0D9]'
                              : daysLeft <= 15
                              ? 'bg-[#FCF7EC] text-[#754F14] border-[#E5C88C]'
                              : 'bg-white text-[#102B60] border-[#DCE3EC]'
                          }`}
                        >
                          {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Option C Style Live Monthly Compliance Calendar */}
          <div className={`lg:col-span-4 rounded-2xl border p-4 shadow-xs space-y-3 ${wCardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className={`flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider ${wHeadClass}`}>
                <Calendar className={`w-4 h-4 ${isDarkTelemetryTheme ? 'text-[#38BDF8]' : 'text-[#174EA6]'}`} />
                <span>Compliance Calendar</span>
              </div>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                isDarkTelemetryTheme ? 'text-[#38BDF8] bg-[#38BDF8]/15 border border-[#38BDF8]/30' : 'text-[#174EA6] bg-[#EEF4FF]'
              }`}>
                {calendarMonthCells.label}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
              {Array.from({ length: calendarMonthCells.leadingEmpty }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}
              {Array.from({ length: calendarMonthCells.daysInMonth }).map((_, i) => {
                const day = i + 1;
                const isToday = day === calendarMonthCells.todayDate;
                const isDue = calendarMonthCells.dueDays.has(day);
                return (
                  <div
                    key={day}
                    className={`py-1 rounded-md font-mono text-[10.5px] ${
                      isToday
                        ? 'bg-[#174EA6] text-white font-black shadow-xs ring-1 ring-[#E6C265]'
                        : isDue
                        ? 'bg-[#FCF7EC] text-[#B17A27] border border-[#E5C88C] font-bold'
                        : isDarkTelemetryTheme
                        ? 'text-blue-100/85'
                        : 'text-[#18243A]'
                    }`}
                  >
                    {day}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Option D Style Work Queue & Statutory Quick Portal Links */}
          {showWorkload && (
            <div className={`lg:col-span-4 rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 ${wCardClass}`}>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className={`flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider ${wHeadClass}`}>
                    <ListChecks className="w-4 h-4 text-[#16835B]" />
                    <span>My Tasks &amp; Queue ({openScopedTasks.length})</span>
                  </div>
                  <span className={`text-[10.5px] font-mono ${isDarkTelemetryTheme ? 'text-blue-200/80' : 'text-slate-500'}`}>Scoped Clients</span>
                </div>
                {openScopedTasks.length === 0 ? (
                  <div className={`text-xs py-2 ${isDarkTelemetryTheme ? 'text-slate-300' : 'text-slate-500'}`}>All assigned tasks are cleared.</div>
                ) : (
                  <div className={`divide-y text-xs ${isDarkTelemetryTheme ? 'divide-white/10' : 'divide-slate-100'}`}>
                    {openScopedTasks.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`font-bold truncate ${isDarkTelemetryTheme ? 'text-white' : 'text-[#102B60]'}`}>{t.title}</div>
                          <div className={`text-[10.5px] truncate ${isDarkTelemetryTheme ? 'text-blue-200/75' : 'text-slate-500'}`}>
                            {t.suite} {t.code ? `· ${t.code}` : ''} · {t.priority}
                          </div>
                        </div>
                        <span className={`font-mono text-[10.5px] font-bold shrink-0 ${isDarkTelemetryTheme ? 'text-[#FDA4AF]' : 'text-[#963D59]'}`}>
                          {fmtD(t.dueDate)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Option D Quick Statutory Portal Links */}
              <div className={`pt-2.5 border-t space-y-1.5 ${isDarkTelemetryTheme ? 'border-white/12' : 'border-[#DCE3EC]'}`}>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Quick Statutory Portals
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                  <a
                    href={PORTAL_URLS.INCOME_TAX}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#F3F1FC] hover:bg-[#5745A5] text-[#5745A5] hover:text-white font-bold transition truncate"
                  >
                    <span>IT Portal</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <a
                    href={PORTAL_URLS.GST}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#EDF8F9] hover:bg-[#087F8C] text-[#087F8C] hover:text-white font-bold transition truncate"
                  >
                    <span>GST Portal</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <a
                    href="https://www.mca.gov.in/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#F5F2FB] hover:bg-[#6950A2] text-[#6950A2] hover:text-white font-bold transition truncate"
                  >
                    <span>MCA Portal</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </section>
      );
    }

    if (secId === 'spotlights') {
      if (!utilitiesAuth.authorized) return null;
      const showCm = isWidgetShown('spotlightClientMaster');
      const showRepo = isWidgetShown('spotlightDocumentRepo');
      if (!showCm && !showRepo) return null;
      const canCreateClient = hasSuiteFeaturePermission(effectiveUser, 'utilities', 'create');

      return (
        <section key="spotlights" className="aura-stage grid grid-cols-1 lg:grid-cols-2 gap-4">
          {showCm && (
            <article
              onMouseMove={(e) => handleAuraMove(e, 2.5, -3, 1.005)}
              onMouseLeave={handleAuraLeave}
              className="aura-suite-card rounded-2xl bg-gradient-to-br from-[#091534] via-[#071028] to-[#050A19] border border-[#A78BFA]/35 p-5 shadow-md text-white flex flex-col justify-between gap-4"
            >
              <div className="aura-card-content flex items-start gap-4">
                <SuitePedestalEmblem suiteId="incometax" size="md" showPedestal showMonogramTag />
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#C4B5FD]">
                      SINGLE SOURCE OF TRUTH · 1:1 REAL-TIME SYNC
                    </div>
                    <h2 className="text-base font-extrabold text-white leading-tight mt-0.5">
                      Centralized Client Master
                    </h2>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Manage 8 legal constitutions, multi-GSTINs, bank accounts, maker-checker PAN/Bank approvals, encrypted portal credentials &amp; 1:1 suite sync.
                  </p>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Clients</div>
                      <div className="text-xs font-black font-mono text-white">{clientsCount}</div>
                    </div>
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Active</div>
                      <div className="text-xs font-black font-mono text-[#6EE7B7]">{clientKpis.activeCount}</div>
                    </div>
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">KYC Due</div>
                      <div className="text-xs font-black font-mono text-[#FDE68A]">{clientKpis.pendingKycCount}</div>
                    </div>
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Approvals</div>
                      <div className="text-xs font-black font-mono text-white">{pendingApprovalsCount}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="aura-card-content flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/12">
                <div className="text-[11px] text-blue-100/80 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#E6C265] shrink-0" />
                  <span>
                    {clientKpis.activeCount} Active ·{' '}
                    {clientKpis.pendingPortalCredsCount > 0
                      ? `${clientKpis.pendingPortalCredsCount} portal creds pending`
                      : 'All portals linked'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {canCreateClient && (
                    <button
                      type="button"
                      disabled={Boolean(openingSuiteId)}
                      onClick={() => onOpenSuite('utilities', 'clients')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold cursor-pointer transition whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Add Client</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(openingSuiteId)}
                    onClick={() => onOpenSuite('utilities', 'clients')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#A78BFA] hover:bg-[#8B5CF6] text-[#091A38] hover:text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap shadow-xs"
                  >
                    <span>Open Client Master</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </div>
            </article>
          )}

          {showRepo && (
            <article
              onMouseMove={(e) => handleAuraMove(e, 2.5, -3, 1.005)}
              onMouseLeave={handleAuraLeave}
              className="aura-suite-card rounded-2xl bg-gradient-to-br from-[#091534] via-[#071028] to-[#050A19] border border-[#FBBF24]/35 p-5 shadow-md text-white flex flex-col justify-between gap-4"
            >
              <div className="aura-card-content flex items-start gap-4">
                <SuitePedestalEmblem suiteId="client_vault" size="md" showPedestal showMonogramTag />
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#FDE68A]">
                      8 CATEGORIES · 18 SUBFOLDERS · FY VAULT · SHA-256
                    </div>
                    <h2 className="text-base font-extrabold text-white leading-tight mt-0.5">
                      Master Data &amp; Document Repository
                    </h2>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Hierarchical Category → Client → 18 Subfolder → FY explorer with automatic bulk upload, missing document alerts, version control &amp; ZIP export.
                  </p>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Total Docs</div>
                      <div className="text-xs font-black font-mono text-white">{centralDocsTotal}</div>
                    </div>
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Folders</div>
                      <div className="text-xs font-black font-mono text-white">18</div>
                    </div>
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Missing</div>
                      <div className={`text-xs font-black font-mono ${missingDocsCount > 0 ? 'text-[#FDA4AF]' : 'text-[#6EE7B7]'}`}>
                        {missingDocsCount}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/8 border border-white/12 p-1.5">
                      <div className="text-[9.5px] text-slate-400">Portals</div>
                      <div className="text-xs font-black font-mono text-white">{portalCredsCount}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="aura-card-content flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/12">
                <div className="text-[11px] text-blue-100/80">
                  FY {ui.fy} · 1:1 Vault synced with allocated suites
                </div>
                <button
                  type="button"
                  disabled={Boolean(openingSuiteId)}
                  onClick={() => onOpenSuite('utilities', 'vault')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#E6C265] hover:bg-[#F3D57C] text-[#091A38] text-xs font-extrabold cursor-pointer transition whitespace-nowrap shadow-xs"
                >
                  <span>Open Document Repository</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </article>
          )}
        </section>
      );
    }

    if (secId === 'quickShortcuts') {
      if (visibleShortcuts.length === 0) return null;
      return (
        <section
          key="quickShortcuts"
          className="rounded-2xl bg-white border border-[#DCE3EC] p-4 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#B17A27] shrink-0" />
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#102B60]">
                Frequently Used Practitioner Modules ({visibleShortcuts.length})
              </span>
            </div>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Authorized one-click launch into your allocated workspaces
            </span>
          </div>

          <div className="aura-stage grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {visibleShortcuts.map((sc) => {
              const scTheme = getSuiteTheme(sc.suiteId, sc.subTab);
              return (
                <button
                  key={sc.id}
                  type="button"
                  disabled={Boolean(openingSuiteId)}
                  onMouseMove={(e) => handleAuraMove(e, 3.5, -2.5, 1.01)}
                  onMouseLeave={handleAuraLeave}
                  onClick={() => onOpenSuite(sc.suiteId, sc.subTab)}
                  className="aura-suite-card group p-2.5 rounded-xl border border-[#DCE3EC] hover:border-[#174EA6]/50 text-left cursor-pointer bg-[#F4F7FC] hover:bg-white text-[#18243A] transition"
                >
                  <div className="aura-card-content flex items-center gap-2.5">
                    <span
                      className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition"
                      style={{
                        backgroundColor: scTheme.tintBg,
                        borderColor: scTheme.tintBorder,
                        color: scTheme.primary,
                      }}
                    >
                      {renderSuiteMenuIcon(sc.iconKey, 'w-4 h-4')}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate leading-tight text-[#102B60]">{sc.label}</div>
                      <div className="text-[10.5px] text-slate-500 truncate mt-0.5">{sc.subtitle}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      );
    }

    if (secId === 'notifications') {
      return (
        <ClientAssistancePanel
          key="notifications"
          source="Welcome Portal"
          isAdmin={isAdminUser(effectiveUser)}
          openSupportRequestsCount={openSupportRequestsCount}
          onOpenAdminSupportPanel={onOpenAdminSupportPanel}
          defaultContactPerson={effectiveUser?.name || ''}
          defaultEmail={effectiveUser?.email || ''}
          onRequestSubmitted={onSupportRequestSubmitted}
        />
      );
    }

    return null;
  };

  const activeModalOption =
    DASHBOARD_DESIGN_OPTIONS[galleryOptionIdx] || DASHBOARD_DESIGN_OPTIONS[4];

  return (
    <div className="space-y-5">
      {orderedSections.map((secId) => renderSection(secId))}

      {/* DASHBOARD DESIGN GALLERY MODAL (OPTIONS A–E: PREV/NEXT, COMPARE DESIGNS, FULL-SCREEN PREVIEW, SELECT & APPLY) */}
      {designGalleryOpen && !previewMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard Design Gallery & Option Switcher"
          className="fixed inset-0 z-50 bg-[#040B1C]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          {designFullScreen ? (
            <div className="w-full max-w-[1540px] rounded-3xl bg-[#F4F7FC] border-2 border-[#E6C265] shadow-2xl flex flex-col">
              <div className="bg-[#091A38] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E6C265]/40 shrink-0">
                <div className="flex items-center gap-2.5">
                  <CaMonogramBadge size="xs" />
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#E6C265]">
                      Full-Screen Live Design Preview · {activeModalOption.code}
                    </div>
                    <div className="text-sm font-black">{activeModalOption.title}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryOptionIdx((prev) =>
                        prev <= 0 ? DASHBOARD_DESIGN_OPTIONS.length - 1 : prev - 1
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous Design</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryOptionIdx((prev) => (prev + 1) % DASHBOARD_DESIGN_OPTIONS.length)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                  >
                    <span>Next Design</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDesignDraft(activeModalOption.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#174EA6] hover:bg-[#1E5EC5] text-xs font-bold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-[#E6C265]" />
                    <span>Select This Design</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDesignDraft(activeModalOption.id);
                      onSelectDesignOption?.(activeModalOption.id);
                      setDesignFullScreen(false);
                      setDesignGalleryOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E6C265] hover:bg-[#F3D57C] text-[#091A38] text-xs font-extrabold cursor-pointer"
                  >
                    <span>Apply Selected Design</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesignFullScreen(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Exit Full-Screen</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-6">
                <MainWelcomeScreen
                  state={state}
                  currentUser={currentUser}
                  previewMode
                  previewUser={previewUser}
                  dashboardConfigOverride={dashboardConfigOverride}
                  activeDesignOption={activeModalOption.id}
                  pendingUpdatesCount={pendingUpdatesCount}
                  openingSuiteId={null}
                  openSupportRequestsCount={openSupportRequestsCount}
                  onOpenSuite={onOpenSuite}
                  onSelectClientAndOpenSuite={onSelectClientAndOpenSuite}
                  onChangeFY={onChangeFY}
                  onChangeTY={onChangeTY}
                  onToggleYearMode={onToggleYearMode}
                />
              </div>
            </div>
          ) : (
            <div className="w-full max-w-6xl rounded-3xl bg-[#07122D] text-white border border-[#E6C265]/45 shadow-2xl overflow-hidden my-auto">
              {/* Modal Top Bar */}
              <div className="px-5 py-4 bg-[#050C1F] border-b border-white/12 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white p-1 border border-[#E6C265] shrink-0 flex items-center justify-center">
                    <img
                      src={firm.logo || CA_LOGO_PRIMARY_PATH}
                      alt="CA Logo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#E6C265]">
                      TAXMASTER PRO PRACTICE HUB · DASHBOARD DESIGN GALLERY
                    </div>
                    <h2 className="text-base sm:text-lg font-black text-white">
                      Compare &amp; Switch Executive Dashboard Themes (Options A – E)
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDesignCompareMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                      designCompareMode
                        ? 'bg-[#E6C265] text-[#091A38] border-[#E6C265]'
                        : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>{designCompareMode ? 'Single Preview' : 'Compare Designs'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesignFullScreen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#174EA6] hover:bg-[#1E5EC5] border border-[#38BDF8]/40 text-xs font-bold text-white cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-[#E6C265]" />
                    <span>Full-Screen Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesignGalleryOpen(false)}
                    aria-label="Close Design Gallery"
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-5 sm:p-6 space-y-5">
                {designCompareMode ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                    {DASHBOARD_DESIGN_OPTIONS.map((opt, idx) => {
                      const isPicked = selectedDesignDraft === opt.id;
                      const isLive = resolvedDesignOption === opt.id;
                      return (
                        <div
                          key={opt.id}
                          className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                            isPicked
                              ? 'bg-[#0F2454] border-[#E6C265] ring-2 ring-[#E6C265]/40'
                              : 'bg-[#091738] border-white/15 hover:border-white/35'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#E6C265]">
                                {opt.code}
                              </span>
                              {opt.recommended && (
                                <span className="px-1.5 py-0.5 rounded bg-[#E6C265] text-[#091A38] text-[9px] font-black uppercase">
                                  Recommended
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-black text-white leading-snug">{opt.title}</div>
                            <p className="text-[11px] text-slate-300 leading-relaxed">{opt.description}</p>
                            <div className="space-y-1 pt-1">
                              {opt.highlights.map((h) => (
                                <div key={h} className="text-[10.5px] text-blue-100 flex items-center gap-1.5">
                                  <Check className="w-3 h-3 text-[#6EE7B7] shrink-0" />
                                  <span>{h}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-2 border-t border-white/10">
                            <button
                              type="button"
                              onClick={() => {
                                setGalleryOptionIdx(idx);
                                setSelectedDesignDraft(opt.id);
                              }}
                              className={`w-full py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                                isPicked
                                  ? 'bg-[#E6C265] text-[#091A38]'
                                  : 'bg-white/10 hover:bg-white/20 text-white'
                              }`}
                            >
                              {isPicked ? 'Selected' : 'Select This Design'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setGalleryOptionIdx(idx);
                                setDesignFullScreen(true);
                              }}
                              className="w-full py-1 rounded-lg bg-[#050C1F] border border-white/15 text-[10.5px] font-semibold text-blue-100 hover:text-white cursor-pointer"
                            >
                              Full-Screen Preview
                            </button>
                            {isLive && (
                              <div className="text-center text-[10px] font-bold text-[#6EE7B7]">
                                Currently Active
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                    {/* Option Switcher Rail */}
                    <div className="lg:col-span-4 space-y-2">
                      {DASHBOARD_DESIGN_OPTIONS.map((opt, idx) => {
                        const isInspected = idx === galleryOptionIdx;
                        const isPicked = selectedDesignDraft === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setGalleryOptionIdx(idx)}
                            className={`w-full text-left rounded-xl border p-3 cursor-pointer transition flex items-start justify-between gap-2 ${
                              isInspected
                                ? 'bg-[#102B60] border-[#E6C265] shadow-md'
                                : 'bg-[#091738] border-white/15 hover:bg-white/10'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#E6C265]">
                                  {opt.code}
                                </span>
                                {opt.recommended && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#E6C265] text-[#091A38] text-[9px] font-black uppercase">
                                    Recommended
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-extrabold text-white mt-0.5">{opt.title}</div>
                              <div className="text-[10.5px] text-blue-200/80 truncate">{opt.subtitle}</div>
                            </div>
                            {isPicked && (
                              <span className="px-1.5 py-0.5 rounded bg-[#16835B] text-white text-[9.5px] font-bold shrink-0">
                                Selected
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Interactive Design Stage */}
                    <div className="lg:col-span-8 rounded-2xl bg-[#050C1F] border border-white/15 p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[10.5px] font-extrabold uppercase tracking-widest text-[#E6C265]">
                              {activeModalOption.code} · {activeModalOption.paletteHint}
                            </div>
                            <h3 className="text-xl font-black text-white mt-0.5">
                              {activeModalOption.title}
                            </h3>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setGalleryOptionIdx((prev) =>
                                  prev <= 0 ? DASHBOARD_DESIGN_OPTIONS.length - 1 : prev - 1
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                              <span>Previous Design</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setGalleryOptionIdx(
                                  (prev) => (prev + 1) % DASHBOARD_DESIGN_OPTIONS.length
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                            >
                              <span>Next Design</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                          {activeModalOption.description}
                        </p>

                        {/* Scaled Live Architectural Schematic Preview */}
                        <div
                          className={`rounded-2xl border p-4 space-y-3 ${
                            activeModalOption.id === 'option_c'
                              ? 'bg-[#040B1E] border-[#38BDF8]/40 text-white'
                              : activeModalOption.id === 'option_b'
                              ? 'bg-[#061230] border-[#E6C265]/40 text-white'
                              : 'bg-[#F4F7FC] border-[#DCE3EC] text-[#102B60]'
                          }`}
                        >
                          <div className="rounded-xl bg-gradient-to-r from-[#091A38] via-[#102B60] to-[#174EA6] p-3 text-white flex items-center justify-between border border-[#E6C265]/50">
                            <div className="flex items-center gap-2.5">
                              <img
                                src={firm.logo || CA_LOGO_PRIMARY_PATH}
                                alt="CA"
                                className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain border border-[#E6C265]"
                              />
                              <div>
                                <div className="text-xs font-black">TAXMASTER PRO PRACTICE HUB</div>
                                <div className="text-[10px] text-[#E6C265]">
                                  Centered CA Practice Hero · {activeModalOption.subtitle}
                                </div>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-black/30 text-[10px] font-mono text-[#E6C265]">
                              {visibleAllocatedCards.length} Suites
                            </span>
                          </div>

                          <div className="grid grid-cols-4 gap-2">
                            {['Total Clients', 'Compliance', 'Overdue/Notices', 'Vault'].map((k) => (
                              <div
                                key={k}
                                className={`rounded-lg p-2 border text-[10px] font-bold ${
                                  activeModalOption.id === 'option_c' || activeModalOption.id === 'option_b'
                                    ? 'bg-[#091A38] border-white/15 text-blue-100'
                                    : 'bg-white border-[#DCE3EC] text-[#102B60]'
                                }`}
                              >
                                {k}
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-5 gap-2">
                            {visibleAllocatedCards.slice(0, 5).map(({ suite }) => {
                              const spec = getSuiteGlowSpec(suite.id);
                              return (
                                <div
                                  key={suite.id}
                                  className={`rounded-lg p-2 border flex flex-col items-center text-center gap-1 ${
                                    activeModalOption.galleryStyle === '3d'
                                      ? 'bg-[#07122D] border-white/15 text-white'
                                      : 'bg-white border-[#DCE3EC] text-[#102B60]'
                                  }`}
                                  style={
                                    activeModalOption.galleryStyle === '3d'
                                      ? { borderColor: spec.borderGlow }
                                      : undefined
                                  }
                                >
                                  <SuitePedestalEmblem suiteId={suite.id} size="xs" showPedestal={false} />
                                  <span className="text-[9.5px] font-bold truncate w-full">{suite.shortName}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/12">
                        <div className="flex flex-wrap items-center gap-2">
                          {activeModalOption.highlights.map((h) => (
                            <span
                              key={h}
                              className="px-2 py-0.5 rounded-md bg-white/8 border border-white/15 text-[10.5px] text-blue-100"
                            >
                              {h}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedDesignDraft(activeModalOption.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                              selectedDesignDraft === activeModalOption.id
                                ? 'bg-[#16835B] border-[#6EE7B7] text-white'
                                : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {selectedDesignDraft === activeModalOption.id
                                ? 'Design Selected'
                                : 'Select This Design'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const toApply = selectedDesignDraft || activeModalOption.id;
                              onSelectDesignOption?.(toApply);
                              setDesignGalleryOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E6C265] hover:bg-[#F3D57C] text-[#091A38] text-xs font-black cursor-pointer shadow-md transition"
                          >
                            <span>Apply Selected Design</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
