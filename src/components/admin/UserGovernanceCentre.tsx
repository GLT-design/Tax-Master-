import React, { useMemo, useState } from 'react';
import {
  AppState,
  AppUser,
  AppUserRole,
  ClientAllocationMode,
  DashboardTemplateRecord,
  DocumentAccessLevel,
  GovernanceAccountStatus,
  ManagedSuiteId,
  SuiteFeaturePermissionMap,
  SuiteId,
  UserDesignationKey,
} from '../../types';
import { SUITE_REGISTRY } from '../../config/suiteRegistry';
import {
  DEFAULT_DASHBOARD_TEMPLATES,
  DESIGNATION_DASHBOARD_MATRIX,
  DESIGNATION_LIST,
  GOVERNANCE_FEATURE_PERMISSIONS,
  canActorManageTargetUser,
  createEmptySuiteAccess,
  createFullSuiteAccess,
  getAllocatedSuiteIds,
  getDefaultFeaturePermissionsForRole,
  getDesignationMatrixSpec,
  isAdminUser,
  isSuperAdminUser,
  resolveEffectiveAllowedClientCodes,
  resolveUserAccountStatus,
} from '../../utils/accessGovernanceEngine';
import {
  deleteGovernanceUserApi,
  revokeOperatorSessionApi,
  saveGovernanceUserApi,
  updateOperatorPasswordApi,
  verifyGovernanceReauthApi,
} from '../../utils/sync';
import { pushGovernanceWorkspaceToCloud } from '../../services/accessGovernanceCloudSync';
import { auth } from '../../firebase';
import { getDefaultClientPermissions } from '../../utils/clientRbac';
import { uid } from '../../utils/tds';
import { DashboardConfigStudio } from './DashboardConfigStudio';
import { AiWorkforceGovernanceTab } from './AiWorkforceGovernanceTab';
import {
  Activity,
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  CloudUpload,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
  Users,
  X,
} from 'lucide-react';

interface UserGovernanceCentreProps {
  state: AppState;
  currentUser: AppUser | null;
  onUpdateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

type GovernanceSubTab = 'directory' | 'dashboard_studio' | 'ai_workforce' | 'audit_sessions' | 'policy';

const SUITE_MODULE_SUBTABS: Record<ManagedSuiteId, Array<{ id: string; label: string }>> = {
  accounting: [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'vouchers', label: 'Vouchers' },
    { id: 'ledgers', label: 'Ledgers & Cash Books' },
    { id: 'trialbalance', label: 'Trial Balance / P&L / BS' },
    { id: 'erp_bridge', label: 'Tally / Zoho / SAP Bridge' },
  ],
  incometax: [
    { id: 'dashboard', label: 'Overview' },
    { id: 'itr', label: 'ITR-1..7 & ITR-U' },
    { id: 'computation', label: 'Tax Computation' },
    { id: 'ais', label: 'AIS / TIS / 26AS' },
    { id: 'challan280', label: 'Advance Tax 280' },
    { id: 'notices', label: 'Tax Notices & Replies' },
  ],
  gst: [
    { id: 'dashboard', label: 'GST Cockpit' },
    { id: 'returns', label: 'GSTR-1 / 3B / 9' },
    { id: 'recon', label: 'GSTR-2B ITC Recon' },
    { id: 'invoices', label: 'Sales / Purchase / EWB' },
    { id: 'challan', label: 'PMT-06 & Electronic Ledgers' },
    { id: 'notices', label: 'ASMT-10 / DRC Notices' },
  ],
  tds: [
    { id: 'home', label: 'TDS Home' },
    { id: 'filing', label: '138(24Q) / 140(26Q) / 144(27Q) / 143(27EQ)' },
    { id: 'challans', label: 'Challan 281 & Online Payment' },
    { id: 'fvu', label: 'FVU / TXT Generator' },
    { id: 'certificates', label: 'Form 16 / 16A / 27D' },
    { id: 'ldc', label: 'Lower Deduction Certs (LDC)' },
    { id: 'notifications', label: 'Notices & Defaults' },
    { id: '24q', label: 'Salary 24Q Linkage' },
  ],
  audit: [
    { id: 'dashboard', label: 'Audit Cockpit' },
    { id: 'workpapers', label: 'SA Working Papers' },
    { id: 'tax_audit', label: 'Form 3CD Tax Audit' },
    { id: 'statutory', label: 'Statutory / Bank Audit' },
    { id: 'msme43bh', label: 'MSME 43B(h) Tracker' },
    { id: 'udin', label: 'UDIN & Partner Sign-Off' },
  ],
  proformas: [
    { id: 'catalog', label: 'ICAI Proforma Catalog' },
    { id: 'list', label: 'Prepared Templates' },
  ],
  payroll: [
    { id: 'dashboard', label: 'Payroll Cockpit' },
    { id: 'employees', label: 'Employee Master' },
    { id: 'runs', label: 'Monthly Payroll Runs' },
    { id: 'attendance', label: 'Attendance & Leave' },
    { id: 'statutory', label: 'PF / ESIC / PT & Sec 192' },
  ],
  banking: [
    { id: 'dashboard', label: 'Banking Cockpit' },
    { id: 'brs', label: 'Auto-Match BRS' },
    { id: 'ocr', label: 'Statement OCR' },
  ],
  mis: [
    { id: 'dashboard', label: 'MIS Overview' },
    { id: 'overview', label: 'Partner Executive MIS' },
    { id: 'summary', label: 'Financial Ratios & Variance' },
  ],
  global_tax: [
    { id: 'residency', label: 'Sec 6 Residency' },
    { id: 'dtaa', label: 'DTAA Matrix' },
    { id: 'ftc', label: 'Form 67 FTC' },
    { id: 'tp', label: 'Form 3CEB TP' },
  ],
  company_tax: [
    { id: 'dashboard', label: 'Corporate Cockpit' },
    { id: 'mat', label: 'MAT / 115BAA' },
    { id: 'roc', label: 'MCA / ROC (AOC-4 / MGT-7)' },
    { id: 'resolutions', label: 'Board Resolutions' },
    { id: 'registers', label: 'Statutory Registers & DSC' },
  ],
  utilities: [
    { id: 'welcome', label: 'Suite Overview' },
    { id: 'clients', label: 'Client Master' },
    { id: 'vault', label: 'Client Document Vault' },
    { id: 'compliance', label: 'Compliance & Deadlines' },
    { id: 'users', label: 'User Governance' },
    { id: 'firm', label: 'Firm Settings & Branding' },
  ],
  updates: [
    { id: 'overview', label: 'Update Status' },
  ],
};

function buildBlankOperator(): AppUser {
  const newId = `usr-${uid()}`;
  return {
    id: newId,
    name: '',
    username: '',
    email: '',
    mobile: '',
    password: '',
    designation: 'Article Assistant',
    designationTemplate: 'article_assistant',
    defaultLandingSuite: 'welcome',
    documentAccessLevel: 'Upload & View',
    assignedModules: {},
    department: '',
    role: 'Articles',
    roleCategory: 'Articles',
    active: false,
    canLogin: false,
    accountStatus: 'Pending Setup',
    permissionDuration: 'Permanent',
    lockTimeoutMinutes: 20,
    suiteAccess: createEmptySuiteAccess(),
    suitePermissions: {},
    clientAllocation: {
      mode: 'selected',
      clientCodes: [],
      clientGroupIds: [],
      departments: [],
      includeNewClientsInScope: false,
    },
    allowedClientCodes: [],
    lastLoginAt: '',
    authVersion: 1,
  };
}

export const UserGovernanceCentre: React.FC<UserGovernanceCentreProps> = ({
  state,
  currentUser,
  onUpdateState,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<GovernanceSubTab>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | GovernanceAccountStatus>('ALL');
  const [studioTargetUserId, setStudioTargetUserId] = useState<string>(
    () => (state.appUsers || [])[0]?.id || ''
  );

  // User Create / Edit Modal
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [isNewUser, setIsNewUser] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [initialTemplateId, setInitialTemplateId] = useState<string>('tpl-article-denied');
  const [activePermSuite, setActivePermSuite] = useState<ManagedSuiteId>('gst');
  const [savingUser, setSavingUser] = useState(false);

  // Admin Re-auth confirmation modal
  const [reauthModal, setReauthModal] = useState<{
    title: string;
    description: string;
    onVerified: () => Promise<void>;
  } | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthBusy, setReauthBusy] = useState(false);

  // Cloud Governance Sync state
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const users = state.appUsers || [];
  const clients = state.clients || [];
  const clientGroups = state.clientGroups || [];
  const payrollEmployees = state.payrollEmployees || [];
  const templates: DashboardTemplateRecord[] = useMemo(
    () =>
      state.dashboardTemplates && state.dashboardTemplates.length > 0
        ? state.dashboardTemplates
        : DEFAULT_DASHBOARD_TEMPLATES,
    [state.dashboardTemplates]
  );

  const actorIsAdmin = isAdminUser(currentUser);
  const actorIsSuperAdmin = isSuperAdminUser(currentUser);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const st = resolveUserAccountStatus(u);
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    const active = users.filter((u) => resolveUserAccountStatus(u) === 'Active').length;
    const pending = users.filter((u) => resolveUserAccountStatus(u) === 'Pending Setup').length;
    const suspended = users.filter((u) => {
      const s = resolveUserAccountStatus(u);
      return s === 'Suspended' || s === 'Locked';
    }).length;
    const nowMs = Date.now();
    const activeSessions = (state.activeAuthSessions || []).filter(
      (s) => !s.expiresAt || new Date(s.expiresAt).getTime() > nowMs
    ).length;
    return { total: users.length, active, pending, suspended, activeSessions };
  }, [users, state.activeAuthSessions]);

  const distinctDepartments = useMemo(() => {
    const set = new Set<string>(['Corporate', 'Firm / LLP', 'Individual / HUF', 'Trust / AOP']);
    clients.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return Array.from(set);
  }, [clients]);

  if (!actorIsAdmin) {
    return (
      <div className="rounded-xl bg-rose-50 border border-rose-200 p-6 text-xs text-rose-900 space-y-2">
        <div className="font-extrabold text-sm flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-[#881337]" /> Access Governance Restricted
        </div>
        <p>
          Only authorized Practice Administrators or Super Admins may access User Management, Suite Allocation, Client Isolation, and Individual Dashboard Governance.
        </p>
      </div>
    );
  }

  const runWithOptionalReauth = (
    criticalChange: boolean,
    title: string,
    description: string,
    action: () => Promise<void>
  ) => {
    if (criticalChange && state.governancePolicy?.requireAdminReauthForCriticalChanges) {
      setReauthPassword('');
      setReauthModal({ title, description, onVerified: action });
      return;
    }
    void action();
  };

  const openCreateModal = () => {
    setIsNewUser(true);
    setShowPassword(false);
    setInitialTemplateId('tpl-article-denied');
    setActivePermSuite('gst');
    setEditingUser(buildBlankOperator());
  };

  const openEditModal = (u: AppUser) => {
    const perm = canActorManageTargetUser({
      actor: currentUser,
      target: u,
      allUsers: users,
      actionType: 'edit',
    });
    if (!perm.allowed) {
      onNotify(perm.reason || 'Action blocked by governance hierarchy.', 'warning');
      return;
    }
    setIsNewUser(false);
    setShowPassword(false);
    const allocSuites = getAllocatedSuiteIds(u);
    setActivePermSuite(allocSuites[0] || 'gst');
    setEditingUser({
      ...u,
      username: u.username || u.email.split('@')[0],
      password: '',
      designationTemplate: u.designationTemplate || getDesignationMatrixSpec(u).key,
      defaultLandingSuite: u.defaultLandingSuite || getDesignationMatrixSpec(u).defaultLandingSuite || 'welcome',
      documentAccessLevel: u.documentAccessLevel || getDesignationMatrixSpec(u).docAccessLevel,
      assignedModules: u.assignedModules || {},
      accountStatus: resolveUserAccountStatus(u),
      suiteAccess: { ...createEmptySuiteAccess(), ...(u.suiteAccess || {}) },
      clientAllocation:
        u.designationTemplate === 'client_login'
          ? {
              mode: 'selected',
              clientCodes: u.clientAllocation?.clientCodes || u.allowedClientCodes || [],
              clientGroupIds: [],
              departments: [],
              includeNewClientsInScope: false,
            }
          : u.clientAllocation || {
              mode:
                isAdminUser(u) && (!u.allowedClientCodes || u.allowedClientCodes.length === 0)
                  ? 'all'
                  : 'selected',
              clientCodes: u.allowedClientCodes || [],
              clientGroupIds: [],
              departments: [],
            },
    });
  };

  const applyDesignationMatrixToDraft = (
    draft: AppUser,
    desigKey: UserDesignationKey,
    applyAccessDefaults: boolean
  ): AppUser => {
    const spec = DESIGNATION_DASHBOARD_MATRIX[desigKey] || DESIGNATION_DASHBOARD_MATRIX.article_assistant;
    const isClientLogin = desigKey === 'client_login';
    if (isNewUser) {
      setInitialTemplateId(spec.templateId);
    }
    if (!applyAccessDefaults) {
      return {
        ...draft,
        designationTemplate: desigKey,
        designation: draft.designation || spec.label,
        clientAllocation: isClientLogin
          ? {
              mode: 'selected',
              clientCodes: draft.clientAllocation?.clientCodes || [],
              clientGroupIds: [],
              departments: [],
              includeNewClientsInScope: false,
            }
          : draft.clientAllocation,
      };
    }

    const nextPerms: Partial<Record<ManagedSuiteId, SuiteFeaturePermissionMap>> = {};
    (Object.keys(spec.defaultSuiteAccess) as ManagedSuiteId[]).forEach((sid) => {
      if (spec.defaultSuiteAccess[sid]) {
        nextPerms[sid] = { ...spec.featurePermissions };
      }
    });
    const firstAllocated = (Object.keys(spec.defaultSuiteAccess) as ManagedSuiteId[]).find(
      (k) => spec.defaultSuiteAccess[k]
    );
    if (firstAllocated) {
      setActivePermSuite(firstAllocated);
    }

    return {
      ...draft,
      designationTemplate: desigKey,
      designation: spec.label,
      role: spec.baseRole,
      roleCategory: spec.roleCategory,
      defaultLandingSuite: spec.defaultLandingSuite,
      documentAccessLevel: spec.docAccessLevel,
      suiteAccess: { ...createEmptySuiteAccess(), ...spec.defaultSuiteAccess },
      suitePermissions: nextPerms,
      assignedModules: { ...spec.defaultModules },
      clientPermissions: isClientLogin
        ? {
            viewClient: true,
            createClient: false,
            editClient: false,
            deleteClient: false,
            viewPortalCredentials: false,
            editPortalCredentials: false,
            uploadDocuments: true,
            downloadDocuments: true,
            deleteDocuments: false,
            approveClientMasterChanges: false,
            viewClientAuditLogs: false,
          }
        : getDefaultClientPermissions(spec.baseRole),
      clientAllocation: isClientLogin
        ? {
            mode: 'selected',
            clientCodes: draft.clientAllocation?.clientCodes || [],
            clientGroupIds: [],
            departments: [],
            includeNewClientsInScope: false,
          }
        : draft.clientAllocation,
    };
  };

  const commitSaveUser = async (userDraft: AppUser) => {
    setSavingUser(true);
    try {
      const cleanUsername = (userDraft.username || userDraft.email.split('@')[0] || 'user').trim();
      const cleanPw = (userDraft.password || '').trim();
      const isPlaceholder = !cleanPw || cleanPw === '••••••••' || cleanPw === '[VAULT_PROTECTED]';

      const status: GovernanceAccountStatus =
        userDraft.accountStatus || (userDraft.active ? 'Active' : 'Suspended');

      const isClientLogin = userDraft.designationTemplate === 'client_login';
      const normalizedAllocation = isClientLogin
        ? {
            mode: 'selected' as ClientAllocationMode,
            clientCodes: userDraft.clientAllocation?.clientCodes || [],
            clientGroupIds: [],
            departments: [],
            includeNewClientsInScope: false,
          }
        : userDraft.clientAllocation;

      const payload: AppUser = {
        ...userDraft,
        username: cleanUsername,
        accountStatus: status,
        active: status === 'Active',
        canLogin: status === 'Active',
        designationTemplate: userDraft.designationTemplate || getDesignationMatrixSpec(userDraft).key,
        defaultLandingSuite: userDraft.defaultLandingSuite || 'welcome',
        documentAccessLevel: userDraft.documentAccessLevel || 'Upload & View',
        assignedModules: userDraft.assignedModules || {},
        clientAllocation: normalizedAllocation,
        allowedClientCodes:
          normalizedAllocation?.mode === 'selected'
            ? normalizedAllocation.clientCodes
            : normalizedAllocation?.mode === 'all'
            ? []
            : userDraft.allowedClientCodes || [],
        password: !isPlaceholder ? cleanPw : undefined,
      };

      const res = await saveGovernanceUserApi(
        payload,
        isNewUser ? initialTemplateId : undefined
      );

      if (!res.success || !res.user) {
        onNotify(res.error || 'Failed to save operator governance configuration.', 'error');
        return;
      }

      // If password explicitly entered for an existing user, ensure scrypt hash endpoint also updates cleanly
      if (!isNewUser && !isPlaceholder) {
        const pwRes = await updateOperatorPasswordApi(res.user.id, cleanPw);
        if (!pwRes.success) {
          onNotify(pwRes.error || 'User updated, but password reset failed.', 'warning');
        }
      }

      onUpdateState((prev) => {
        const exists = (prev.appUsers || []).some((x) => x.id === res.user!.id);
        return {
          ...prev,
          appUsers: exists
            ? (prev.appUsers || []).map((x) => (x.id === res.user!.id ? res.user! : x))
            : [res.user!, ...(prev.appUsers || [])],
          dashboardConfigs: res.dashboardConfig
            ? { ...(prev.dashboardConfigs || {}), [res.user!.id]: res.dashboardConfig }
            : prev.dashboardConfigs,
          governanceAuditLogs: res.auditEntry
            ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
            : prev.governanceAuditLogs,
        };
      });

      setEditingUser(null);
      onNotify(
        isNewUser
          ? `Created ${res.user.name} (${res.user.accountStatus}) with zero unallocated leakage.`
          : `Updated access governance for ${res.user.name} (active tokens refreshed).`,
        'success'
      );
    } finally {
      setSavingUser(false);
    }
  };

  const handleSubmitUserModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const cleanPw = (editingUser.password || '').trim();
    const isPlaceholder = !cleanPw || cleanPw === '••••••••' || cleanPw === '[VAULT_PROTECTED]';

    if (isNewUser && isPlaceholder) {
      onNotify('Enter an initial password (minimum 6 characters) for the new user.', 'warning');
      return;
    }
    if (!isPlaceholder && cleanPw.length < 6) {
      onNotify('Password must be at least 6 characters.', 'warning');
      return;
    }

    const existingTarget = isNewUser ? null : users.find((u) => u.id === editingUser.id) || null;
    const perm = canActorManageTargetUser({
      actor: currentUser,
      target: existingTarget,
      allUsers: users,
      nextRole: editingUser.role,
      nextStatus: editingUser.accountStatus,
      actionType: isNewUser ? 'create' : 'edit',
    });
    if (!perm.allowed) {
      onNotify(perm.reason || 'Permission denied by hierarchy rules.', 'warning');
      return;
    }

    const isCritical =
      editingUser.role === 'Admin' ||
      editingUser.role === 'Super Admin' ||
      (existingTarget && existingTarget.role !== editingUser.role) ||
      editingUser.accountStatus === 'Suspended';

    runWithOptionalReauth(
      Boolean(isCritical),
      `Confirm Governance Update: ${editingUser.name || editingUser.username}`,
      'Modifying privileged roles, suspensions, or sensitive access requires Administrator password verification.',
      async () => commitSaveUser(editingUser)
    );
  };

  const handleToggleSuspend = (u: AppUser) => {
    const currentStatus = resolveUserAccountStatus(u);
    const nextStatus: GovernanceAccountStatus =
      currentStatus === 'Active' ? 'Suspended' : 'Active';
    const perm = canActorManageTargetUser({
      actor: currentUser,
      target: u,
      allUsers: users,
      nextStatus,
      actionType: nextStatus === 'Suspended' ? 'suspend' : 'edit',
    });
    if (!perm.allowed) {
      onNotify(perm.reason || 'Blocked by governance policy.', 'warning');
      return;
    }

    runWithOptionalReauth(
      nextStatus === 'Suspended',
      `${nextStatus === 'Suspended' ? 'Suspend' : 'Activate'} Operator: ${u.name}`,
      `${
        nextStatus === 'Suspended'
          ? 'Suspending immediately invalidates all active tokens and locks workspace access.'
          : 'Activating permits login strictly within allocated suites and clients.'
      }`,
      async () => {
        const res = await saveGovernanceUserApi({
          ...u,
          accountStatus: nextStatus,
          active: nextStatus === 'Active',
          canLogin: nextStatus === 'Active',
        });
        if (!res.success || !res.user) {
          onNotify(res.error || 'Failed to update status.', 'error');
          return;
        }
        onUpdateState((prev) => ({
          ...prev,
          appUsers: (prev.appUsers || []).map((x) => (x.id === res.user!.id ? res.user! : x)),
          governanceAuditLogs: res.auditEntry
            ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
            : prev.governanceAuditLogs,
        }));
        onNotify(`${u.name} status changed to ${nextStatus}.`, 'success');
      }
    );
  };

  const handleDeleteUser = (u: AppUser) => {
    const perm = canActorManageTargetUser({
      actor: currentUser,
      target: u,
      allUsers: users,
      actionType: 'delete',
    });
    if (!perm.allowed) {
      onNotify(perm.reason || 'Cannot delete user.', 'warning');
      return;
    }

    runWithOptionalReauth(
      true,
      `Delete Operator Account: ${u.name}`,
      `This permanently deletes operator @${u.username || u.email} and their personalized dashboard configuration. Audit logs remain intact.`,
      async () => {
        const res = await deleteGovernanceUserApi(u.id);
        if (!res.success) {
          onNotify(res.error || 'Failed to delete user.', 'error');
          return;
        }
        onUpdateState((prev) => {
          const nextConfigs = { ...(prev.dashboardConfigs || {}) };
          delete nextConfigs[u.id];
          return {
            ...prev,
            appUsers: (prev.appUsers || []).filter((x) => x.id !== u.id),
            dashboardConfigs: nextConfigs,
            governanceAuditLogs: res.auditEntry
              ? [res.auditEntry, ...(prev.governanceAuditLogs || [])].slice(0, 400)
              : prev.governanceAuditLogs,
          };
        });
        onNotify(`Deleted user account "${u.name}".`, 'info');
      }
    );
  };

  const handleCloudGovernanceSync = async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      onNotify(
        'Open Common Utilities → Firebase Cloud Sync and sign in with Google first to push Governance configs to Cloud.',
        'warning'
      );
      return;
    }
    setCloudSyncing(true);
    try {
      const res = await pushGovernanceWorkspaceToCloud({
        state,
        actor: currentUser!,
      });
      onNotify(
        `Cloud Governance Synced (Rev #${res.syncRevision}): ${res.syncedUsers} users, ${res.syncedConfigs} dashboards, ${res.syncedTemplates} templates.`,
        'success'
      );
    } catch (err: any) {
      onNotify(err?.message || 'Cloud governance sync failed.', 'error');
    } finally {
      setCloudSyncing(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Top Authority Header & Sub-Navigation */}
      <div className="rounded-xl bg-white border border-[#0f2145]/20 shadow-xs overflow-hidden">
        <div className="bg-gradient-to-r from-[#0f2145] via-[#132b59] to-[#1a376e] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#f5d061] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              CENTRALIZED USER &amp; ACCESS GOVERNANCE CENTRE · ZERO DEFAULT PRIVILEGES
            </div>
            <h2 className="text-base sm:text-lg font-black mt-0.5">
              Users, Suite Allocation, Client Isolation &amp; Individual Dashboard Governance
            </h2>
            <p className="text-[11px] text-slate-200 mt-0.5">
              Signed in as <strong>{currentUser?.name}</strong> ({currentUser?.role}) ·{' '}
              {actorIsSuperAdmin
                ? 'Super Admin Full Hierarchy Control'
                : 'Practice Admin (Cannot modify Super Admin / Admin accounts)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cloudSyncing}
              onClick={handleCloudGovernanceSync}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>{cloudSyncing ? 'Syncing Cloud...' : 'Sync Governance Cloud'}</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer shadow-xs ring-1 ring-[#d4af37]/50"
            >
              <Plus className="w-3.5 h-3.5 text-[#f5d061]" />
              <span>Create User</span>
            </button>
          </div>
        </div>

        {/* Governance Sub-Tabs */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'directory' as const, label: `User Governance Directory (${users.length})`, icon: <Users className="w-3.5 h-3.5" /> },
              { id: 'dashboard_studio' as const, label: 'Individual Dashboard Studio', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
              { id: 'ai_workforce' as const, label: 'AI Workforce RBAC', icon: <Bot className="w-3.5 h-3.5" /> },
              { id: 'audit_sessions' as const, label: `Audit Logs & Sessions (${stats.activeSessions})`, icon: <History className="w-3.5 h-3.5" /> },
              { id: 'policy' as const, label: 'Zero-Trust Security Policy', icon: <Sliders className="w-3.5 h-3.5" /> },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                  subTab === tab.id
                    ? 'bg-[#0f2145] text-white shadow-xs'
                    : 'bg-white text-[#0f2145] border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-700 font-bold">{stats.active} Active</span>
            <span className="text-amber-700 font-bold">{stats.pending} Pending Setup</span>
            <span className="text-rose-700 font-bold">{stats.suspended} Suspended/Locked</span>
          </div>
        </div>
      </div>

      {/* TAB 1: USER GOVERNANCE DIRECTORY */}
      {subTab === 'directory' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden space-y-0">
          <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, username, email, role, or department..."
                className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'Active', 'Pending Setup', 'Suspended', 'Locked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer border ${
                    statusFilter === st
                      ? 'bg-[#881337] text-white border-[#881337]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0f2145] text-white text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Operator &amp; Identity</th>
                  <th className="py-2.5 px-3">Role &amp; Reporting</th>
                  <th className="py-2.5 px-3">Allocated Suites</th>
                  <th className="py-2.5 px-3">Client Scope</th>
                  <th className="py-2.5 px-3 text-center">Status &amp; Session</th>
                  <th className="py-2.5 px-3 text-center">Governance Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredUsers.map((u) => {
                  const status = resolveUserAccountStatus(u);
                  const allocSuites = getAllocatedSuiteIds(u);
                  const clientScope = resolveEffectiveAllowedClientCodes(u, state);
                  const canEdit = canActorManageTargetUser({
                    actor: currentUser,
                    target: u,
                    allUsers: users,
                    actionType: 'edit',
                  });
                  const canDelete = canActorManageTargetUser({
                    actor: currentUser,
                    target: u,
                    allUsers: users,
                    actionType: 'delete',
                  });

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#0f2145] text-[#f5d061] font-black flex items-center justify-center shrink-0">
                            {(u.name || 'U').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">{u.name}</div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              @{u.username || u.email.split('@')[0]} · {u.email}
                            </div>
                            {(u.designation || u.empCode) && (
                              <div className="text-[10px] text-slate-500">
                                {u.empCode ? `${u.empCode} · ` : ''}
                                {u.designation || u.department}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-bold text-[10.5px] ${
                              isSuperAdminUser(u)
                                ? 'bg-[#881337] text-white'
                                : u.role === 'Admin'
                                ? 'bg-[#0f2145] text-[#f5d061]'
                                : u.designationTemplate === 'client_login'
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-slate-100 text-slate-800 border border-slate-200'
                            }`}
                          >
                            {u.role}
                          </span>
                          <span className="inline-block px-1.5 py-0.5 rounded bg-blue-50 text-[#102B60] border border-blue-200 font-semibold text-[10px]">
                            {getDesignationMatrixSpec(u).label}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 mt-1">
                          Landing: <strong className="font-mono">{u.defaultLandingSuite || 'welcome'}</strong> · Docs:{' '}
                          <strong>{u.documentAccessLevel || getDesignationMatrixSpec(u).docAccessLevel}</strong>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {u.reportingManagerName ? `Mgr: ${u.reportingManagerName}` : 'Direct'} ·{' '}
                          {u.permissionDuration === 'Temporary' && u.permissionExpiresAt
                            ? `Exp: ${u.permissionExpiresAt}`
                            : 'Permanent'}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-[#0f2145]">
                          {allocSuites.length} / {SUITE_REGISTRY.length} Suites
                        </div>
                        <div className="text-[10.5px] text-slate-600 max-w-[240px] truncate">
                          {allocSuites.length > 0
                            ? allocSuites.map((s) => s.toUpperCase()).join(' · ')
                            : 'None Allocated (Default-Deny)'}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">
                          {clientScope === 'ALL'
                            ? 'All Clients'
                            : `${clientScope.size} Client(s)`}
                        </div>
                        <div className="text-[10.5px] text-slate-500 uppercase font-mono">
                          Mode: {u.clientAllocation?.mode || 'selected'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[10.5px] ${
                            status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : status === 'Pending Setup'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {status}
                        </span>
                        <div className="text-[10px] font-mono text-slate-400 mt-1">
                          {u.lastLoginAt
                            ? `Login: ${new Date(u.lastLoginAt).toLocaleDateString()}`
                            : 'Never signed in'}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={!canEdit.allowed}
                            title={canEdit.reason || 'Edit Suites, Clients & Permissions'}
                            onClick={() => openEditModal(u)}
                            className="px-2 py-1 rounded bg-[#eef3fa] hover:bg-[#0f2145] hover:text-white text-[#0f2145] font-bold cursor-pointer disabled:opacity-35 inline-flex items-center gap-1"
                          >
                            <UserCog className="w-3.5 h-3.5" /> Access
                          </button>

                          <button
                            type="button"
                            disabled={!canEdit.allowed}
                            title={canEdit.reason || 'Configure Individual Welcome Dashboard'}
                            onClick={() => {
                              setStudioTargetUserId(u.id);
                              setSubTab('dashboard_studio');
                            }}
                            className="px-2 py-1 rounded bg-[#fff1f2] hover:bg-[#881337] hover:text-white text-[#881337] font-bold cursor-pointer disabled:opacity-35 inline-flex items-center gap-1"
                          >
                            <LayoutDashboard className="w-3.5 h-3.5" /> Dashboard
                          </button>

                          <button
                            type="button"
                            disabled={!canEdit.allowed}
                            onClick={() => handleToggleSuspend(u)}
                            title={
                              status === 'Active' ? 'Suspend User & Revoke Tokens' : 'Activate Login'
                            }
                            className={`px-2 py-1 rounded border font-bold cursor-pointer disabled:opacity-35 inline-flex items-center gap-1 ${
                              status === 'Active'
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {status === 'Active' ? (
                              <>
                                <UserX className="w-3.5 h-3.5" /> Suspend
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" /> Activate
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={!canDelete.allowed}
                            title={canDelete.reason || 'Delete User Account'}
                            onClick={() => handleDeleteUser(u)}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-25"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No matching operator accounts found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: INDIVIDUAL DASHBOARD STUDIO */}
      {subTab === 'dashboard_studio' && (
        <DashboardConfigStudio
          state={state}
          currentUser={currentUser}
          selectedUserId={studioTargetUserId}
          onSelectUserId={setStudioTargetUserId}
          onUpdateState={onUpdateState}
          onNotify={onNotify}
        />
      )}

      {/* TAB 2B: AI WORKFORCE RBAC & POLICY */}
      {subTab === 'ai_workforce' && (
        <AiWorkforceGovernanceTab
          state={state}
          currentUser={currentUser}
          onUpdateState={onUpdateState}
          onNotify={onNotify}
        />
      )}

      {/* TAB 3: AUDIT LOGS & ACTIVE SESSIONS */}
      {subTab === 'audit_sessions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-[#881337]" /> Active Workspace Sessions ({stats.activeSessions})
            </div>
            {(state.activeAuthSessions || []).length === 0 ? (
              <div className="text-slate-500 py-4">No tracked active sessions in state.</div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {(state.activeAuthSessions || []).map((sess) => {
                  const isActiveSess = !sess.expiresAt || new Date(sess.expiresAt).getTime() > Date.now();
                  return (
                  <div key={sess.sessionId} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {sess.userName} (@{sess.username}) · {sess.role}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-500">
                        {isActiveSess ? 'ACTIVE' : 'EXPIRED'} · {new Date(sess.loginAt).toLocaleString()}
                      </div>
                    </div>
                    {isActiveSess && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await revokeOperatorSessionApi(sess.sessionId);
                          if (r.success) {
                            onUpdateState((prev) => ({
                              ...prev,
                              activeAuthSessions: (prev.activeAuthSessions || []).filter(
                                (x) => x.sessionId !== sess.sessionId
                              ),
                            }));
                            onNotify(`Revoked session for ${sess.userName}.`, 'info');
                          }
                        }}
                        className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold cursor-pointer inline-flex items-center gap-1 shrink-0"
                      >
                        <LogOut className="w-3 h-3" /> Force Logout
                      </button>
                    )}
                  </div>
                  );
                })}
              </div>
            )}

            <div className="font-extrabold text-[#881337] uppercase tracking-wider text-[11px] pt-2">
              Recent Login / Security Events ({(state.authLoginEvents || []).length})
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {(state.authLoginEvents || []).slice(0, 20).map((ev) => (
                <div key={ev.id} className="p-2 text-[11px] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <strong className="text-[#0f2145]">{ev.username}</strong> · {ev.eventType}
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {new Date(ev.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
              {(state.authLoginEvents || []).length === 0 && (
                <div className="p-3 text-slate-400">No login events recorded yet.</div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#d4af37]" /> Centralized Access Governance Audit Trail (
              {(state.governanceAuditLogs || []).length})
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {(state.governanceAuditLogs || []).map((log) => (
                <div key={log.id} className="p-3 space-y-1 hover:bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-[#0f2145] text-[#f5d061] font-mono text-[10px] font-bold">
                        {log.category}
                      </span>
                      <span className="font-bold text-slate-900">{log.action}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-slate-700">{log.summary}</div>
                  <div className="text-[10.5px] text-slate-500 font-mono">
                    Actor: {log.actorName} ({log.actorRole})
                    {log.targetUserName ? ` → Target: ${log.targetUserName}` : ''}
                    {log.afterSummary ? ` · ${log.afterSummary}` : ''}
                  </div>
                </div>
              ))}
              {(state.governanceAuditLogs || []).length === 0 && (
                <div className="p-6 text-center text-slate-500">
                  All user creations, suite allocations, client scopes, role promotions, and dashboard publications are logged here permanently.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SECURITY POLICY */}
      {subTab === 'policy' && state.governancePolicy && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs max-w-3xl">
          <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
            Zero-Trust Governance Policy Settings
          </div>
          <div className="space-y-3">
            {[
              {
                key: 'enforceDefaultDenyForNewUsers' as const,
                label: 'Default-Deny for All New Users (Zero Suites & Zero Clients Initially)',
                desc: 'Guarantees newly created operators start Pending Setup with zero suites and zero clients until explicitly allocated.',
              },
              {
                key: 'invalidateSessionOnPermissionChange' as const,
                label: 'Immediately Invalidate Active Tokens on Role / Suite / Client / Dashboard Change',
                desc: 'Increments user authVersion on every governance change so revoked privileges apply immediately.',
              },
              {
                key: 'requireAdminReauthForCriticalChanges' as const,
                label: 'Require Admin Password Re-Verification for Critical Privilege Changes',
                desc: 'Prompts Admin password confirmation before deleting users, suspending active operators, or modifying Admin/Super Admin roles.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer"
              >
                <input
                  type="checkbox"
                  disabled={!actorIsSuperAdmin}
                  checked={Boolean(state.governancePolicy?.[item.key])}
                  onChange={(e) =>
                    onUpdateState(
                      (prev) => ({
                        ...prev,
                        governancePolicy: {
                          ...prev.governancePolicy!,
                          [item.key]: e.target.checked,
                          updatedAt: new Date().toISOString(),
                          updatedBy: currentUser?.name || 'Super Admin',
                        },
                      }),
                      `Updated governance security policy: ${item.key}=${e.target.checked}`
                    )
                  }
                  className="mt-1"
                />
                <div>
                  <div className="font-bold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                </div>
              </label>
            ))}
          </div>
          {!actorIsSuperAdmin && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Only a Super Admin can alter global Zero-Trust governance policies.</span>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT USER GOVERNANCE MODAL */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-slate-200 border-t-4 border-t-[#0f2145] shadow-2xl">
            <div className="px-5 py-3.5 bg-[#0f2145] text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#f5d061]">
                  {isNewUser ? 'PROVISION NEW OPERATOR (ZERO DEFAULT ACCESS)' : 'EDIT OPERATOR ACCESS GOVERNANCE'}
                </div>
                <strong className="text-sm">
                  {isNewUser ? 'Create User, Allocate Suites, Clients & Permissions' : `${editingUser.name} (@${editingUser.username})`}
                </strong>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitUserModal} className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Optional Link to Existing Employee Profile */}
              {isNewUser && payrollEmployees.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#0f2145]">Link to Existing Payroll Employee Profile (Optional):</span>
                  <select
                    value={editingUser.employeeId || ''}
                    onChange={(e) => {
                      const emp = payrollEmployees.find((x) => x.id === e.target.value);
                      if (!emp) {
                        setEditingUser({ ...editingUser, employeeId: undefined, empCode: undefined });
                        return;
                      }
                      setEditingUser({
                        ...editingUser,
                        employeeId: emp.id,
                        empCode: emp.empCode,
                        name: emp.fullName,
                        email: emp.email || editingUser.email,
                        mobile: emp.phone || editingUser.mobile,
                        designation: emp.designation,
                        department: emp.department,
                        username:
                          editingUser.username ||
                          emp.empCode.toLowerCase().replace(/[^a-z0-9]/g, ''),
                      });
                    }}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                  >
                    <option value="">-- Standalone Operator --</option>
                    {payrollEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.empCode} · {emp.fullName} ({emp.designation})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Identity, Credentials & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-bold">Full Name *</span>
                  <input
                    required
                    value={editingUser.name}
                    onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                    placeholder="e.g. CA Arjun Mehta"
                    className="border border-slate-300 rounded-lg p-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-bold">Login Username *</span>
                  <input
                    required
                    value={editingUser.username || ''}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, username: e.target.value.trim() })
                    }
                    placeholder="e.g. arjun"
                    className="border border-slate-300 rounded-lg p-2 font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-bold">Email *</span>
                  <input
                    required
                    type="email"
                    value={editingUser.email}
                    onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                    placeholder="arjun@firm.local"
                    className="border border-slate-300 rounded-lg p-2"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-bold">
                    {isNewUser ? 'Initial Password *' : 'Reset Password (optional)'}
                  </span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={isNewUser}
                      value={editingUser.password || ''}
                      onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                      placeholder={isNewUser ? 'Min 6 chars' : 'Leave blank to keep existing'}
                      className="w-full border border-slate-300 rounded-lg p-2 pr-8 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold">Role Clearance</span>
                  <select
                    value={editingUser.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as AppUserRole;
                      setEditingUser({
                        ...editingUser,
                        role: nextRole,
                        roleCategory:
                          nextRole === 'Reviewer'
                            ? 'Manager'
                            : nextRole === 'Staff'
                            ? 'Articles'
                            : nextRole,
                        clientPermissions: getDefaultClientPermissions(nextRole),
                      });
                    }}
                    className="border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    {actorIsSuperAdmin && <option value="Super Admin">Super Admin</option>}
                    {actorIsSuperAdmin && <option value="Admin">Admin</option>}
                    <option value="Manager">Manager</option>
                    <option value="Reviewer">Reviewer</option>
                    <option value="Team Leader">Team Leader</option>
                    <option value="Articles">Articles / Associate</option>
                    <option value="Staff">Staff</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold">Account Lifecycle Status</span>
                  <select
                    value={editingUser.accountStatus || 'Pending Setup'}
                    onChange={(e) => {
                      const st = e.target.value as GovernanceAccountStatus;
                      setEditingUser({
                        ...editingUser,
                        accountStatus: st,
                        active: st === 'Active',
                        canLogin: st === 'Active',
                      });
                    }}
                    className="border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    <option value="Active">Active (Login Permitted)</option>
                    <option value="Pending Setup">Pending Setup (Login Blocked)</option>
                    <option value="Suspended">Suspended (Access Revoked)</option>
                    <option value="Locked">Locked</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold">Designation / Department</span>
                  <input
                    value={editingUser.designation || ''}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, designation: e.target.value })
                    }
                    placeholder="e.g. Senior Tax Associate"
                    className="border border-slate-300 rounded-lg p-2"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold">Reporting Manager</span>
                  <select
                    value={editingUser.reportingManagerId || ''}
                    onChange={(e) => {
                      const mgr = users.find((x) => x.id === e.target.value);
                      setEditingUser({
                        ...editingUser,
                        reportingManagerId: mgr?.id || '',
                        reportingManagerName: mgr?.name || '',
                      });
                    }}
                    className="border border-slate-300 rounded-lg p-2"
                  >
                    <option value="">-- None --</option>
                    {users
                      .filter((x) => x.id !== editingUser.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold">Permission Duration</span>
                  <select
                    value={editingUser.permissionDuration || 'Permanent'}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        permissionDuration: e.target.value as 'Permanent' | 'Temporary',
                      })
                    }
                    className="border border-slate-300 rounded-lg p-2"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Temporary">Temporary (Time-Bound)</option>
                  </select>
                </label>

                {editingUser.permissionDuration === 'Temporary' && (
                  <label className="flex flex-col gap-1">
                    <span className="font-bold">Access Expires On</span>
                    <input
                      type="date"
                      required
                      value={editingUser.permissionExpiresAt || ''}
                      onChange={(e) =>
                        setEditingUser({ ...editingUser, permissionExpiresAt: e.target.value })
                      }
                      className="border border-slate-300 rounded-lg p-2"
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1">
                  <span className="font-bold">Idle Auto-Lock Timeout</span>
                  <select
                    value={editingUser.lockTimeoutMinutes ?? 20}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        lockTimeoutMinutes: Number(e.target.value),
                      })
                    }
                    className="border border-slate-300 rounded-lg p-2 font-mono"
                  >
                    <option value={0}>Manual Only</option>
                    <option value={10}>10 Minutes</option>
                    <option value={20}>20 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes</option>
                  </select>
                </label>

                {isNewUser && (
                  <label className="flex flex-col gap-1">
                    <span className="font-bold">Initial Dashboard Template</span>
                    <select
                      value={initialTemplateId}
                      onChange={(e) => setInitialTemplateId(e.target.value)}
                      className="border border-slate-300 rounded-lg p-2 font-semibold"
                    >
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-bold text-[#102B60]">
                    Designation Role Template (14 Matrix Profiles)
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={editingUser.designationTemplate || getDesignationMatrixSpec(editingUser).key}
                      onChange={(e) => {
                        const key = e.target.value as UserDesignationKey;
                        setEditingUser(applyDesignationMatrixToDraft(editingUser, key, isNewUser));
                      }}
                      className="flex-1 border border-[#102B60]/30 rounded-lg p-2 font-bold text-[#102B60] bg-blue-50/40"
                    >
                      {DESIGNATION_LIST.filter((d) =>
                        actorIsSuperAdmin ? true : d.key !== 'super_admin' && d.key !== 'admin'
                      ).map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label} ({d.defaultLandingSuite === 'welcome' ? 'Cockpit' : `${d.defaultLandingSuite.toUpperCase()} Landing`})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const key =
                          editingUser.designationTemplate || getDesignationMatrixSpec(editingUser).key;
                        setEditingUser(applyDesignationMatrixToDraft(editingUser, key, true));
                        onNotify(
                          `Applied ${DESIGNATION_DASHBOARD_MATRIX[key].label} suite, module & document defaults.`,
                          'info'
                        );
                      }}
                      className="px-2.5 py-2 rounded-lg bg-[#102B60] hover:bg-[#174EA6] text-white font-bold cursor-pointer whitespace-nowrap text-[11px]"
                      title="Populate role, suites, sub-modules, landing suite, and doc level from this designation matrix"
                    >
                      Apply Matrix Defaults
                    </button>
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold text-[#102B60]">Default Landing Dashboard</span>
                  <select
                    value={editingUser.defaultLandingSuite || 'welcome'}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        defaultLandingSuite: e.target.value as SuiteId,
                      })
                    }
                    className="border border-slate-300 rounded-lg p-2 font-bold bg-white"
                  >
                    <option value="welcome">Unified Executive Cockpit (/welcome)</option>
                    {SUITE_REGISTRY.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName} {(editingUser.suiteAccess as any)?.[s.id] ? '✓' : '(Allocate first)'}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-bold text-[#102B60]">Document Vault Access Level</span>
                  <select
                    value={editingUser.documentAccessLevel || 'Upload & View'}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        documentAccessLevel: e.target.value as DocumentAccessLevel,
                      })
                    }
                    className="border border-slate-300 rounded-lg p-2 font-bold bg-white"
                  >
                    <option value="Full">Full (Upload, View, Verify &amp; Delete)</option>
                    <option value="Upload & View">Upload &amp; View (No Delete)</option>
                    <option value="View Only">View Only (Download/Inspect Only)</option>
                    <option value="None">None (Document Vault Blocked)</option>
                  </select>
                </label>
              </div>

              {/* Suite Allocation (Default-Deny) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px]">
                      1. Suite Allocation (Default-Deny — Unchecked Suites Remain Hidden &amp; Locked)
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Only checked suites appear on this user's Welcome Dashboard or allow navigation.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingUser({ ...editingUser, suiteAccess: createEmptySuiteAccess() })
                      }
                      className="px-2.5 py-1 rounded bg-white border border-slate-300 font-bold cursor-pointer hover:bg-slate-100"
                    >
                      Clear All (0)
                    </button>
                    {actorIsSuperAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUser({ ...editingUser, suiteAccess: createFullSuiteAccess() })
                        }
                        className="px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
                      >
                        Select All 13
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {SUITE_REGISTRY.map((suite) => {
                    const checked = Boolean((editingUser.suiteAccess as any)?.[suite.id]);
                    return (
                      <label
                        key={suite.id}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border cursor-pointer transition ${
                          checked
                            ? 'bg-white border-[#881337] text-[#0f2145] shadow-2xs'
                            : 'bg-white/60 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              setEditingUser({
                                ...editingUser,
                                suiteAccess: {
                                  ...editingUser.suiteAccess,
                                  [suite.id]: nextChecked,
                                },
                              });
                              if (nextChecked) setActivePermSuite(suite.id);
                            }}
                          />
                          <span className="font-bold truncate">{suite.shortName}</span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 uppercase">{suite.id}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 18-Feature Granular Permissions per Allocated Suite */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-[#881337] uppercase tracking-wider text-[11px]">
                      2. Granular Suite Feature Permissions (18 Actions per Suite)
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Configure View, Create, Edit, Delete, Upload, Download, Print, Export, Approve &amp; Report privileges per allocated suite.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <select
                      value={activePermSuite}
                      onChange={(e) => setActivePermSuite(e.target.value as ManagedSuiteId)}
                      className="border border-slate-300 rounded px-2.5 py-1 bg-white font-bold text-[#0f2145]"
                    >
                      {SUITE_REGISTRY.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shortName} {(editingUser.suiteAccess as any)?.[s.id] ? '(Allocated)' : '(Unallocated)'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const ro: SuiteFeaturePermissionMap = {};
                        GOVERNANCE_FEATURE_PERMISSIONS.forEach((p) => {
                          ro[p.key] = p.key === 'view' || p.key === 'viewHistory';
                        });
                        setEditingUser({
                          ...editingUser,
                          suitePermissions: {
                            ...(editingUser.suitePermissions || {}),
                            [activePermSuite]: ro,
                          },
                        });
                      }}
                      className="px-2 py-1 rounded bg-white border border-slate-300 font-bold cursor-pointer"
                    >
                      Read-Only
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const def = getDefaultFeaturePermissionsForRole(editingUser.role);
                        setEditingUser({
                          ...editingUser,
                          suitePermissions: {
                            ...(editingUser.suitePermissions || {}),
                            [activePermSuite]: def,
                          },
                        });
                      }}
                      className="px-2 py-1 rounded bg-white border border-slate-300 font-bold cursor-pointer"
                    >
                      Role Default
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {GOVERNANCE_FEATURE_PERMISSIONS.map((permDef) => {
                    const currentMap =
                      editingUser.suitePermissions?.[activePermSuite] ||
                      getDefaultFeaturePermissionsForRole(editingUser.role);
                    const val = Boolean(currentMap[permDef.key]);
                    return (
                      <label
                        key={permDef.key}
                        title={permDef.description}
                        className={`flex items-center gap-1.5 p-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          val
                            ? permDef.key === 'generateReports' || permDef.key === 'manageSettings'
                              ? 'bg-amber-50 border-amber-300 text-[#102B60]'
                              : 'bg-white border-emerald-300 text-emerald-900'
                            : 'bg-white/60 border-slate-200 text-slate-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={val}
                          onChange={(e) => {
                            const updatedMap: SuiteFeaturePermissionMap = {
                              ...currentMap,
                              [permDef.key]: e.target.checked,
                            };
                            setEditingUser({
                              ...editingUser,
                              suitePermissions: {
                                ...(editingUser.suitePermissions || {}),
                                [activePermSuite]: updatedMap,
                              },
                            });
                          }}
                        />
                        <span className="truncate">{permDef.label}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Assigned Sub-Modules / Menus inside selected suite */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-bold text-[#102B60]">
                      2B. Assigned Sub-Modules / Menus in {SUITE_REGISTRY.find((s) => s.id === activePermSuite)?.shortName}{' '}
                      <span className="font-normal text-slate-500">
                        ({(editingUser.assignedModules?.[activePermSuite] || []).length === 0
                          ? 'All sub-modules enabled'
                          : `${editingUser.assignedModules?.[activePermSuite]?.length} sub-module(s) whitelisted`})
                      </span>
                    </div>
                    {(editingUser.assignedModules?.[activePermSuite] || []).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextMods = { ...(editingUser.assignedModules || {}) };
                          delete nextMods[activePermSuite];
                          setEditingUser({ ...editingUser, assignedModules: nextMods });
                        }}
                        className="text-[11px] font-bold text-[#174EA6] hover:underline cursor-pointer"
                      >
                        Allow All Sub-Modules
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(SUITE_MODULE_SUBTABS[activePermSuite] || []).map((mod) => {
                      const activeList = editingUser.assignedModules?.[activePermSuite] || [];
                      const checked = activeList.includes(mod.id);
                      return (
                        <label
                          key={mod.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                            checked
                              ? 'bg-[#102B60] text-white border-[#102B60]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextList = e.target.checked
                                ? [...activeList, mod.id]
                                : activeList.filter((x) => x !== mod.id);
                              const nextMods = { ...(editingUser.assignedModules || {}) };
                              if (nextList.length === 0) {
                                delete nextMods[activePermSuite];
                              } else {
                                nextMods[activePermSuite] = nextList;
                              }
                              setEditingUser({ ...editingUser, assignedModules: nextMods });
                            }}
                          />
                          <span>{mod.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 5-Mode Client Allocation Isolation */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-[#0f2145] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#881337]" /> 3. Client Allocation &amp; Data Isolation (5 Modes)
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {editingUser.designationTemplate === 'client_login'
                        ? 'Client Login Strict Zero-Leakage Mode: locked exclusively to Selected Clients Only.'
                        : 'Users only see clients, filings, vouchers, and documents inside their allocated scope.'}
                    </p>
                  </div>
                  <select
                    value={
                      editingUser.designationTemplate === 'client_login'
                        ? 'selected'
                        : editingUser.clientAllocation?.mode || 'selected'
                    }
                    disabled={editingUser.designationTemplate === 'client_login'}
                    onChange={(e) => {
                      const mode = e.target.value as ClientAllocationMode;
                      setEditingUser({
                        ...editingUser,
                        clientAllocation: {
                          mode,
                          clientCodes: editingUser.clientAllocation?.clientCodes || [],
                          clientGroupIds: editingUser.clientAllocation?.clientGroupIds || [],
                          departments: editingUser.clientAllocation?.departments || [],
                          includeNewClientsInScope: mode === 'all',
                        },
                      });
                    }}
                    className="border border-slate-300 rounded-lg px-3 py-1.5 bg-white font-bold text-[#0f2145] disabled:bg-amber-50 disabled:text-amber-900"
                  >
                    <option value="selected">Selected Clients Only (Default 0)</option>
                    {editingUser.designationTemplate !== 'client_login' && (
                      <>
                        <option value="all">All Practice Clients</option>
                        <option value="group">Client Groups</option>
                        <option value="department">Department / Category</option>
                        <option value="assigned_only">Assigned Manager / TL / Article Only</option>
                      </>
                    )}
                  </select>
                </div>

                {editingUser.clientAllocation?.mode === 'selected' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-slate-700">
                        Selected Clients: {(editingUser.clientAllocation?.clientCodes || []).length} / {clients.length}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingUser({
                              ...editingUser,
                              clientAllocation: { ...editingUser.clientAllocation!, clientCodes: [] },
                            })
                          }
                          className="text-rose-700 font-bold hover:underline cursor-pointer"
                        >
                          Clear (0 Clients)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingUser({
                              ...editingUser,
                              clientAllocation: {
                                ...editingUser.clientAllocation!,
                                clientCodes: clients.map((c) => c.code),
                              },
                            })
                          }
                          className="text-[#0f2145] font-bold hover:underline cursor-pointer"
                        >
                          Select All ({clients.length})
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 p-1">
                      {clients.map((cl) => {
                        const checked = (editingUser.clientAllocation?.clientCodes || []).includes(
                          cl.code
                        );
                        return (
                          <label
                            key={cl.code}
                            className="flex items-center gap-2 p-2 rounded bg-white border border-slate-200 cursor-pointer text-[11px]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const prev = editingUser.clientAllocation?.clientCodes || [];
                                const next = e.target.checked
                                  ? [...prev, cl.code]
                                  : prev.filter((x) => x !== cl.code);
                                setEditingUser({
                                  ...editingUser,
                                  clientAllocation: {
                                    ...editingUser.clientAllocation!,
                                    clientCodes: next,
                                  },
                                });
                              }}
                            />
                            <span className="font-mono font-bold text-[#0f2145]">{cl.code}</span>
                            <span className="truncate">{cl.name}</span>
                          </label>
                        );
                      })}
                      {clients.length === 0 && (
                        <div className="text-slate-500 col-span-full p-2">
                          No clients registered in Client Master yet.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {editingUser.clientAllocation?.mode === 'group' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {clientGroups.length === 0 ? (
                      <div className="text-slate-500 p-2">
                        No Client Groups defined yet in Centralized Client Master.
                      </div>
                    ) : (
                      clientGroups.map((grp) => {
                        const checked = (editingUser.clientAllocation?.clientGroupIds || []).includes(
                          grp.id
                        );
                        return (
                          <label
                            key={grp.id}
                            className="flex items-center gap-2 p-2 rounded bg-white border border-slate-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const prev = editingUser.clientAllocation?.clientGroupIds || [];
                                const next = e.target.checked
                                  ? [...prev, grp.id]
                                  : prev.filter((x) => x !== grp.id);
                                setEditingUser({
                                  ...editingUser,
                                  clientAllocation: {
                                    ...editingUser.clientAllocation!,
                                    clientGroupIds: next,
                                  },
                                });
                              }}
                            />
                            <span className="font-bold">{grp.groupName}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                )}

                {editingUser.clientAllocation?.mode === 'department' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {distinctDepartments.map((dept) => {
                      const checked = (editingUser.clientAllocation?.departments || []).includes(
                        dept
                      );
                      return (
                        <label
                          key={dept}
                          className="flex items-center gap-2 p-2 rounded bg-white border border-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const prev = editingUser.clientAllocation?.departments || [];
                              const next = e.target.checked
                                ? [...prev, dept]
                                : prev.filter((x) => x !== dept);
                              setEditingUser({
                                ...editingUser,
                                clientAllocation: {
                                  ...editingUser.clientAllocation!,
                                  departments: next,
                                },
                              });
                            }}
                          />
                          <span className="font-semibold">{dept}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {editingUser.clientAllocation?.mode === 'assigned_only' && (
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600">
                    Automatically grants access ONLY to clients whose Relationship Meta assigns{' '}
                    <strong>{editingUser.name || editingUser.username || 'this user'}</strong> as
                    Manager, Team Leader, Relationship Manager, or Assigned Article.
                  </div>
                )}

                {editingUser.clientAllocation?.mode === 'all' && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>All current and future firm clients are accessible within allocated suites.</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingUser
                    ? 'Saving Governance...'
                    : isNewUser
                    ? 'Provision User & Create Dashboard'
                    : 'Save & Refresh Security Tokens'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN RE-AUTH MODAL */}
      {reauthModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 border-t-4 border-t-[#881337] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-[#fff1f2] border-b border-[#fecdd3] flex items-center justify-between">
              <strong className="text-sm text-[#881337] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" /> Security Re-Authentication Required
              </strong>
              <button type="button" onClick={() => setReauthModal(null)} className="cursor-pointer text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setReauthBusy(true);
                try {
                  const res = await verifyGovernanceReauthApi(reauthPassword);
                  if (!res.success) {
                    onNotify(res.error || 'Password verification failed.', 'error');
                    return;
                  }
                  const fn = reauthModal.onVerified;
                  setReauthModal(null);
                  await fn();
                } finally {
                  setReauthBusy(false);
                }
              }}
              className="p-4 space-y-3"
            >
              <div className="font-bold text-[#0f2145]">{reauthModal.title}</div>
              <p className="text-[11px] text-slate-600">{reauthModal.description}</p>
              <label className="flex flex-col gap-1">
                <span className="font-bold">Enter Your Administrator Password *</span>
                <input
                  type="password"
                  required
                  autoFocus
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="Enter active administrator password"
                  className="border border-slate-300 rounded-lg p-2 font-mono"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setReauthModal(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reauthBusy}
                  className="px-4 py-1.5 rounded-lg bg-[#881337] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {reauthBusy ? 'Verifying...' : 'Verify & Execute'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
