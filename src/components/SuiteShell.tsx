import React, { useEffect, useMemo, useState } from 'react';
import { AppState, AppUser, SuiteId } from '../types';
import { FYS, TYS, ayOf, fmtD, is2025Act, todayISO } from '../utils/tds';
import {
  filterClientScopedList,
  hasSuiteFeaturePermission,
  resolveEffectiveAllowedClientCodes,
} from '../utils/accessGovernanceEngine';
import { evaluateStatutoryApplicability } from '../utils/statutory';
import { getEffectiveCalendarDate } from '../utils/dueDateCalendar';
import {
  SUITE_MENU_BLUEPRINTS,
  SUITE_MENU_CATEGORIES,
  SuiteMenuCategoryId,
  SuiteSubAction,
  SuiteSubMenuItem,
} from '../config/suiteMenus';
import { renderSuiteMenuIcon } from './SuiteMenuIcon';
import { VersionReleaseNotifier } from './VersionReleaseNotifier';
import { DigitalClock } from './DigitalClock';
import { getAuraCardProps } from '../utils/aura3d';
import { CA_LOGO_PRIMARY_PATH, getSuiteTheme } from '../config/suiteThemes';
import {
  CaMonogramBadge,
  SuitePedestalEmblem,
  getSuiteGlowSpec,
} from './SuitePedestalEmblem';
import {
  SuiteBackContext,
  SuiteBackContextValue,
  SuiteSubBackHandler,
} from './SuiteBackContext';
import { Home } from 'lucide-react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BrainCircuit,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Eye,
  FolderOpen,
  Globe,
  Info,
  Keyboard,
  Lock,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Scale,
  Search,
  Share2,
  Sparkles,
  Star,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { getSharedDocumentsForSuite } from '../utils/documentRepositoryEngine';
import { SuiteSharedDocsModal } from './shared/SuiteSharedDocsModal';

export interface SuiteMenuItem {
  id: string;
  label: string;
  badge?: string | number;
  icon: React.ReactNode;
  description?: string;
  category?: SuiteMenuCategoryId;
  frequentlyUsed?: boolean;
  children?: SuiteSubMenuItem[];
}

interface EnrichedMenuItem extends SuiteMenuItem {
  category: SuiteMenuCategoryId;
  description: string;
  frequentlyUsed: boolean;
  children: SuiteSubMenuItem[];
}

interface SuiteShellProps {
  suite: Exclude<SuiteId, 'welcome'>;
  suiteTitle: string;
  suiteSubtitle: string;
  menuItems: SuiteMenuItem[];
  activeMenuId: string;
  activeSubItemId?: string | null;
  onSelectMenu: (id: string, subAction?: SuiteSubAction, subItemId?: string) => void;
  onBackToWelcome: () => void;
  state: AppState;
  onChangeFY: (fy: string) => void;
  onChangeTY: (ty: string) => void;
  onToggleYearMode: (mode: 'fy' | 'ty') => void;
  onChangeClient: (clientCode: string) => void;
  onOpenUpdateCenter?: () => void;
  onPendingUpdatesChange?: (count: number) => void;
  onOpenPortalManager?: () => void;
  onOpenClientMaster?: () => void;
  onOpenDocRepository?: () => void;
  onOpenShortcutsHelp?: () => void;
  onOpenAiWorkforce?: () => void;
  onMutateState?: (updater: (prev: AppState) => AppState) => void;
  currentUser?: AppUser | null;
  children: React.ReactNode;
}

export const SuiteShell: React.FC<SuiteShellProps> = ({
  suite,
  suiteTitle,
  suiteSubtitle,
  menuItems,
  activeMenuId,
  activeSubItemId = null,
  onSelectMenu,
  onBackToWelcome,
  state,
  onChangeFY,
  onChangeTY,
  onToggleYearMode,
  onChangeClient,
  onOpenUpdateCenter,
  onPendingUpdatesChange,
  onOpenPortalManager,
  onOpenClientMaster,
  onOpenDocRepository,
  onOpenShortcutsHelp,
  onOpenAiWorkforce,
  onMutateState,
  currentUser = null,
  children,
}) => {
  const { ui, deductors, clients = [], firm } = state;
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showDescriptions, setShowDescriptions] = useState(false);
  const [contextRailOpen, setContextRailOpen] = useState(true);
  const [sharedDocsOpen, setSharedDocsOpen] = useState(false);
  const [sharedDocsMode, setSharedDocsMode] = useState<'shared' | 'upload'>('shared');
  const [suiteSearch, setSuiteSearch] = useState('');

  const sharedSuiteDocsCount = useMemo(
    () =>
      getSharedDocumentsForSuite(state, suite, {
        clientCode: ui.client,
        currentUser,
        includeAllClients: true,
      }).length,
    [state, suite, ui.client, currentUser]
  );
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [menuHistory, setMenuHistory] = useState<
    Array<{ menuId: string; subItemId?: string | null; label: string }>
  >([]);
  const [subBackStack, setSubBackStack] = useState<
    Array<{ id: string; handler: SuiteSubBackHandler }>
  >([]);
  const skipHistoryPushRef = React.useRef(false);
  const prevNavRef = React.useRef<{
    suite: string;
    menuId: string;
    subItemId: string | null;
  }>({ suite, menuId: activeMenuId, subItemId: activeSubItemId ?? null });
  const suiteTheme = useMemo(() => getSuiteTheme(suite, activeMenuId), [suite, activeMenuId]);
  const glowSpec = useMemo(() => getSuiteGlowSpec(suite, activeMenuId), [suite, activeMenuId]);

  const activeMode = ui.yearMode || 'fy';
  const act2025 = is2025Act(activeMode === 'ty' ? ui.ty : ui.fy, activeMode);
  const governingAct = useMemo(
    () =>
      evaluateStatutoryApplicability({
        fy: ui.fy,
        yearMode: activeMode,
        ty: ui.ty,
        entityType: (clients.find((c) => c.code === ui.client) as any)?.constitution,
      }),
    [ui.fy, activeMode, ui.ty, clients, ui.client]
  );

  // Enrich menu items with centralized enterprise hierarchy metadata while preserving every live label/badge/route
  const enrichedMenuItems: EnrichedMenuItem[] = useMemo(() => {
    const blueprints = SUITE_MENU_BLUEPRINTS[suite] || [];
    const bpMap = new Map(blueprints.map((b) => [b.id, b]));
    return menuItems.map((item) => {
      const bp = bpMap.get(item.id);
      return {
        ...item,
        category: item.category || bp?.category || 'compliance',
        description: item.description || bp?.description || item.label,
        frequentlyUsed: item.frequentlyUsed ?? bp?.frequentlyUsed ?? false,
        children: item.children || bp?.children || [],
        icon: item.icon || (bp ? renderSuiteMenuIcon(bp.iconKey, 'w-4 h-4') : item.icon),
      };
    });
  }, [menuItems, suite]);

  // Order categories consistently and attach only non-empty groups
  const groupedMenuSections = useMemo(() => {
    const byCategory = new Map<SuiteMenuCategoryId, EnrichedMenuItem[]>();
    SUITE_MENU_CATEGORIES.forEach((c) => byCategory.set(c.id, []));

    // Respect blueprint order inside each category if present, otherwise menuItems order
    const bpOrder = new Map(
      (SUITE_MENU_BLUEPRINTS[suite] || []).map((b, idx) => [b.id, idx])
    );

    const sortedItems = [...enrichedMenuItems].sort((a, b) => {
      const oa = bpOrder.get(a.id);
      const ob = bpOrder.get(b.id);
      if (oa !== undefined && ob !== undefined) return oa - ob;
      return 0;
    });

    sortedItems.forEach((item) => {
      const bucket = byCategory.get(item.category) || [];
      bucket.push(item);
      byCategory.set(item.category, bucket);
    });

    return SUITE_MENU_CATEGORIES.map((cat) => ({
      category: cat,
      items: byCategory.get(cat.id) || [],
    })).filter((g) => g.items.length > 0);
  }, [enrichedMenuItems, suite]);

  const frequentItems = useMemo(() => {
    const flagged = enrichedMenuItems.filter((i) => i.frequentlyUsed);
    return (flagged.length > 0 ? flagged : enrichedMenuItems).slice(0, 4);
  }, [enrichedMenuItems]);

  const activeMenuItem = useMemo(
    () =>
      enrichedMenuItems.find(
        (m) =>
          m.id === activeMenuId ||
          (suite === 'incometax' &&
            (activeMenuId === 'master_workbook' ||
              activeMenuId === 'detailed_working_paper' ||
              activeMenuId === 'adv_tax_firm') &&
            m.id === 'tracker') ||
          (suite === 'incometax' &&
            (activeMenuId === 'formwise_itr' ||
              activeMenuId === 'itr_1961' ||
              activeMenuId === 'itr_2025' ||
              activeMenuId === 'itr_forms') &&
            m.id === 'dashboard')
      ),
    [enrichedMenuItems, activeMenuId, suite]
  );

  const activeCategoryMeta = useMemo(
    () => SUITE_MENU_CATEGORIES.find((c) => c.id === activeMenuItem?.category),
    [activeMenuItem]
  );

  const activeChildItem = useMemo(() => {
    if (!activeSubItemId || !activeMenuItem) return null;
    return activeMenuItem.children.find((c) => c.id === activeSubItemId) || null;
  }, [activeMenuItem, activeSubItemId]);

  // Auto-expand category and parent menu when active item changes
  useEffect(() => {
    if (activeMenuItem) {
      setCollapsedCategories((prev) =>
        prev[activeMenuItem.category] ? { ...prev, [activeMenuItem.category]: false } : prev
      );
      if (activeMenuItem.children.length > 0) {
        setExpandedParents((prev) =>
          prev[activeMenuItem.id] ? prev : { ...prev, [activeMenuItem.id]: true }
        );
      }
    }
  }, [activeMenuItem]);

  // Track menu navigation history cleanly per suite
  useEffect(() => {
    const prev = prevNavRef.current;
    if (prev.suite !== suite) {
      prevNavRef.current = {
        suite,
        menuId: activeMenuId,
        subItemId: activeSubItemId ?? null,
      };
      setMenuHistory([]);
      setSubBackStack([]);
      skipHistoryPushRef.current = false;
      return;
    }
    const currSub = activeSubItemId ?? null;
    if (prev.menuId !== activeMenuId || prev.subItemId !== currSub) {
      if (!skipHistoryPushRef.current) {
        const prevItem = enrichedMenuItems.find((m) => m.id === prev.menuId);
        const prevSub =
          prev.subItemId && prevItem
            ? prevItem.children.find((c) => c.id === prev.subItemId)
            : null;
        const prevLabel = prevSub
          ? `${prevItem?.label || prev.menuId} · ${prevSub.label}`
          : prevItem?.label || prev.menuId;
        setMenuHistory((h) => [
          ...h.slice(-14),
          { menuId: prev.menuId, subItemId: prev.subItemId, label: prevLabel },
        ]);
      }
      skipHistoryPushRef.current = false;
      prevNavRef.current = { suite, menuId: activeMenuId, subItemId: currSub };
    }
  }, [suite, activeMenuId, activeSubItemId, enrichedMenuItems]);

  const registerSubBack = React.useCallback(
    (id: string, handler: SuiteSubBackHandler | null) => {
      setSubBackStack((prev) => {
        const filtered = prev.filter((item) => item.id !== id);
        if (!handler) return filtered;
        return [...filtered, { id, handler }];
      });
    },
    []
  );

  const activeSubBack =
    subBackStack.length > 0 ? subBackStack[subBackStack.length - 1].handler : null;
  const previousMenuEntry =
    menuHistory.length > 0 ? menuHistory[menuHistory.length - 1] : null;

  const handleGoPreviousMenu = React.useCallback(() => {
    if (activeSubBack) {
      activeSubBack.onBack();
      return;
    }
    if (previousMenuEntry) {
      skipHistoryPushRef.current = true;
      setMenuHistory((h) => h.slice(0, -1));
      onSelectMenu(
        previousMenuEntry.menuId,
        undefined,
        previousMenuEntry.subItemId || undefined
      );
      return;
    }
    onBackToWelcome();
  }, [activeSubBack, previousMenuEntry, onSelectMenu, onBackToWelcome]);

  const suiteBackContextValue: SuiteBackContextValue = useMemo(
    () => ({
      subBack: activeSubBack,
      registerSubBack,
      previousMenuLabel: activeSubBack
        ? activeSubBack.label
        : previousMenuEntry
        ? previousMenuEntry.label
        : 'Main Menu',
      canGoPreviousMenu: Boolean(activeSubBack || previousMenuEntry),
      goPreviousMenu: handleGoPreviousMenu,
      goMainMenu: onBackToWelcome,
    }),
    [
      activeSubBack,
      registerSubBack,
      previousMenuEntry,
      handleGoPreviousMenu,
      onBackToWelcome,
    ]
  );

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileSidebarOpen]);

  const allowedClientScope = useMemo(
    () => (currentUser ? resolveEffectiveAllowedClientCodes(currentUser, state) : ('ALL' as const)),
    [currentUser, state]
  );

  const clientOptions = React.useMemo(() => {
    const itCodes = new Set<string>([
      ...(state.itrFilings || []).map((i) => i.code),
      ...(state.taxComputations || []).map((c) => c.code),
      ...(state.itImports || []).map((im) => im.code),
    ]);
    const gstCodes = new Set<string>([
      ...(state.gstReturns || []).map((g) => g.code),
      ...(state.gstRegistrations || []).map((g) => g.code),
    ]);

    const rawBaseClients =
      clients.length > 0
        ? clients
        : deductors.map((d) => ({
            code: d.code,
            name: d.name || d.tan,
            pan: d.pan,
            tan: d.tan,
            gstin: d.gstin || '',
            category: 'Individual / HUF' as const,
            constitution: 'Proprietorship / Individual',
            itWardCircle: '',
            suitesActive: { gst: Boolean(d.gstin), incometax: false, tds: true },
          }));

    const baseClients =
      allowedClientScope === 'ALL'
        ? rawBaseClients
        : rawBaseClients.filter((c) => allowedClientScope.has(String(c.code || '').trim().toUpperCase()));

    if (suite === 'tds') {
      const tdsCodes = new Set(deductors.map((d) => d.code));
      return baseClients.filter(
        (c) => tdsCodes.has(c.code) || c.suitesActive?.tds === true
      );
    }
    if (suite === 'incometax') {
      return baseClients.filter(
        (c) => c.suitesActive?.incometax === true || itCodes.has(c.code)
      );
    }
    if (suite === 'gst') {
      return baseClients.filter(
        (c) => c.suitesActive?.gst === true || Boolean(c.gstin) || gstCodes.has(c.code)
      );
    }
    return baseClients;
  }, [
    suite,
    clients,
    deductors,
    allowedClientScope,
    state.itrFilings,
    state.taxComputations,
    state.itImports,
    state.gstReturns,
    state.gstRegistrations,
  ]);

  const activeClientProfile = useMemo(
    () => clientOptions.find((c) => c.code === ui.client) || null,
    [clientOptions, ui.client]
  );

  const suiteDueDates = useMemo(() => {
    const suiteFilter =
      suite === 'gst'
        ? ['GST']
        : suite === 'incometax'
        ? ['Income Tax', 'Tax Audit']
        : suite === 'tds' || suite === 'payroll'
        ? ['TDS / TCS']
        : suite === 'audit'
        ? ['Tax Audit', 'Income Tax', 'ROC / MCA']
        : ['ROC / MCA', 'GST', 'Income Tax', 'TDS / TCS', 'Tax Audit'];
    return (state.dueDateCalendar || [])
      .filter((c) => c.fy === ui.fy && suiteFilter.includes(c.suite))
      .slice(0, 5);
  }, [state.dueDateCalendar, ui.fy, suite]);

  const suiteTasks = useMemo(() => {
    const scoped = currentUser
      ? filterClientScopedList(state.complianceTasks || [], allowedClientScope, false)
      : state.complianceTasks || [];
    return scoped
      .filter((t) => !t.checklistDone && (!ui.client || t.code === ui.client))
      .slice(0, 4);
  }, [state.complianceTasks, ui.client, currentUser, allowedClientScope]);

  const isReadOnlyMode = useMemo(() => {
    if (!currentUser) return false;
    return (
      !hasSuiteFeaturePermission(currentUser, suite, 'edit') &&
      !hasSuiteFeaturePermission(currentUser, suite, 'create')
    );
  }, [currentUser, suite]);

  const searchResults = useMemo(() => {
    const q = suiteSearch.trim().toLowerCase();
    if (!q) return { menus: [], submenus: [], clients: [] };
    const matchedMenus = enrichedMenuItems
      .filter(
        (m) =>
          m.label.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q)
      )
      .slice(0, 5);

    const matchedSubmenus: Array<{ parent: EnrichedMenuItem; child: SuiteSubMenuItem }> = [];
    enrichedMenuItems.forEach((m) => {
      m.children.forEach((c) => {
        if (
          c.label.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q)
        ) {
          matchedSubmenus.push({ parent: m, child: c });
        }
      });
    });

    const matchedClients = clientOptions
      .filter(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.pan || '').toLowerCase().includes(q) ||
          (c.gstin || '').toLowerCase().includes(q)
      )
      .slice(0, 5);
    return {
      menus: matchedMenus,
      submenus: matchedSubmenus.slice(0, 5),
      clients: matchedClients,
    };
  }, [suiteSearch, enrichedMenuItems, clientOptions]);

  const clientAllLabel =
    suite === 'tds'
      ? `All TDS Deductors (${clientOptions.length})`
      : suite === 'incometax'
      ? `All IT Clients (${clientOptions.length})`
      : suite === 'gst'
      ? `All GST Clients (${clientOptions.length})`
      : `All Clients (${clientOptions.length})`;

  const activeMenuLabel = activeMenuItem?.label || 'Dashboard';
  const today = todayISO();

  const toggleCategory = (catId: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const toggleParent = (itemId: string) => {
    setExpandedParents((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const handleTriggerMenu = (id: string, subAction?: SuiteSubAction, subItemId?: string) => {
    onSelectMenu(id, subAction, subItemId);
    setMobileSidebarOpen(false);
  };

  const renderMenuTree = (isCompact: boolean) => {
    if (isCompact) {
      return (
        <nav aria-label={`${suiteTitle} Compact Navigation`} className="space-y-3">
          {/* Pinned Frequently Used Mini-Header */}
          <div className="space-y-1">
            <div
              className="flex items-center justify-center py-1 text-[#c99a2e]"
              title="Frequently Used Modules"
            >
              <Star className="w-3.5 h-3.5" />
            </div>
            {frequentItems.map((item) => {
              const active = item.id === activeMenuId;
              return (
                <div key={`freq-c-${item.id}`} className="relative group/flyout">
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu(item.id)}
                    aria-current={active ? 'page' : undefined}
                    aria-label={`${item.label} — ${item.description}`}
                    style={
                      active
                        ? { background: `linear-gradient(135deg, ${suiteTheme.heroFrom}, ${suiteTheme.heroTo})` }
                        : undefined
                    }
                    className={`w-full min-h-[44px] [&_svg]:w-5 [&_svg]:h-5 flex items-center justify-center rounded-xl cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D6B56D] ${
                      active
                        ? 'text-white border border-[#D6B56D]/75 shadow-sm'
                        : 'text-blue-100 hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    {item.icon}
                  </button>

                  {/* Hover / Focus Flyout Popover */}
                  <div className="hidden group-hover/flyout:block group-focus-within/flyout:block absolute left-full top-0 ml-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-700 shadow-2xl p-2.5 z-50 text-left">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#B17A27] mb-1">
                      Frequently Used
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTriggerMenu(item.id)}
                      className="w-full text-left font-bold text-xs text-[#18243A] dark:text-slate-100 hover:text-[#102B60] cursor-pointer"
                    >
                      {item.label}
                    </button>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {item.description}
                    </p>
                    {item.children.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                        {item.children.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => handleTriggerMenu(ch.targetMenuId, ch.subAction, ch.id)}
                            className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                              activeSubItemId === ch.id
                                ? 'bg-[#F3E6C5]/60 text-[#102B60] font-bold'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {ch.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-white/15" />

          {/* Grouped Compact Icons */}
          {groupedMenuSections.map((group, gIdx) => (
            <div key={group.category.id} className="space-y-1">
              {gIdx > 0 && <div className="border-t border-white/15 my-2" />}
              {group.items.map((item) => {
                const active = item.id === activeMenuId;
                return (
                  <div key={item.id} className="relative group/flyout">
                    <button
                      type="button"
                      onClick={() => handleTriggerMenu(item.id)}
                      aria-current={active ? 'page' : undefined}
                      aria-label={`${item.label} (${group.category.label})`}
                      style={
                        active
                          ? { background: `linear-gradient(135deg, ${suiteTheme.heroFrom}, ${suiteTheme.heroTo})` }
                          : undefined
                      }
                      className={`w-full min-h-[44px] [&_svg]:w-5 [&_svg]:h-5 flex items-center justify-center rounded-xl cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D6B56D] ${
                        active
                          ? 'text-white border border-[#D6B56D]/75 shadow-sm'
                          : 'text-blue-100 hover:bg-white/12 hover:text-white'
                      }`}
                    >
                      {item.icon}
                    </button>

                    {/* Hover / Focus Flyout Card */}
                    <div className="hidden group-hover/flyout:block group-focus-within/flyout:block absolute left-full top-0 ml-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-[#0f2145]/25 dark:border-slate-700 shadow-2xl p-2.5 z-50 text-left">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        {group.category.label}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTriggerMenu(item.id)}
                        className="w-full flex items-center justify-between gap-2 text-left font-bold text-xs text-slate-900 dark:text-slate-100 hover:text-[#881337] cursor-pointer"
                      >
                        <span>{item.label}</span>
                        {item.badge !== undefined && item.badge !== 0 && item.badge !== '' && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </button>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {item.description}
                      </p>
                      {item.children.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                          {item.children.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => handleTriggerMenu(ch.targetMenuId, ch.subAction, ch.id)}
                              className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                                activeSubItemId === ch.id
                                  ? 'bg-[#fff1f2] text-[#881337] font-bold'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {ch.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
      );
    }

    return (
      <nav aria-label={`${suiteTitle} Navigation`} className="space-y-4">
        {/* Pinned Frequently Used Strip */}
        <div className="rounded-xl bg-[#102B60]/80 border border-[#D6B56D]/25 p-2 space-y-1 shadow-inner">
          <div className="flex items-center justify-between px-1.5 pb-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#D6B56D]">
              <Star className="w-3 h-3 text-[#D6B56D]" />
              <span>Frequently Used</span>
            </span>
            <span className="text-[10px] font-mono text-blue-200/80 tabular-nums">
              {frequentItems.length}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1">
            {frequentItems.map((item) => {
              const active = item.id === activeMenuId;
              return (
                <button
                  key={`freq-${item.id}`}
                  type="button"
                  onClick={() => handleTriggerMenu(item.id)}
                  title={item.description}
                  aria-current={active ? 'page' : undefined}
                  style={
                    active
                      ? { background: `linear-gradient(135deg, ${suiteTheme.heroFrom}, ${suiteTheme.heroTo})` }
                      : undefined
                  }
                  className={`w-full min-h-[38px] lg:min-h-[36px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D6B56D] text-left ${
                    active
                      ? 'text-white border border-[#D6B56D]/75 font-bold shadow-xs'
                      : 'text-blue-50 font-semibold hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <span className={active ? 'text-[#F3E6C5]' : 'text-blue-200'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge !== 0 && item.badge !== '' && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono tabular-nums shrink-0 ${
                        active
                          ? 'bg-[#D6B56D] text-[#091A38]'
                          : 'bg-white/15 text-blue-100'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Organized Expandable & Collapsible Domain Menu Groups */}
        <div className="space-y-3">
          {groupedMenuSections.map((group) => {
            const isGroupCollapsed = Boolean(collapsedCategories[group.category.id]);
            const groupContainsActive = group.items.some((i) => i.id === activeMenuId);
            const panelId = `suite-nav-group-${suite}-${group.category.id}`;

            return (
              <div key={group.category.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleCategory(group.category.id)}
                  aria-expanded={!isGroupCollapsed}
                  aria-controls={panelId}
                  title={group.category.description}
                  className="w-full min-h-[32px] px-2 py-1 flex items-center justify-between gap-2 rounded-md text-left hover:bg-white/10 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D6B56D]"
                >
                  <span
                    className={`text-[10.5px] font-extrabold uppercase tracking-wider truncate ${
                      groupContainsActive
                        ? 'text-[#D6B56D]'
                        : 'text-blue-200/85'
                    }`}
                  >
                    {group.category.label}
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0 text-blue-200/75">
                    <span className="text-[10px] font-mono tabular-nums">{group.items.length}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {!isGroupCollapsed && (
                  <div id={panelId} className="space-y-1 pl-0.5">
                    {group.items.map((item) => {
                      const active = item.id === activeMenuId;
                      const hasChildren = item.children.length > 0;
                      const isParentExpanded = Boolean(expandedParents[item.id]);

                      return (
                        <div key={item.id} className="space-y-1">
                          <div
                            style={
                              active
                                ? { background: `linear-gradient(135deg, ${suiteTheme.heroFrom}, ${suiteTheme.heroTo})` }
                                : undefined
                            }
                            className={`w-full flex items-stretch rounded-lg border transition-colors ${
                              active
                                ? 'text-white border-[#D6B56D]/75 shadow-sm'
                                : 'border-transparent text-blue-50 hover:bg-[#174EA6]/45 hover:border-[#D6B56D]/30'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                handleTriggerMenu(item.id);
                                if (hasChildren && !isParentExpanded) {
                                  setExpandedParents((prev) => ({ ...prev, [item.id]: true }));
                                }
                              }}
                              title={item.description}
                              aria-current={active ? 'page' : undefined}
                              className="flex-1 min-w-0 min-h-[44px] lg:min-h-[40px] flex items-center justify-between gap-2 px-2.5 py-2 text-xs text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D6B56D] rounded-l-lg"
                            >
                              <span className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className={`mt-0.5 shrink-0 ${
                                    active
                                      ? 'text-[#F3E6C5]'
                                      : 'text-blue-200'
                                  }`}
                                >
                                  {item.icon}
                                </span>
                                <span className="min-w-0">
                                  <span
                                    className={`block truncate ${
                                      active ? 'font-bold text-white' : 'font-semibold text-blue-50'
                                    }`}
                                  >
                                    {item.label}
                                  </span>
                                  {showDescriptions && (
                                    <span className="block text-[10.5px] font-normal text-blue-200/80 line-clamp-1 mt-0.5">
                                      {item.description}
                                    </span>
                                  )}
                                </span>
                              </span>

                              {item.badge !== undefined && item.badge !== 0 && item.badge !== '' && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono tabular-nums shrink-0 ${
                                    active
                                      ? 'bg-[#D6B56D] text-[#091A38]'
                                      : 'bg-white/15 text-blue-100'
                                  }`}
                                >
                                  {item.badge}
                                </span>
                              )}
                            </button>

                            {hasChildren && (
                              <button
                                type="button"
                                onClick={() => toggleParent(item.id)}
                                aria-expanded={isParentExpanded}
                                aria-label={`${isParentExpanded ? 'Collapse' : 'Expand'} ${item.label} submenus`}
                                title={`${isParentExpanded ? 'Collapse' : 'Expand'} nested submenus (${item.children.length})`}
                                className="px-2 flex items-center justify-center rounded-r-lg text-blue-200 hover:text-[#D6B56D] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D6B56D]"
                              >
                                {isParentExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>

                          {/* Nested Multi-Level Submenu List */}
                          {hasChildren && isParentExpanded && (
                            <div className="ml-4 pl-2.5 border-l border-[#D6B56D]/40 space-y-0.5 py-0.5">
                              {item.children.map((sub) => {
                                const subActive =
                                  active && activeSubItemId === sub.id;
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() =>
                                      handleTriggerMenu(sub.targetMenuId, sub.subAction, sub.id)
                                    }
                                    title={sub.description}
                                    style={
                                      subActive
                                        ? { backgroundColor: suiteTheme.primary }
                                        : undefined
                                    }
                                    className={`w-full min-h-[38px] lg:min-h-[34px] px-2.5 py-1.5 rounded-md text-left cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#D6B56D] ${
                                      subActive
                                        ? 'text-white font-bold border border-[#D6B56D]/60 shadow-2xs'
                                        : 'text-blue-100 hover:bg-white/10 hover:text-white font-medium'
                                    }`}
                                  >
                                    <div className="text-[11.5px] truncate">{sub.label}</div>
                                    {showDescriptions && (
                                      <div className="text-[10px] text-blue-200/75 truncate">
                                        {sub.description}
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>
    );
  };

  return (
    <div className="suite-workspace flex-1 flex flex-col lg:flex-row max-w-[1600px] w-full mx-auto min-h-[calc(100vh-58px)]">
      {/* Mobile / Tablet Slide-Over Backdrop */}
      {mobileSidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px] z-40 lg:hidden"
        />
      )}

      {/* Persistent Collapsible Enterprise Sidebar — Corporate Midnight Navy (#091A38) & Deep Royal Blue (#102B60) + Suite Accent */}
      <aside
        aria-label={`${suiteTitle} Sidebar`}
        className={`no-print ${
          mobileSidebarOpen
            ? 'fixed inset-y-0 left-0 z-50 flex w-[304px] max-w-[88vw] shadow-2xl'
            : 'hidden'
        } lg:static lg:z-20 lg:flex lg:shadow-none flex-col justify-between shrink-0 bg-gradient-to-b from-[#091A38] via-[#102B60] to-[#091A38] text-white border-r border-[#174EA6]/40 transition-all duration-150 ${
          sidebarCollapsed ? 'lg:w-[78px]' : 'lg:w-72'
        }`}
      >
        <div className="flex-1 overflow-visible p-3 space-y-3">
          {/* Sidebar Suite Header + Preserved CA Emblem, Gold Monogram & Controls */}
          <div
            className="p-3 rounded-xl text-white border space-y-2 shadow-sm relative overflow-hidden"
            style={{
              background: `linear-gradient(135deg, #050C1F 0%, ${suiteTheme.heroFrom} 70%, ${suiteTheme.heroTo} 100%)`,
              borderColor: glowSpec.borderGlow,
            }}
          >
            <div className="flex items-center justify-between gap-2 relative z-10">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className={`${sidebarCollapsed ? 'w-9 h-9' : 'w-7 h-7'} rounded-lg bg-white p-0.5 border border-[#D6B56D]/70 shrink-0 flex items-center justify-center overflow-hidden`}>
                  <img
                    src={firm.logo || CA_LOGO_PRIMARY_PATH}
                    alt="CA Practice Emblem"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                {!sidebarCollapsed && <CaMonogramBadge size="xs" />}
                {!sidebarCollapsed && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#F3E6C5] truncate ml-0.5">
                    {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0 ml-auto">
                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => setShowDescriptions((v) => !v)}
                    aria-pressed={showDescriptions}
                    title={showDescriptions ? 'Hide inline menu descriptions' : 'Show inline menu descriptions'}
                    aria-label="Toggle inline menu descriptions"
                    className={`hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg border transition cursor-pointer ${
                      showDescriptions
                        ? 'bg-[#D6B56D] border-[#D6B56D] text-[#091A38]'
                        : 'bg-white/10 border-white/20 text-slate-200 hover:text-white hover:bg-white/20'
                    }`}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#D6B56D] border border-white/20 transition cursor-pointer shrink-0"
                  title={sidebarCollapsed ? 'Expand Navigation Panel' : 'Switch to Compact Icon Rail'}
                  aria-label={sidebarCollapsed ? 'Expand Navigation Panel' : 'Switch to Compact Icon Rail'}
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="lg:hidden inline-flex items-center justify-center p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
                  aria-label="Close Suite Navigation Drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!sidebarCollapsed && (
              <div className="min-w-0 pt-0.5 border-t border-white/15">
                <div className="text-xs font-extrabold text-white truncate">
                  {suiteTitle}
                </div>
                <div className="text-[10.5px] text-blue-100/85 mt-0.5 truncate">
                  {suiteSubtitle}
                </div>
              </div>
            )}
          </div>

          {onOpenAiWorkforce && (
            <button
              type="button"
              onClick={() => {
                setMobileSidebarOpen(false);
                onOpenAiWorkforce();
              }}
              title="Open CA360 AI WORKFORCE Command Centre"
              className={`w-full flex items-center ${
                sidebarCollapsed && !mobileSidebarOpen ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
              } rounded-xl bg-gradient-to-r from-[#091A38] via-[#102B60] to-[#174EA6] hover:from-[#102B60] hover:to-[#174EA6] border border-[#D6B56D]/60 text-white shadow-xs transition cursor-pointer`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <BrainCircuit className="w-4 h-4 text-[#D6B56D] shrink-0" />
                {(!sidebarCollapsed || mobileSidebarOpen) && (
                  <span className="text-[11px] font-black tracking-wide truncate">
                    CA360 AI WORKFORCE
                  </span>
                )}
              </span>
              {(!sidebarCollapsed || mobileSidebarOpen) && (
                <Sparkles className="w-3.5 h-3.5 text-[#D6B56D] shrink-0" />
              )}
            </button>
          )}

          {renderMenuTree(sidebarCollapsed && !mobileSidebarOpen)}
        </div>

        <div className="shrink-0">
          {/* Real-Time Version & Release Sidebar Notification */}
          <VersionReleaseNotifier
            variant="blue"
            collapsed={sidebarCollapsed && !mobileSidebarOpen}
            currentVersion={state.appVersion || '2026.2.0'}
            onOpenUpdateCenter={onOpenUpdateCenter}
            onPendingCountChange={onPendingUpdatesChange}
          />

          {/* Isolated Session Footer with Return Action */}
          <div className="p-3 border-t border-white/15 bg-[#091A38] space-y-2">
            {(!sidebarCollapsed || mobileSidebarOpen) && (
              <>
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#D6B56D]">
                  <Lock className="w-3 h-3 text-[#D6B56D]" />
                  <span>Isolated Suite Lock Active</span>
                </div>
                <p className="text-[11px] text-blue-100/85 leading-relaxed">
                  Dedicated workspace for <strong className="text-white">{suiteTitle}</strong>. Other suites stay locked.
                </p>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-blue-200/90 pt-0.5">
                  <kbd className="px-1 py-0.5 rounded bg-white/10 border border-white/15 font-mono">?</kbd>
                  <span>Keys</span>
                  <span aria-hidden="true">·</span>
                  <kbd className="px-1 py-0.5 rounded bg-white/10 border border-white/15 font-mono">Ctrl+K</kbd>
                  <span>Find</span>
                  <span aria-hidden="true">·</span>
                  <kbd className="px-1 py-0.5 rounded bg-white/10 border border-white/15 font-mono">Esc</kbd>
                  <span>Close</span>
                </div>
              </>
            )}
            <div className="grid grid-cols-1 gap-1.5">
              {(activeSubBack || previousMenuEntry) && (
                <button
                  type="button"
                  onClick={handleGoPreviousMenu}
                  title={`Back to ${activeSubBack ? activeSubBack.label : previousMenuEntry?.label}`}
                  className="suite-back-btn w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#174EA6]/65 hover:bg-[#174EA6] border border-white/25 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0 text-[#F3E6C5]" />
                  {(!sidebarCollapsed || mobileSidebarOpen) && (
                    <span className="truncate">Back to Previous Menu</span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onBackToWelcome}
                title="Back to Main Menu (Suite Selection Portal)"
                className="suite-back-btn group/back w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#102B60] hover:bg-[#174EA6] border border-[#D6B56D]/60 text-white text-[11px] font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B56D] whitespace-nowrap shadow-xs"
              >
                <Home className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover/back:-translate-x-0.5 text-[#D6B56D]" />
                {(!sidebarCollapsed || mobileSidebarOpen) && <span>BACK TO MAIN MENU</span>}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Column + Contextual Inspector */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F4F7FC] dark:bg-slate-950">
        {/* Top Context, Global Search & Statutory Year Bar */}
        <div className="no-print bg-white dark:bg-slate-900 border-b border-[#DCE3EC] dark:border-slate-800 px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Breadcrumb Hierarchy */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
              className="lg:hidden min-h-[38px] min-w-[38px] inline-flex items-center justify-center p-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 text-[#18243A] dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
              aria-label="Open Suite Menu"
              aria-expanded={mobileSidebarOpen}
            >
              {mobileSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <span className="font-bold text-[#18243A] dark:text-slate-200 inline-flex items-center gap-1.5 truncate max-w-[180px] sm:max-w-none">
              <Lock className="w-3 h-3 shrink-0" style={{ color: suiteTheme.primary }} />
              <span className="truncate">{suiteTitle}</span>
            </span>
            {activeCategoryMeta && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden sm:inline shrink-0" />
                <span className="hidden sm:inline text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                  {activeCategoryMeta.shortLabel}
                </span>
              </>
            )}
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-bold truncate max-w-[200px] sm:max-w-none" style={{ color: suiteTheme.primary }}>
              {activeMenuLabel}
            </span>
            {activeChildItem && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-semibold text-[#102B60] dark:text-[#F3E6C5] truncate">
                  {activeChildItem.label}
                </span>
              </>
            )}
          </div>

          {/* Global In-Suite Search (Searches Menus, Child Sub-forms & Clients) */}
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={suiteSearch}
              onChange={(e) => setSuiteSearch(e.target.value)}
              placeholder={`Search modules, forms & clients...`}
              aria-label={`Search within ${suiteTitle}`}
              className="w-full min-h-[36px] pl-8 pr-7 py-1.5 text-xs bg-[#F4F7FC] dark:bg-slate-800 border border-[#DCE3EC] dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#102B60] focus:bg-white dark:focus:bg-slate-900 text-[#18243A] dark:text-slate-100"
            />
            {suiteSearch && (
              <button
                type="button"
                onClick={() => setSuiteSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
            {suiteSearch.trim() &&
              (searchResults.menus.length > 0 ||
                searchResults.submenus.length > 0 ||
                searchResults.clients.length > 0) && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2 z-40 text-xs space-y-2">
                  {searchResults.menus.length > 0 && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
                        Modules
                      </div>
                      {searchResults.menus.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            handleTriggerMenu(m.id);
                            setSuiteSearch('');
                          }}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                        >
                          <span style={{ color: suiteTheme.primary }}>{m.icon}</span>
                          <span className="truncate">{m.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.submenus.length > 0 && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
                        Forms &amp; Sub-Menus
                      </div>
                      {searchResults.submenus.map(({ parent, child }) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => {
                            handleTriggerMenu(child.targetMenuId, child.subAction, child.id);
                            setSuiteSearch('');
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {child.label}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">{parent.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.clients.length > 0 && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pb-1">
                        Clients / Entities
                      </div>
                      {searchResults.clients.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => {
                            onChangeClient(c.code);
                            setSuiteSearch('');
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {c.code} · {c.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">{c.pan || c.gstin}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Suite-Isolated Client Selector */}
            <div className="inline-flex items-center gap-1.5 min-h-[36px] bg-[#F4F7FC] dark:bg-slate-800 border border-[#DCE3EC] dark:border-slate-700 rounded-lg px-2.5 py-1">
              <Users className="w-3.5 h-3.5 shrink-0" style={{ color: suiteTheme.primary }} />
              <select
                value={clientOptions.some((c) => c.code === ui.client) ? ui.client : ''}
                onChange={(e) => onChangeClient(e.target.value)}
                className="bg-transparent text-xs font-semibold text-[#18243A] dark:text-slate-100 focus:outline-none max-w-[165px] sm:max-w-[195px]"
                title={`Active ${suiteTitle} client filter`}
                aria-label={`Select active ${suiteTitle} client`}
              >
                <option value="">{clientAllLabel}</option>
                {clientOptions.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name || c.pan}
                  </option>
                ))}
              </select>
            </div>

            {/* Governing Act Mode Toggle */}
            <div className="inline-flex rounded-lg border border-[#DCE3EC] dark:border-slate-700 overflow-hidden bg-[#F4F7FC] dark:bg-slate-800 min-h-[36px]">
              <button
                type="button"
                onClick={() => {
                  onToggleYearMode('fy');
                  if (parseInt(ui.fy, 10) >= 2026) onChangeFY('2025-26');
                }}
                className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap transition ${
                  !act2025
                    ? 'bg-[#102B60] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                FY (1961-Act)
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleYearMode('ty');
                  if (ui.ty === 'N/A' || parseInt(ui.ty, 10) < 2026) onChangeTY('2026-27');
                }}
                className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap transition ${
                  act2025
                    ? 'bg-[#16835B] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                TY (2025-Act)
              </button>
            </div>

            {/* Year Picker */}
            {activeMode === 'ty' ? (
              <select
                value={ui.ty}
                onChange={(e) => onChangeTY(e.target.value)}
                aria-label="Select Tax Year"
                className="min-h-[36px] bg-[#F4F7FC] dark:bg-slate-800 border border-[#DCE3EC] dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-[#18243A] dark:text-slate-100"
              >
                {TYS.filter((t) => t !== 'N/A').map((t) => (
                  <option key={t} value={t}>
                    TY {t}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={ui.fy}
                onChange={(e) => onChangeFY(e.target.value)}
                aria-label="Select Financial Year"
                className="min-h-[36px] bg-[#F4F7FC] dark:bg-slate-800 border border-[#DCE3EC] dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-[#18243A] dark:text-slate-100"
              >
                {FYS.map((f) => (
                  <option key={f} value={f}>
                    FY {f} (AY {ayOf(f)})
                  </option>
                ))}
              </select>
            )}

            {/* Global Government Portal Access Vault Button */}
            {onOpenPortalManager && (
              <button
                type="button"
                onClick={onOpenPortalManager}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-[#102B60] dark:text-slate-100 cursor-pointer whitespace-nowrap"
                title="Open Government Portal Login & Client Credential Vault"
              >
                <Globe className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                <span>Portals</span>
              </button>
            )}

            {onOpenClientMaster && (
              <button
                type="button"
                onClick={onOpenClientMaster}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-[#102B60] dark:text-slate-100 cursor-pointer whitespace-nowrap"
                title="Open Centralized Client Master (Single Source of Truth)"
              >
                <Building2 className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                <span>Clients</span>
              </button>
            )}

            {onOpenDocRepository && (
              <button
                type="button"
                onClick={onOpenDocRepository}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-[#102B60] dark:text-slate-100 cursor-pointer whitespace-nowrap"
                title="Open Master Data & Document Repository (18 Standardized Folders)"
              >
                <FolderOpen className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                <span>Docs Repo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSharedDocsOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-[#102B60] dark:text-slate-100 cursor-pointer whitespace-nowrap"
              title={`View documents shared from Master Repository to ${suiteTitle} (${sharedSuiteDocsCount})`}
            >
              <Share2 className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
              <span>Shared Docs</span>
              <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-600 font-mono text-[10px] tabular-nums">
                {sharedSuiteDocsCount}
              </span>
            </button>

            {onOpenShortcutsHelp && (
              <button
                type="button"
                onClick={onOpenShortcutsHelp}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-[#102B60] dark:text-slate-100 cursor-pointer whitespace-nowrap"
                title="View Keyboard Shortcuts Guide (Ctrl+/ or ? or F1)"
              >
                <Keyboard className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                <span className="hidden 2xl:inline">Shortcuts</span>
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-900 border border-[#DCE3EC] dark:border-slate-600 font-mono text-[10px]">
                  ?
                </kbd>
              </button>
            )}

            {/* Right Contextual Inspector Toggle */}
            <button
              type="button"
              onClick={() => setContextRailOpen((v) => !v)}
              className="hidden xl:inline-flex min-h-[36px] items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-semibold text-[#18243A] dark:text-slate-200 cursor-pointer whitespace-nowrap"
              title="Toggle Right Contextual Information & Reminders Rail"
              aria-expanded={contextRailOpen}
            >
              {contextRailOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
              )}
              <span>Context</span>
            </button>
          </div>
        </div>

        {/* Universal Back Navigation Strip (Works across all Suites, Sub-Menus & Subfolders) */}
        <div className="no-print bg-[#F8FAFD] dark:bg-slate-900/90 border-b border-[#DCE3EC] dark:border-slate-800 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGoPreviousMenu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#EEF3FB] dark:hover:bg-slate-700 text-[#102B60] dark:text-slate-100 font-bold cursor-pointer transition-colors shadow-2xs"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#174EA6] dark:text-[#D6B56D]" />
              <span>
                {activeSubBack
                  ? `Back to ${activeSubBack.label}`
                  : previousMenuEntry
                  ? `Back to Previous Menu (${previousMenuEntry.label})`
                  : 'Back to Previous Menu'}
              </span>
            </button>
            <button
              type="button"
              onClick={onBackToWelcome}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102B60] hover:bg-[#091A38] border border-[#D6B56D]/50 text-white font-bold cursor-pointer transition-colors shadow-2xs"
            >
              <Home className="w-3.5 h-3.5 text-[#D6B56D]" />
              <span>Back to Main Menu</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold">Main Menu</span>
            <ChevronRight className="w-3 h-3" />
            <span className="font-bold text-[#18243A] dark:text-slate-200">{suiteTitle}</span>
            <ChevronRight className="w-3 h-3" />
            <span className="font-bold" style={{ color: suiteTheme.primary }}>
              {activeMenuLabel}
            </span>
            {activeSubBack && (
              <>
                <ChevronRight className="w-3 h-3" />
                <span className="font-semibold text-[#963D59] dark:text-[#F3E6C5]">
                  Subfolder / Detail Active
                </span>
              </>
            )}
          </div>
        </div>

        {/* Workspace Canvas + Optional Right Contextual Panel */}
        <div className="flex-1 flex min-w-0">
          <main className="no-print flex-1 min-w-0 p-4 sm:p-6 space-y-5 aura-stage">
            {/* Bespoke Suite Dashboard Hero Showcase — Yottaverse 3D Luminous Pedestal + Preserved Original CA Logo & Gold Monogram */}
            <section
              {...getAuraCardProps(1.8, -2, 1.002)}
              className="aura-suite-card relative rounded-2xl overflow-hidden text-white shadow-xl border"
              style={{
                background: `linear-gradient(135deg, #050C1F 0%, ${suiteTheme.heroFrom} 58%, ${suiteTheme.heroTo} 100%)`,
                borderColor: glowSpec.borderGlow,
              }}
            >
              {/* Luminous Suite-Matched Radial Aura */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-95"
                style={{ background: glowSpec.radialBg }}
              />
              {/* Subtle Gold Arc Highlight */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full border border-[#D6B56D]/20"
              />

              <div className="aura-card-content relative z-10 grid grid-cols-1 lg:grid-cols-12">
                {/* Left Showcase: 3D Suite Pedestal + Preserved CA Emblem + Suite Identity */}
                <div className="lg:col-span-7 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 border-b lg:border-b-0 lg:border-r border-white/15">
                  <div className="flex items-center gap-3 shrink-0">
                    <div
                      className="relative rounded-2xl bg-[#050D22]/80 border p-2 flex items-center justify-center shadow-inner"
                      style={{ borderColor: glowSpec.borderGlow }}
                    >
                      <SuitePedestalEmblem
                        suiteId={suite}
                        subTab={activeMenuId}
                        size="lg"
                        showPedestal
                        showMonogramTag
                      />
                    </div>
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white p-1.5 border-2 border-[#D6B56D]/90 shadow-lg shrink-0 flex items-center justify-center overflow-hidden">
                      <img
                        src={firm.logo || CA_LOGO_PRIMARY_PATH}
                        alt={firm.name || 'CA Practice Emblem'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain object-center rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-widest">
                      <span
                        className="px-2 py-0.5 rounded bg-black/35 border"
                        style={{
                          color: glowSpec.badgeTextHex,
                          borderColor: glowSpec.borderGlow,
                        }}
                      >
                        {glowSpec.domainTag}
                      </span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {governingAct.yearLabel}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                          governingAct.frameworkFlag === '2025-Act'
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                            : 'bg-[#D6B56D]/20 text-[#F3E6C5] border border-[#D6B56D]/40'
                        }`}
                      >
                        {governingAct.frameworkFlag}
                      </span>
                    </div>

                    <div
                      className="text-[11px] font-extrabold uppercase tracking-wider truncate"
                      style={{ color: glowSpec.badgeTextHex }}
                    >
                      {glowSpec.commandCentreTitle}
                    </div>

                    <h2 className="text-lg sm:text-xl font-black text-white leading-tight truncate">
                      {suiteTitle} — {activeMenuLabel}
                    </h2>

                    <p className="text-xs text-blue-100/85 leading-relaxed line-clamp-2">
                      {activeMenuItem?.description || suiteSubtitle}
                      {activeClientProfile
                        ? ` · Active Client: ${activeClientProfile.name} (${activeClientProfile.code})`
                        : ` · Scope: All ${clientOptions.length} Entities`}
                    </p>
                  </div>
                </div>

                {/* Right Obsidian Glass Telemetry: Governing Legislation + Live Practice Clock */}
                <div className="lg:col-span-5 bg-[#050C1F]/60 backdrop-blur-md p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#D6B56D]">
                        {firm.name || 'TAXMASTER PRO PRACTICE HUB'}
                      </div>
                      <div className="font-extrabold text-white truncate mt-0.5">
                        {governingAct.actTitle}
                      </div>
                      <div className="font-semibold truncate" style={{ color: glowSpec.badgeTextHex }}>
                        {governingAct.rulesTitle}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-[10.5px] text-blue-100/85 shrink-0 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5">
                      <div>{suiteDueDates.length} due dates</div>
                      <div className="font-bold mt-0.5" style={{ color: glowSpec.badgeTextHex }}>
                        {suiteTasks.length} open tasks
                      </div>
                    </div>
                  </div>

                  <DigitalClock
                    variant="blue"
                    timeZone={(firm as { timezone?: string } | undefined)?.timezone}
                    className="!py-2 !px-3"
                  />
                </div>
              </div>
            </section>

            {/* Suite-Matched Yottaverse Quick-Module Launcher Strip */}
            {frequentItems.length > 0 && (
              <section
                aria-label={`${suiteTitle} Priority Modules`}
                className="no-print grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
              >
                {frequentItems.map((item) => {
                  const isActive = item.id === activeMenuId;
                  return (
                    <button
                      key={`hero-mod-${item.id}`}
                      type="button"
                      onClick={() => handleTriggerMenu(item.id)}
                      style={{
                        borderColor: isActive ? glowSpec.accentHex : glowSpec.borderGlow,
                        background: isActive
                          ? `linear-gradient(155deg, #07122B 0%, ${suiteTheme.heroFrom} 100%)`
                          : 'linear-gradient(155deg, #060D21 0%, #091734 100%)',
                      }}
                      className="group relative rounded-xl border p-3.5 text-left text-white overflow-hidden transition-all duration-150 hover:-translate-y-0.5 shadow-sm hover:shadow-lg cursor-pointer flex flex-col justify-between gap-2.5"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-60 group-hover:opacity-90 transition-opacity"
                        style={{ background: glowSpec.radialBg }}
                      />
                      <div className="relative z-10 flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded-lg flex items-center justify-center bg-black/35 border shrink-0"
                            style={{
                              borderColor: glowSpec.borderGlow,
                              color: glowSpec.badgeTextHex,
                            }}
                          >
                            {item.icon}
                          </span>
                          <span
                            className="text-[9.5px] font-extrabold uppercase tracking-widest truncate"
                            style={{ color: glowSpec.badgeTextHex }}
                          >
                            {isActive ? 'ACTIVE WORKSPACE' : 'SUITE MODULE'}
                          </span>
                        </div>
                        {item.badge !== undefined && item.badge !== 0 && item.badge !== '' && (
                          <span
                            className="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-black/40 border shrink-0"
                            style={{
                              borderColor: glowSpec.borderGlow,
                              color: glowSpec.badgeTextHex,
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>

                      <div className="relative z-10 min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">
                          {item.label}
                        </div>
                        <p className="text-[11px] text-blue-100/75 line-clamp-1 mt-0.5">
                          {item.description}
                        </p>
                      </div>

                      <div className="relative z-10 pt-2 border-t border-white/10 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest">
                        <span style={{ color: isActive ? '#FDE68A' : glowSpec.badgeTextHex }}>
                          {isActive ? 'OPEN NOW' : 'LAUNCH MODULE'}
                        </span>
                        <ArrowRight
                          className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                          style={{ color: isActive ? '#FDE68A' : glowSpec.badgeTextHex }}
                        />
                      </div>
                    </button>
                  );
                })}
              </section>
            )}

            {isReadOnlyMode && (
              <div className="no-print flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                <Eye className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Read-Only Access Mode — Editing and record creation are disabled by Practice Governance for your role.
                </span>
              </div>
            )}

            {/* Active Suite Module Content */}
            <SuiteBackContext.Provider value={suiteBackContextValue}>
              <div className="aura-stage">{children}</div>
            </SuiteBackContext.Provider>
          </main>

          {contextRailOpen && (
            <aside className="no-print hidden xl:flex flex-col w-72 shrink-0 bg-white dark:bg-slate-900 border-l border-[#DCE3EC] dark:border-slate-800 p-4 space-y-5 text-xs">
              {/* Statutory Governing Act Summary */}
              <div className="space-y-1.5 pb-4 border-b border-[#DCE3EC] dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Scale className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                  <span>Governing Legislation</span>
                </div>
                <div className="font-extrabold text-sm" style={{ color: suiteTheme.primary }}>
                  {governingAct.actTitle} ({governingAct.frameworkFlag})
                </div>
                <div className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                  {governingAct.yearLabel} · {governingAct.rulesTitle}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed pt-1">
                  {governingAct.legalBasis}
                </p>
              </div>

              {/* Active Client Identity */}
              <div className="space-y-1.5 pb-4 border-b border-[#DCE3EC] dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Building2 className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                  <span>Active Client Context</span>
                </div>
                {activeClientProfile ? (
                  <div className="space-y-1 text-[11px]">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {activeClientProfile.name}
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">
                      Code:{' '}
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {activeClientProfile.code}
                      </span>
                      {' · '}
                      {activeClientProfile.constitution || activeClientProfile.category}
                    </div>
                    <div className="grid grid-cols-1 gap-0.5 pt-1 font-mono text-[10.5px] text-slate-700 dark:text-slate-300">
                      <div>PAN: {activeClientProfile.pan || '—'}</div>
                      {activeClientProfile.tan && <div>TAN: {activeClientProfile.tan}</div>}
                      {activeClientProfile.gstin && <div>GSTIN: {activeClientProfile.gstin}</div>}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    All {clientOptions.length} {suiteTitle} clients in scope. Select a client from the filter bar above to isolate schedules.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSharedDocsMode('shared');
                    setSharedDocsOpen(true);
                  }}
                  className="mt-2 w-full px-2.5 py-1.5 rounded-lg border border-[#DCE3EC] dark:border-slate-700 bg-[#F4F7FC] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-bold text-[#102B60] dark:text-slate-100 flex items-center justify-between cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5" style={{ color: suiteTheme.primary }} />
                    <span>Shared Suite Docs</span>
                  </span>
                  <span className="font-mono tabular-nums">{sharedSuiteDocsCount}</span>
                </button>
                {onMutateState && !isReadOnlyMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setSharedDocsMode('upload');
                      setSharedDocsOpen(true);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Upload / Scan Doc Here</span>
                  </button>
                )}
              </div>

              {/* Suite Due Dates */}
              <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <CalendarClock className="w-3.5 h-3.5 text-[#c99a2e]" />
                  <span>Upcoming Due Dates</span>
                </div>
                {suiteDueDates.length === 0 ? (
                  <div className="text-[11px] text-slate-500">No upcoming statutory dates for FY {ui.fy}.</div>
                ) : (
                  <div className="space-y-2">
                    {suiteDueDates.map((d) => {
                      const eff = getEffectiveCalendarDate(d);
                      const isPast = eff < today;
                      return (
                        <div key={d.id} className="flex items-start justify-between gap-2 text-[11px]">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {d.returnType} · {d.quarterOrPeriod}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {d.clientApplicability || d.notificationRef || d.suite}
                            </div>
                          </div>
                          <span
                            className={`font-mono text-[10.5px] font-bold tabular-nums shrink-0 ${
                              isPast ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {fmtD(eff)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Active Task Reminders */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Bell className="w-3.5 h-3.5 text-[#c99a2e]" />
                  <span>Task Reminders</span>
                </div>
                {suiteTasks.length === 0 ? (
                  <div className="text-[11px] text-slate-500">All compliance reminders cleared.</div>
                ) : (
                  <div className="space-y-2">
                    {suiteTasks.map((t) => (
                      <div
                        key={t.id}
                        className="text-[11px] p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      >
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {t.title}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {t.code} · Due {fmtD(t.dueDate)} · {t.priority}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>

      <SuiteSharedDocsModal
        open={sharedDocsOpen}
        onClose={() => setSharedDocsOpen(false)}
        suiteId={suite}
        suiteTitle={suiteTitle}
        state={state}
        currentUser={currentUser}
        activeClientCode={ui.client}
        onChangeClient={onChangeClient}
        onOpenDocRepository={onOpenDocRepository}
        onMutateState={onMutateState}
        initialMode={sharedDocsMode}
      />
    </div>
  );
};
