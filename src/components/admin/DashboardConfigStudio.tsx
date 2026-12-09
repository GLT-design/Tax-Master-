import React, { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  DashboardCardSize,
  DashboardItemPermissionState,
  DashboardLayoutPreset,
  DashboardSectionId,
  DashboardTemplateRecord,
  ManagedSuiteId,
  SuiteId,
  UserDashboardConfig,
  UserDesignationKey,
} from '../../types';
import { SUITE_REGISTRY, isUserAuthorizedForSuite } from '../../config/suiteRegistry';
import {
  DEFAULT_DASHBOARD_TEMPLATES,
  DEFAULT_SECTION_ORDER,
  DESIGNATION_DASHBOARD_MATRIX,
  DESIGNATION_LIST,
  canActorManageTargetUser,
  computeDashboardDiff,
  createEmptySuiteAccess,
  createUserDashboardFromTemplate,
  getAllocatedSuiteIds,
  isAdminUser,
  isClientCodeAllowedForUser,
  resolveUserAccountStatus,
  resolveUserDashboardConfig,
  selectTemplateForUser,
} from '../../utils/accessGovernanceEngine';
import {
  applyDashboardTemplateApi,
  deleteDashboardTemplateApi,
  restoreUserDashboardApi,
  saveDashboardTemplateApi,
  saveUserDashboardApi,
} from '../../utils/sync';
import { MainWelcomeScreen } from '../MainWelcomeScreen';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CopyPlus,
  Eye,
  GitCompare,
  History,
  LayoutTemplate,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

interface DashboardConfigStudioProps {
  state: AppState;
  currentUser: AppUser | null;
  selectedUserId?: string;
  onSelectUserId?: (userId: string) => void;
  onUpdateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const SECTION_LABELS: Record<DashboardSectionId, { label: string; description: string }> = {
  hero: { label: 'Executive Welcome Hero & Regime Split', description: 'Brand header, active FY/TY switch, operator scope & live clock' },
  kpis: { label: 'Compliance KPI Row (4 Cards)', description: 'Compliance rate, active clients, overdue actions & vault sync KPIs' },
  spotlights: { label: 'Client Master & Document Repo Spotlights', description: 'Quick cards for Client Master and 18-subfolder Repository' },
  quickShortcuts: { label: 'Frequently Used Practitioner Modules', description: 'Deep links to frequently opened suite tabs' },
  widgets: { label: 'Operational Widgets & Deadlines', description: 'Statutory deadline countdowns, workload & recent activity' },
  suitesGrid: { label: 'Allocated Application Suites Grid', description: 'Strictly allocated suite cards only (unallocated suites stay hidden)' },
  notifications: { label: 'Client Assistance & Support Footer', description: 'Internal client support request & remote assistance block' },
};

const PERMISSION_STATES: DashboardItemPermissionState[] = [
  'Interactive',
  'Read-Only',
  'Visible',
  'Hidden',
  'Restricted',
];

const CARD_SIZES: Array<{ value: DashboardCardSize; label: string }> = [
  { value: 'sm', label: 'Standard (1x)' },
  { value: 'md', label: 'Balanced (1x)' },
  { value: 'lg', label: 'Wide Feature (2x)' },
];

export const DashboardConfigStudio: React.FC<DashboardConfigStudioProps> = ({
  state,
  currentUser,
  selectedUserId,
  onSelectUserId,
  onUpdateState,
  onNotify,
}) => {
  const users = state.appUsers || [];
  const templates: DashboardTemplateRecord[] = useMemo(
    () =>
      state.dashboardTemplates && state.dashboardTemplates.length > 0
        ? state.dashboardTemplates
        : DEFAULT_DASHBOARD_TEMPLATES,
    [state.dashboardTemplates]
  );

  const [internalUserId, setInternalUserId] = useState<string>(() => {
    return selectedUserId || users[0]?.id || '';
  });

  const activeUserId = selectedUserId || internalUserId || users[0]?.id || '';
  const setActiveUserId = (uidVal: string) => {
    setInternalUserId(uidVal);
    onSelectUserId?.(uidVal);
  };

  const targetUser = useMemo(
    () => users.find((u) => u.id === activeUserId) || users[0] || null,
    [users, activeUserId]
  );

  const managePermission = useMemo(
    () =>
      canActorManageTargetUser({
        actor: currentUser,
        target: targetUser,
        allUsers: users,
        actionType: 'edit',
      }),
    [currentUser, targetUser, users]
  );

  const publishedConfig = useMemo(
    () => resolveUserDashboardConfig(targetUser, state),
    [targetUser, state]
  );

  const [draftConfig, setDraftConfig] = useState<UserDashboardConfig>(() => publishedConfig);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    publishedConfig.templateId || templates[0]?.id || ''
  );
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateDesc, setNewTemplateDesc] = useState('');
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [previewRoleMode, setPreviewRoleMode] = useState<'user' | UserDesignationKey>('user');
  const [showGovernanceSandbox, setShowGovernanceSandbox] = useState(false);
  const [sandboxSuiteId, setSandboxSuiteId] = useState<ManagedSuiteId>(
    () => getAllocatedSuiteIds(targetUser)[0] || 'accounting'
  );
  const [sandboxClientCode, setSandboxClientCode] = useState<string>(
    () => (state.clients || [])[0]?.code || ''
  );
  const [showDiffDrawer, setShowDiffDrawer] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [changeSummary, setChangeSummary] = useState('');

  useEffect(() => {
    setDraftConfig(publishedConfig);
    setSelectedTemplateId(publishedConfig.templateId || templates[0]?.id || '');
    setChangeSummary('');
    setSandboxSuiteId(getAllocatedSuiteIds(targetUser)[0] || 'accounting');
  }, [publishedConfig, targetUser?.id]);

  const allocatedSuites = useMemo(() => new Set(getAllocatedSuiteIds(targetUser)), [targetUser]);

  const userVersions = useMemo(
    () =>
      (state.dashboardConfigVersions || [])
        .filter((v) => v.userId === targetUser?.id)
        .sort((a, b) => b.version - a.version),
    [state.dashboardConfigVersions, targetUser?.id]
  );

  const liveDiffs = useMemo(
    () => computeDashboardDiff(publishedConfig, draftConfig),
    [publishedConfig, draftConfig]
  );

  if (!isAdminUser(currentUser)) {
    return (
      <div className="rounded-xl bg-rose-50 border border-rose-200 p-6 text-xs text-rose-900">
        Administrator clearance is required to configure individual user dashboards.
      </div>
    );
  }

  if (!targetUser) {
    return (
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-6 text-xs text-slate-600">
        No operator accounts found. Create an operator in the User Governance Directory first.
      </div>
    );
  }

  const moveSection = (secId: DashboardSectionId, dir: -1 | 1) => {
    setDraftConfig((prev) => {
      const order = [...(prev.sectionOrder || DEFAULT_SECTION_ORDER)];
      const idx = order.indexOf(secId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= order.length) return prev;
      const copy = [...order];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return { ...prev, sectionOrder: copy, layoutPreset: 'custom' };
    });
  };

  const moveCard = (suiteId: ManagedSuiteId, dir: -1 | 1) => {
    setDraftConfig((prev) => {
      const sorted = [...prev.cards].sort((a, b) => a.order - b.order);
      const allocCards = sorted.filter((c) => allocatedSuites.has(c.suiteId));
      const hiddenCards = sorted.filter((c) => !allocatedSuites.has(c.suiteId));
      const idx = allocCards.findIndex((c) => c.suiteId === suiteId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= allocCards.length) return prev;
      const [moved] = allocCards.splice(idx, 1);
      allocCards.splice(nextIdx, 0, moved);
      const merged = [...allocCards, ...hiddenCards].map((c, i) => ({ ...c, order: i }));
      return { ...prev, cards: merged, layoutPreset: 'custom' };
    });
  };

  const handleSaveDashboard = async (publish: boolean) => {
    if (!managePermission.allowed) {
      onNotify(managePermission.reason || 'Permission denied.', 'warning');
      return;
    }
    setBusyAction(publish ? 'publish' : 'draft');
    try {
      const res = await saveUserDashboardApi({
        userId: targetUser.id,
        config: draftConfig,
        publish,
        changeSummary:
          changeSummary.trim() ||
          `${publish ? 'Published' : 'Saved Draft'} personalized dashboard for ${targetUser.name}`,
      });
      if (!res.success || !res.dashboardConfig) {
        onNotify(res.error || 'Failed to save user dashboard configuration.', 'error');
        return;
      }
      onUpdateState((prev) => ({
        ...prev,
        appUsers: (prev.appUsers || []).map((u) =>
          u.id === targetUser.id
            ? {
                ...u,
                dashboardConfigId: res.dashboardConfig!.configId,
                dashboardConfigVersion: res.dashboardConfig!.version,
                defaultLandingSuite: res.dashboardConfig!.defaultLandingSuite || u.defaultLandingSuite,
                designationTemplate: res.dashboardConfig!.designationTemplate || u.designationTemplate,
                authVersion: (u.authVersion || 1) + 1,
              }
            : u
        ),
        dashboardConfigs: {
          ...(prev.dashboardConfigs || {}),
          [targetUser.id]: res.dashboardConfig!,
        },
        dashboardConfigVersions: res.versionSnapshot
          ? [res.versionSnapshot, ...(prev.dashboardConfigVersions || [])].slice(0, 120)
          : prev.dashboardConfigVersions,
        governanceAuditLogs: res.auditEntry
          ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
          : prev.governanceAuditLogs,
      }));
      setDraftConfig(res.dashboardConfig);
      onNotify(
        publish
          ? `Published v${res.dashboardConfig.version} dashboard strictly for ${targetUser.name}.`
          : `Saved draft dashboard v${res.dashboardConfig.version} for ${targetUser.name}.`,
        'success'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyTemplate = async () => {
    if (!managePermission.allowed || !selectedTemplateId) return;
    setBusyAction('apply_tpl');
    try {
      const res = await applyDashboardTemplateApi(targetUser.id, selectedTemplateId);
      if (!res.success || !res.dashboardConfig) {
        onNotify(res.error || 'Unable to apply template.', 'error');
        return;
      }
      onUpdateState((prev) => ({
        ...prev,
        appUsers: (prev.appUsers || []).map((u) =>
          u.id === targetUser.id
            ? {
                ...u,
                dashboardConfigId: res.dashboardConfig!.configId,
                dashboardConfigVersion: res.dashboardConfig!.version,
                authVersion: (u.authVersion || 1) + 1,
              }
            : u
        ),
        dashboardConfigs: {
          ...(prev.dashboardConfigs || {}),
          [targetUser.id]: res.dashboardConfig!,
        },
        dashboardConfigVersions: res.versionSnapshot
          ? [res.versionSnapshot, ...(prev.dashboardConfigVersions || [])].slice(0, 120)
          : prev.dashboardConfigVersions,
        governanceAuditLogs: res.auditEntry
          ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
          : prev.governanceAuditLogs,
      }));
      setDraftConfig(res.dashboardConfig);
      onNotify(
        `Applied template strictly to ${targetUser.name}'s independent workspace copy.`,
        'success'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAsNewTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTemplateName.trim()) return;
    setBusyAction('save_tpl');
    try {
      const now = new Date().toISOString();
      const tpl: DashboardTemplateRecord = {
        id: `tpl-custom-${Date.now().toString(36)}`,
        name: newTemplateName.trim(),
        roleCategory:
          targetUser.role === 'Super Admin' ||
          targetUser.role === 'Admin' ||
          targetUser.role === 'Manager' ||
          targetUser.role === 'Team Leader' ||
          targetUser.role === 'Articles'
            ? targetUser.role
            : 'Articles',
        description: newTemplateDesc.trim() || `Saved from ${targetUser.name}'s dashboard layout`,
        isSystemDefault: false,
        layoutPreset: draftConfig.layoutPreset,
        sectionVisibility: { ...draftConfig.sectionVisibility },
        sectionOrder: [...draftConfig.sectionOrder],
        defaultSuiteAccess: { ...targetUser.suiteAccess },
        cards: draftConfig.cards.map((c) => ({ ...c })),
        widgets: draftConfig.widgets.map((w) => ({ ...w })),
        shortcuts: draftConfig.shortcuts.map((s) => ({ ...s })),
        summaryPreferences: { ...draftConfig.summaryPreferences },
        notificationScope: draftConfig.notificationScope,
        createdAt: now,
        updatedAt: now,
        createdBy: currentUser?.name || 'Administrator',
      };
      const res = await saveDashboardTemplateApi(tpl);
      if (!res.success || !res.templates) {
        onNotify(res.error || 'Failed to save reusable template.', 'error');
        return;
      }
      onUpdateState((prev) => ({
        ...prev,
        dashboardTemplates: res.templates,
        governanceAuditLogs: res.auditEntry
          ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
          : prev.governanceAuditLogs,
      }));
      setSelectedTemplateId(tpl.id);
      setShowTemplateModal(false);
      setNewTemplateName('');
      setNewTemplateDesc('');
      onNotify(`Saved reusable template "${tpl.name}". Existing users remain untouched.`, 'success');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    setBusyAction(`del_${templateId}`);
    try {
      const res = await deleteDashboardTemplateApi(templateId);
      if (!res.success || !res.templates) {
        onNotify(res.error || 'Failed to delete template.', 'error');
        return;
      }
      onUpdateState((prev) => ({
        ...prev,
        dashboardTemplates: res.templates,
        governanceAuditLogs: res.auditEntry
          ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
          : prev.governanceAuditLogs,
      }));
      onNotify('Custom dashboard template deleted.', 'info');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!managePermission.allowed) return;
    setBusyAction(`restore_${versionId}`);
    try {
      const res = await restoreUserDashboardApi(targetUser.id, versionId);
      if (!res.success || !res.dashboardConfig) {
        onNotify(res.error || 'Failed to restore dashboard snapshot.', 'error');
        return;
      }
      onUpdateState((prev) => ({
        ...prev,
        appUsers: (prev.appUsers || []).map((u) =>
          u.id === targetUser.id
            ? {
                ...u,
                dashboardConfigVersion: res.dashboardConfig!.version,
                authVersion: (u.authVersion || 1) + 1,
              }
            : u
        ),
        dashboardConfigs: {
          ...(prev.dashboardConfigs || {}),
          [targetUser.id]: res.dashboardConfig!,
        },
        dashboardConfigVersions: res.versionSnapshot
          ? [res.versionSnapshot, ...(prev.dashboardConfigVersions || [])].slice(0, 120)
          : prev.dashboardConfigVersions,
        governanceAuditLogs: res.auditEntry
          ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
          : prev.governanceAuditLogs,
      }));
      setDraftConfig(res.dashboardConfig);
      onNotify(
        `Safely restored dashboard v${res.dashboardConfig.version} intersected with currently allocated suites.`,
        'success'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const allocatedCards = [...draftConfig.cards]
    .filter((c) => allocatedSuites.has(c.suiteId))
    .sort((a, b) => a.order - b.order);
  const unallocatedSuites = SUITE_REGISTRY.filter((s) => !allocatedSuites.has(s.id));

  return (
    <div className="space-y-5 text-xs">
      {/* Top User Target & Action Header */}
      <div className="rounded-xl bg-white border border-[#0f2145]/20 shadow-xs overflow-hidden">
        <div className="bg-[#0f2145] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#f5d061]">
              INDIVIDUAL DASHBOARD GOVERNANCE STUDIO · INDEPENDENT PER-USER STORAGE
            </div>
            <h3 className="text-sm sm:text-base font-extrabold">
              Configure Personalized Welcome Dashboard for Any User
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGovernanceSandbox(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Test Governance &amp; Layout
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewRoleMode('user');
                setShowLivePreview(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" /> Live User Preview
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewRoleMode(targetUser.designationTemplate || 'super_admin');
                setShowLivePreview(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-[#D6B56D]/50 font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f5d061]" /> Preview All 14 Roles
            </button>
            <button
              type="button"
              onClick={() => setShowDiffDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitCompare className="w-3.5 h-3.5 text-[#f5d061]" /> Diff ({liveDiffs.length})
            </button>
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end bg-slate-50/70">
          <label className="lg:col-span-4 flex flex-col gap-1">
            <span className="font-bold text-[#0f2145]">Select Operator Account *</span>
            <select
              value={targetUser.id}
              onChange={(e) => setActiveUserId(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 bg-white font-bold text-[#0f2145]"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} (@{u.username || u.email.split('@')[0]}) — {u.role} [{resolveUserAccountStatus(u)}]
                </option>
              ))}
            </select>
          </label>

          <div className="lg:col-span-5 flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[200px] flex flex-col gap-1">
              <span className="font-bold text-slate-700">Apply Role Starter Template (Clones to User Only)</span>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                disabled={!managePermission.allowed}
                className="border border-slate-300 rounded-lg px-3 py-2 bg-white font-semibold"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.roleCategory}){t.isSystemDefault ? ' [System]' : ' [Custom]'}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!managePermission.allowed || Boolean(busyAction)}
              onClick={handleApplyTemplate}
              className="px-3 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold cursor-pointer disabled:opacity-45 whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-[#f5d061]" />
              Apply to User
            </button>
          </div>

          <div className="lg:col-span-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowTemplateModal(true)}
              className="px-3 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[#0f2145] font-bold cursor-pointer inline-flex items-center gap-1.5"
            >
              <CopyPlus className="w-3.5 h-3.5 text-[#881337]" />
              Save as Template
            </button>
            {(() => {
              const selTpl = templates.find((t) => t.id === selectedTemplateId);
              if (selTpl && !selTpl.isSystemDefault) {
                return (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleDeleteTemplate(selTpl.id)}
                    title="Delete custom template"
                    className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                );
              }
              return null;
            })()}
          </div>
        </div>

        {!managePermission.allowed && (
          <div className="px-4 py-2.5 bg-amber-50 border-t border-amber-200 text-amber-900 font-semibold flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>{managePermission.reason}</span>
          </div>
        )}
      </div>

      {/* Diff Drawer */}
      {showDiffDrawer && (
        <div className="rounded-xl bg-white border border-[#881337]/30 p-4 space-y-2 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-[#881337] uppercase tracking-wider text-[11px]">
              Unpublished Draft vs Live Published v{publishedConfig.version} ({liveDiffs.length} change(s))
            </span>
            <button type="button" onClick={() => setShowDiffDrawer(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          {liveDiffs.length === 0 ? (
            <div className="text-slate-500">Draft matches live published dashboard for {targetUser.name}.</div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {liveDiffs.map((d, i) => (
                <div key={i} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0f2145]">[{d.area}]</span> {d.item}
                  </div>
                  <div className="font-mono text-[11px]">
                    <span className="text-slate-500 line-through mr-2">{d.before}</span>
                    <span className="text-emerald-700 font-bold">{d.after}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main 2-Column Configuration Surface */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Sections, Summary Preferences & Widgets */}
        <div className="xl:col-span-5 space-y-5">
          {/* Layout Preset & Data Sensitivity Preferences */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
              Layout Preset &amp; Data Visibility Preferences
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Layout Preset</span>
                <select
                  value={draftConfig.layoutPreset}
                  disabled={!managePermission.allowed}
                  onChange={(e) =>
                    setDraftConfig((p) => ({ ...p, layoutPreset: e.target.value as DashboardLayoutPreset }))
                  }
                  className="border border-slate-300 rounded-lg p-2 font-bold"
                >
                  <option value="executive">Executive Overview</option>
                  <option value="compact">Compact Operational</option>
                  <option value="compliance_focus">Compliance Focus</option>
                  <option value="custom">Custom Layout</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">Notification Alert Scope</span>
                <select
                  value={draftConfig.notificationScope}
                  disabled={!managePermission.allowed}
                  onChange={(e) =>
                    setDraftConfig((p) => ({
                      ...p,
                      notificationScope: e.target.value as UserDashboardConfig['notificationScope'],
                    }))
                  }
                  className="border border-slate-300 rounded-lg p-2 font-bold"
                >
                  <option value="allocated_suites_only">Allocated Suites Only</option>
                  <option value="assigned_clients_only">Assigned Clients Only</option>
                  <option value="all_firm">All Firm Alerts</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold text-[#102B60]">Default Landing Dashboard on Sign-In</span>
                <select
                  value={draftConfig.defaultLandingSuite || targetUser.defaultLandingSuite || 'welcome'}
                  disabled={!managePermission.allowed}
                  onChange={(e) =>
                    setDraftConfig((p) => ({
                      ...p,
                      defaultLandingSuite: e.target.value as SuiteId,
                    }))
                  }
                  className="border border-slate-300 rounded-lg p-2 font-bold bg-white"
                >
                  <option value="welcome">Unified Executive Cockpit (/welcome)</option>
                  {SUITE_REGISTRY.filter((s) => allocatedSuites.has(s.id)).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortName} (/suite/{s.id})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {[
                { key: 'showFinancialFigures' as const, label: 'Show Financial / Turnover Figures' },
                { key: 'showClientCounts' as const, label: 'Show Client & Entity Counts' },
                { key: 'showAuditAlerts' as const, label: 'Show Statutory / Audit Alerts' },
                { key: 'showComplianceClock' as const, label: 'Show Practice Digital Clock' },
              ].map((pref) => (
                <label
                  key={pref.key}
                  className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer font-semibold"
                >
                  <input
                    type="checkbox"
                    disabled={!managePermission.allowed}
                    checked={Boolean(draftConfig.summaryPreferences[pref.key])}
                    onChange={(e) =>
                      setDraftConfig((p) => ({
                        ...p,
                        summaryPreferences: {
                          ...p.summaryPreferences,
                          [pref.key]: e.target.checked,
                        },
                      }))
                    }
                  />
                  <span>{pref.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Section Order & Visibility */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
              Welcome Dashboard Sections (Order &amp; Visibility)
            </div>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {(draftConfig.sectionOrder || DEFAULT_SECTION_ORDER).map((secId, idx, arr) => {
                const visible = draftConfig.sectionVisibility[secId] !== false;
                const meta = SECTION_LABELS[secId];
                return (
                  <div
                    key={secId}
                    className={`p-2.5 flex items-center justify-between gap-2 ${
                      visible ? 'bg-white' : 'bg-slate-50 opacity-70'
                    }`}
                  >
                    <label className="flex items-start gap-2 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        disabled={!managePermission.allowed}
                        checked={visible}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            layoutPreset: 'custom',
                            sectionVisibility: {
                              ...p.sectionVisibility,
                              [secId]: e.target.checked,
                            },
                          }))
                        }
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-[#0f2145] truncate">{meta?.label || secId}</div>
                        <div className="text-[10.5px] text-slate-500 truncate">{meta?.description}</div>
                      </div>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!managePermission.allowed || idx === 0}
                        onClick={() => moveSection(secId, -1)}
                        className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        title="Move Section Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!managePermission.allowed || idx === arr.length - 1}
                        onClick={() => moveSection(secId, 1)}
                        className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        title="Move Section Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* KPI Widgets Visibility */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
              Dashboard Widgets &amp; KPI Tiles
            </div>
            <div className="space-y-1.5">
              {draftConfig.widgets.map((w) => (
                <div
                  key={w.widgetId}
                  className="p-2 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                >
                  <label className="flex items-center gap-2 font-semibold cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      disabled={!managePermission.allowed}
                      checked={w.visible}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          widgets: p.widgets.map((x) =>
                            x.widgetId === w.widgetId
                              ? {
                                  ...x,
                                  visible: e.target.checked,
                                  permissionState: e.target.checked ? 'Interactive' : 'Hidden',
                                }
                              : x
                          ),
                        }))
                      }
                    />
                    <span className="truncate">{w.label}</span>
                  </label>
                  <select
                    value={w.permissionState}
                    disabled={!managePermission.allowed}
                    onChange={(e) => {
                      const val = e.target.value as DashboardItemPermissionState;
                      setDraftConfig((p) => ({
                        ...p,
                        widgets: p.widgets.map((x) =>
                          x.widgetId === w.widgetId
                            ? {
                                ...x,
                                permissionState: val,
                                visible: val !== 'Hidden' && val !== 'Restricted',
                              }
                            : x
                        ),
                      }));
                    }}
                    className="border border-slate-300 rounded px-2 py-1 bg-white text-[11px] font-bold"
                  >
                    {PERMISSION_STATES.map((ps) => (
                      <option key={ps} value={ps}>{ps}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Allocated Suite Cards, Shortcuts & Publish / Version History */}
        <div className="xl:col-span-7 space-y-5">
          {/* Allocated Suite Cards */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
                  Allocated Suite Cards ({allocatedCards.length} Allocated · {unallocatedSuites.length} Strictly Hidden)
                </div>
                <p className="text-[11px] text-slate-500">
                  Only suites explicitly allocated to {targetUser.name} appear below. Unallocated suites remain locked and invisible.
                </p>
              </div>
              <span className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10.5px] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Strict Zero-Leakage Enforced
              </span>
            </div>

            {allocatedCards.length === 0 ? (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                {targetUser.name} currently has 0 allocated suites. Allocate suites in User Governance Directory to configure suite cards.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {allocatedCards.map((card, idx) => {
                  const meta = SUITE_REGISTRY.find((s) => s.id === card.suiteId);
                  return (
                    <div key={card.suiteId} className="p-3 bg-white flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          disabled={!managePermission.allowed}
                          checked={card.visible}
                          onChange={(e) =>
                            setDraftConfig((p) => ({
                              ...p,
                              cards: p.cards.map((c) =>
                                c.suiteId === card.suiteId
                                  ? {
                                      ...c,
                                      visible: e.target.checked,
                                      permissionState: e.target.checked ? 'Interactive' : 'Hidden',
                                    }
                                  : c
                              ),
                            }))
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-[#0f2145] truncate">
                            {meta?.name || card.suiteId}
                          </div>
                          <input
                            type="text"
                            disabled={!managePermission.allowed}
                            value={card.customLabel || ''}
                            placeholder={`Optional custom card title (${meta?.shortName})`}
                            onChange={(e) =>
                              setDraftConfig((p) => ({
                                ...p,
                                cards: p.cards.map((c) =>
                                  c.suiteId === card.suiteId
                                    ? { ...c, customLabel: e.target.value }
                                    : c
                                ),
                              }))
                            }
                            className="mt-1 w-full max-w-xs border border-slate-200 rounded px-2 py-0.5 text-[11px]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          disabled={!managePermission.allowed}
                          value={card.size}
                          onChange={(e) =>
                            setDraftConfig((p) => ({
                              ...p,
                              cards: p.cards.map((c) =>
                                c.suiteId === card.suiteId
                                  ? { ...c, size: e.target.value as DashboardCardSize }
                                  : c
                              ),
                            }))
                          }
                          className="border border-slate-300 rounded px-2 py-1 text-[11px] font-semibold"
                        >
                          {CARD_SIZES.map((sz) => (
                            <option key={sz.value} value={sz.value}>{sz.label}</option>
                          ))}
                        </select>

                        <select
                          disabled={!managePermission.allowed}
                          value={card.permissionState}
                          onChange={(e) => {
                            const val = e.target.value as DashboardItemPermissionState;
                            setDraftConfig((p) => ({
                              ...p,
                              cards: p.cards.map((c) =>
                                c.suiteId === card.suiteId
                                  ? {
                                      ...c,
                                      permissionState: val,
                                      visible: val !== 'Hidden' && val !== 'Restricted',
                                    }
                                  : c
                              ),
                            }));
                          }}
                          className="border border-slate-300 rounded px-2 py-1 text-[11px] font-bold"
                        >
                          {PERMISSION_STATES.map((ps) => (
                            <option key={ps} value={ps}>{ps}</option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={!managePermission.allowed || idx === 0}
                          onClick={() => moveCard(card.suiteId, -1)}
                          className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!managePermission.allowed || idx === allocatedCards.length - 1}
                          onClick={() => moveCard(card.suiteId, 1)}
                          className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {unallocatedSuites.length > 0 && (
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
                <strong className="text-slate-700">Unallocated Suites (Locked &amp; Hidden): </strong>
                {unallocatedSuites.map((s) => s.shortName).join(' · ')}
              </div>
            )}
          </div>

          {/* Frequently Used Shortcuts */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5 shadow-xs">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
              Quick Module Shortcuts (Bound to Allocated Suites)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {draftConfig.shortcuts
                .filter((sc) => allocatedSuites.has(sc.suiteId))
                .map((sc) => (
                  <label
                    key={sc.shortcutId}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        disabled={!managePermission.allowed}
                        checked={sc.visible}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            shortcuts: p.shortcuts.map((s) =>
                              s.shortcutId === sc.shortcutId
                                ? {
                                    ...s,
                                    visible: e.target.checked,
                                    permissionState: e.target.checked ? 'Interactive' : 'Hidden',
                                  }
                                : s
                            ),
                          }))
                        }
                      />
                      <span className="font-bold text-slate-800 truncate">{sc.label}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 uppercase shrink-0">{sc.suiteId}</span>
                  </label>
                ))}
            </div>
          </div>

          {/* Publish & Version History */}
          <div className="rounded-xl bg-white border border-[#881337]/25 p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-[#881337] uppercase tracking-wider text-[11px]">
                  Publish Individual Dashboard &amp; Audit Snapshot
                </div>
                <div className="text-[11px] text-slate-500">
                  Live Published: v{publishedConfig.version} ({publishedConfig.status}) · Last updated{' '}
                  {new Date(publishedConfig.updatedAt).toLocaleString()}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!managePermission.allowed || Boolean(busyAction)}
                  onClick={() => void handleSaveDashboard(false)}
                  className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold cursor-pointer disabled:opacity-45"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={!managePermission.allowed || Boolean(busyAction)}
                  onClick={() => void handleSaveDashboard(true)}
                  className="px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-45 inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Save className="w-3.5 h-3.5 text-[#f5d061]" />
                  {busyAction === 'publish' ? 'Publishing...' : 'Publish to User'}
                </button>
              </div>
            </div>

            <input
              type="text"
              disabled={!managePermission.allowed}
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              placeholder="Optional governance change note (e.g., Restricted turnover KPI & activated Audit card)"
              className="w-full border border-slate-300 rounded-lg px-3 py-2"
            />

            {userVersions.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="font-bold text-[#0f2145] flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Version History for {targetUser.name} ({userVersions.length})
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {userVersions.map((ver) => (
                    <div key={ver.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">
                          v{ver.version} · {ver.status}{' '}
                          <span className="font-normal text-slate-500">by {ver.changedBy}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">{ver.changeSummary}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {new Date(ver.changedAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!managePermission.allowed || Boolean(busyAction)}
                        onClick={() => void handleRestoreVersion(ver.id)}
                        className="px-2.5 py-1 rounded bg-white hover:bg-[#0f2145] hover:text-white border border-slate-300 font-bold cursor-pointer inline-flex items-center gap-1 text-[11px]"
                      >
                        <RotateCcw className="w-3 h-3" /> Safe Restore
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Save As Reusable Template Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 border-t-4 border-t-[#0f2145] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <strong className="text-sm text-[#0f2145] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#d4af37]" /> Save Reusable Dashboard Template
              </strong>
              <button type="button" onClick={() => setShowTemplateModal(false)} className="cursor-pointer text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAsNewTemplate} className="p-4 space-y-3">
              <label className="flex flex-col gap-1">
                <span className="font-bold">Template Name *</span>
                <input
                  required
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="e.g. Senior Tax Associate Layout"
                  className="border border-slate-300 rounded-lg p-2"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-bold">Description</span>
                <textarea
                  rows={2}
                  value={newTemplateDesc}
                  onChange={(e) => setNewTemplateDesc(e.target.value)}
                  placeholder="Describe intended role & suite cards"
                  className="border border-slate-300 rounded-lg p-2"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowTemplateModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="px-4 py-1.5 rounded-lg bg-[#0f2145] text-white font-bold cursor-pointer"
                >
                  Save Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Faithful Live User / 14-Role Dashboard Preview Modal */}
      {showLivePreview && (() => {
        const previewSpec =
          previewRoleMode !== 'user'
            ? DESIGNATION_DASHBOARD_MATRIX[previewRoleMode]
            : null;
        const firstClientCode = (state.clients || [])[0]?.code ? [(state.clients || [])[0].code] : [];
        const previewEffectiveUser: AppUser = previewSpec
          ? {
              id: `preview-${previewSpec.key}`,
              name: `${previewSpec.label} (Simulated Preview)`,
              username: previewSpec.key,
              email: `${previewSpec.key}@preview.local`,
              role: previewSpec.baseRole,
              roleCategory: previewSpec.roleCategory,
              designation: previewSpec.label,
              designationTemplate: previewSpec.key,
              defaultLandingSuite: previewSpec.defaultLandingSuite,
              documentAccessLevel: previewSpec.docAccessLevel,
              assignedModules: previewSpec.defaultModules,
              active: true,
              canLogin: true,
              accountStatus: 'Active',
              suiteAccess: { ...createEmptySuiteAccess(), ...previewSpec.defaultSuiteAccess },
              clientAllocation:
                previewSpec.key === 'super_admin' ||
                previewSpec.key === 'admin' ||
                previewSpec.key === 'partner_ca' ||
                previewSpec.key === 'practice_manager'
                  ? { mode: 'all', clientCodes: [], clientGroupIds: [], departments: [], includeNewClientsInScope: true }
                  : { mode: 'selected', clientCodes: firstClientCode, clientGroupIds: [], departments: [], includeNewClientsInScope: false },
              allowedClientCodes:
                previewSpec.key === 'super_admin' ||
                previewSpec.key === 'admin' ||
                previewSpec.key === 'partner_ca' ||
                previewSpec.key === 'practice_manager'
                  ? []
                  : firstClientCode,
              lastLoginAt: new Date().toISOString(),
            }
          : targetUser;
        const previewCfg: UserDashboardConfig = previewSpec
          ? createUserDashboardFromTemplate(
              previewEffectiveUser,
              selectTemplateForUser(previewEffectiveUser, templates),
              'Admin Preview'
            )
          : draftConfig;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
            <div className="bg-[#f4f7fc] rounded-2xl max-w-[1440px] w-full max-h-[92vh] overflow-hidden flex flex-col border border-slate-200 border-t-4 border-t-[#d4af37] shadow-2xl">
              <div className="px-5 py-3 bg-[#0f2145] text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#f5d061]" />
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider">
                      LIVE ADMIN PREVIEW — {previewEffectiveUser.name} ({previewSpec ? previewSpec.label : targetUser.role})
                    </div>
                    <div className="text-[11px] text-slate-200">
                      {previewSpec
                        ? `Simulating "${previewSpec.label}" (${previewSpec.docAccessLevel} Vault · Landing: ${previewSpec.defaultLandingSuite})`
                        : 'Exact runtime isolation: reflects allocated suites, assigned clients, section visibility & card sizes'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={previewRoleMode}
                    onChange={(e) => setPreviewRoleMode(e.target.value as 'user' | UserDesignationKey)}
                    className="rounded-lg bg-white text-[#102B60] px-2.5 py-1.5 text-xs font-bold border border-[#D6B56D]"
                  >
                    <option value="user">Current Operator: {targetUser.name}</option>
                    {DESIGNATION_LIST.map((d) => (
                      <option key={d.key} value={d.key}>
                        Role Preview: {d.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowLivePreview(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                  >
                    <X className="w-4 h-4" /> Close Preview
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <MainWelcomeScreen
                  state={state}
                  currentUser={previewEffectiveUser}
                  previewMode={true}
                  previewUser={previewEffectiveUser}
                  dashboardConfigOverride={previewCfg}
                  onOpenSuite={() => onNotify('Preview Mode: Suite opening is disabled.', 'info')}
                  onSelectClientAndOpenSuite={() =>
                    onNotify('Preview Mode: Client jump is disabled.', 'info')
                  }
                  onChangeFY={() => {}}
                  onChangeTY={() => {}}
                  onToggleYearMode={() => {}}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Governance & Layout Test Sandbox Modal */}
      {showGovernanceSandbox && (() => {
        const simulatedState: AppState = {
          ...state,
          dashboardConfigs: {
            ...(state.dashboardConfigs || {}),
            [targetUser.id]: draftConfig,
          },
        };
        const resolvedLayout = resolveUserDashboardConfig(targetUser, simulatedState);
        const suiteAuthCheck = isUserAuthorizedForSuite(targetUser, sandboxSuiteId).authorized;
        const clientAuthCheck = sandboxClientCode
          ? isClientCodeAllowedForUser(targetUser, simulatedState, sandboxClientCode)
          : true;
        const selectedSuiteCard = resolvedLayout.cards.find((c) => c.suiteId === sandboxSuiteId);
        const visibleSectionIds = resolvedLayout.sectionOrder.filter(
          (secId) => resolvedLayout.sectionVisibility?.[secId] !== false
        );
        const visibleAllocatedCards = [...resolvedLayout.cards]
          .filter((c) => allocatedSuites.has(c.suiteId) && c.visible && c.permissionState !== 'Hidden')
          .sort((a, b) => a.order - b.order);
        const blockedSuitesCount = SUITE_REGISTRY.filter((s) => !allocatedSuites.has(s.id)).length;
        const selectedClientName =
          (state.clients || []).find((c) => c.code === sandboxClientCode)?.name || sandboxClientCode || 'No Client Selected';

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
            <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-200 border-t-4 border-t-emerald-600 shadow-2xl">
              <div className="px-5 py-3.5 bg-[#0f2145] text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider">
                      GOVERNANCE &amp; LAYOUT VERIFICATION SANDBOX — {targetUser.name}
                    </div>
                    <div className="text-[11px] text-slate-200">
                      Real-time evaluation of draft layout, suite isolation, client scope &amp; section permissions before publishing
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGovernanceSandbox(false)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                >
                  <X className="w-4 h-4" /> Close Sandbox
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <label className="flex flex-col gap-1">
                    <span className="font-bold text-[#0f2145]">Simulate Suite Access Check</span>
                    <select
                      value={sandboxSuiteId}
                      onChange={(e) => setSandboxSuiteId(e.target.value as ManagedSuiteId)}
                      className="border border-slate-300 rounded-lg px-3 py-2 bg-white font-semibold"
                    >
                      {SUITE_REGISTRY.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-bold text-[#0f2145]">Simulate Client Record Access Check</span>
                    <select
                      value={sandboxClientCode}
                      onChange={(e) => setSandboxClientCode(e.target.value)}
                      className="border border-slate-300 rounded-lg px-3 py-2 bg-white font-semibold"
                    >
                      {(state.clients || []).length === 0 ? (
                        <option value="">No clients registered</option>
                      ) : (
                        (state.clients || []).map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.name}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className={`rounded-xl border p-4 ${suiteAuthCheck ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Suite Isolation Verdict
                    </div>
                    <div className="mt-1 flex items-center gap-2 font-black text-sm">
                      {suiteAuthCheck ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          <span className="text-emerald-900">AUTHORIZED</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 text-rose-700" />
                          <span className="text-rose-900">BLOCKED (ZERO-TRUST)</span>
                        </>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-700">
                      Suite <strong>{sandboxSuiteId}</strong> card mode:{' '}
                      <span className="font-mono font-bold">
                        {selectedSuiteCard ? selectedSuiteCard.permissionState : 'Not Allocated'}
                      </span>
                    </div>
                  </div>

                  <div className={`rounded-xl border p-4 ${clientAuthCheck ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Client Scope Verdict
                    </div>
                    <div className="mt-1 flex items-center gap-2 font-black text-sm">
                      {clientAuthCheck ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          <span className="text-emerald-900">PERMITTED</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 text-rose-700" />
                          <span className="text-rose-900">DENIED</span>
                        </>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-700 truncate">
                      {selectedClientName}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Resolved Dashboard Density
                    </div>
                    <div className="mt-1 font-black text-sm text-[#0f2145] tabular-nums">
                      {visibleAllocatedCards.length} Visible Suites · {visibleSectionIds.length}/{resolvedLayout.sectionOrder.length} Sections
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600">
                      {blockedSuitesCount} unallocated suites masked · Preset: <strong>{resolvedLayout.layoutPreset}</strong>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-100 px-3.5 py-2 font-bold text-[#0f2145]">
                      Resolved Section Execution Order
                    </div>
                    <div className="divide-y divide-slate-100">
                      {resolvedLayout.sectionOrder.map((secId, idx) => {
                        const visible = resolvedLayout.sectionVisibility?.[secId] !== false;
                        return (
                          <div key={secId} className="px-3.5 py-2 flex items-center justify-between gap-2">
                            <span>
                              <strong className="font-mono text-slate-500 mr-1.5">#{idx + 1}</strong>
                              {SECTION_LABELS[secId]?.label || secId}
                            </span>
                            <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${visible ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                              {visible ? 'VISIBLE' : 'HIDDEN'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-100 px-3.5 py-2 font-bold text-[#0f2145]">
                      Allocated Suite Card Matrix (Sorted)
                    </div>
                    <div className="divide-y divide-slate-100">
                      {resolvedLayout.cards
                        .filter((c) => allocatedSuites.has(c.suiteId))
                        .sort((a, b) => a.order - b.order)
                        .map((card) => (
                          <div key={card.suiteId} className="px-3.5 py-2 flex items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-slate-900">{card.customLabel || card.suiteId}</span>
                              <span className="ml-1.5 text-[10px] font-mono text-slate-500">[{card.size.toUpperCase()}]</span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                !card.visible || card.permissionState === 'Hidden'
                                  ? 'bg-slate-200 text-slate-600'
                                  : card.permissionState === 'Restricted'
                                  ? 'bg-rose-100 text-rose-800'
                                  : card.permissionState === 'Read-Only'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {card.visible ? card.permissionState : 'Hidden'}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
