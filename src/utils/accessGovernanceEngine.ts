import {
  AppState,
  AppUser,
  AppUserRole,
  ClientAllocationProfile,
  ClientMaster,
  DashboardCardConfig,
  DashboardConfigVersionSnapshot,
  DashboardItemPermissionState,
  DashboardSectionId,
  DashboardShortcutConfig,
  DashboardTemplateRecord,
  DashboardWidgetConfig,
  DocumentAccessLevel,
  GovernanceAccountStatus,
  GovernanceAuditLogEntry,
  GovernanceFeaturePermissionKey,
  GovernanceSecurityPolicy,
  ManagedSuiteId,
  PayrollRoleCategory,
  SuiteFeaturePermissionMap,
  SuiteId,
  UserDashboardConfig,
  UserDesignationKey,
  AiDepartmentCode,
  AiUserWorkforceAccess,
  AiWorkforcePolicy,
} from '../types';
import { AI_WORKFORCE_DEPARTMENTS } from '../types/aiWorkforce';
import { SUITE_REGISTRY, isUserAuthorizedForSuite } from '../config/suiteRegistry';
import { WELCOME_FREQUENT_SHORTCUTS } from '../config/suiteMenus';

export const ALL_MANAGED_SUITE_IDS: ManagedSuiteId[] = SUITE_REGISTRY.map((s) => s.id);

export const GOVERNANCE_FEATURE_PERMISSIONS: Array<{
  key: GovernanceFeaturePermissionKey;
  label: string;
  group: 'Core Access' | 'Documents & Exchange' | 'Computation & Recon' | 'Approvals & Admin';
  description: string;
}> = [
  { key: 'view', label: 'View', group: 'Core Access', description: 'Open screens & inspect records in suite' },
  { key: 'create', label: 'Create', group: 'Core Access', description: 'Create new entries, returns, vouchers or masters' },
  { key: 'edit', label: 'Edit', group: 'Core Access', description: 'Modify existing drafts and records' },
  { key: 'delete', label: 'Delete', group: 'Core Access', description: 'Remove or purge records inside suite' },
  { key: 'upload', label: 'Upload', group: 'Documents & Exchange', description: 'Upload XML/JSON/Excel/PDF source files' },
  { key: 'download', label: 'Download', group: 'Documents & Exchange', description: 'Download stored files, JSON & packages' },
  { key: 'print', label: 'Print', group: 'Documents & Exchange', description: 'Print working papers, schedules & summaries' },
  { key: 'export', label: 'Export', group: 'Documents & Exchange', description: 'Export Excel, PDF, DOCX, XML or FVU packs' },
  { key: 'calculate', label: 'Calculate', group: 'Computation & Recon', description: 'Run tax, depreciation & payroll calculations' },
  { key: 'reconcile', label: 'Reconcile', group: 'Computation & Recon', description: 'Run 2B, 26AS, AIS & BRS matching' },
  { key: 'prepare', label: 'Prepare', group: 'Computation & Recon', description: 'Stage returns, vouchers & compliance filings' },
  { key: 'submit', label: 'Submit / File', group: 'Approvals & Admin', description: 'Mark filings submitted or trigger portal handoff' },
  { key: 'approve', label: 'Approve', group: 'Approvals & Admin', description: 'Maker-checker approval & sign-off authority' },
  { key: 'reject', label: 'Reject / Return', group: 'Approvals & Admin', description: 'Reject drafts or send back for correction' },
  { key: 'generateReports', label: 'Generate Reports', group: 'Approvals & Admin', description: 'Compile MIS, Schedule III & statutory reports' },
  { key: 'viewHistory', label: 'View History', group: 'Approvals & Admin', description: 'Inspect version history & audit trail logs' },
  { key: 'manageRecords', label: 'Manage Records', group: 'Approvals & Admin', description: 'Bulk organize, tag, lock & archive suite records' },
  { key: 'manageSettings', label: 'Manage Settings', group: 'Approvals & Admin', description: 'Configure suite-level policies & rules' },
  { key: 'prepareChallan', label: 'Prepare Challan', group: 'Computation & Recon', description: 'Prepare Income Tax 280, TDS 281 & GST PMT-06 challans' },
  { key: 'reviewChallan', label: 'Review Challan', group: 'Approvals & Admin', description: 'Review & stage prepared tax challans for portal payment' },
  { key: 'authorizePayment', label: 'Authorize Portal Payment', group: 'Approvals & Admin', description: 'Initiate official portal payment handoff & verify CIN/CPIN' },
  { key: 'viewPaymentReceipts', label: 'View Payment Receipts', group: 'Documents & Exchange', description: 'Inspect & download verified tax challan payment receipts' },
  { key: 'manageLdcCertificates', label: 'Manage LDC Certificates', group: 'Computation & Recon', description: 'Create, validate, link & export Sec 197/195 Lower Deduction Certificates' },
  { key: 'exportPaymentReports', label: 'Export Payment Reports', group: 'Documents & Exchange', description: 'Export Challan Payment & LDC utilisation Excel/PDF registers' },
  { key: 'manageConsolidatedFiles', label: 'Manage Consolidated Files', group: 'Computation & Recon', description: 'Upload, decrypt & inspect TRACES Consolidated Files' },
  { key: 'manageJustificationDefaults', label: 'Manage Justification Defaults', group: 'Computation & Recon', description: 'Analyse Justification Reports, update 9-stage resolution & verify closure' },
  { key: 'prepareCorrections', label: 'Prepare C-Corrections', group: 'Computation & Recon', description: 'Prepare non-mutating TDS correction proposals in Conso & Rectification workspace' },
  { key: 'approveReconciliations', label: 'Approve & Post Reconciliations', group: 'Approvals & Admin', description: 'Approve preview batches in Master Tax Reconciliation transfer queue' },
  { key: 'manageStatutorySchemas', label: 'Manage Statutory Schemas', group: 'Approvals & Admin', description: 'Configure Act 1961 / Act 2025 official return schema versions & spec availability' },
  { key: 'accessPortalWorkflows', label: 'Access Portal Workflows', group: 'Approvals & Admin', description: 'Launch TRACES, Protean & Income Tax portal compliance handoffs' },
];

export const DEFAULT_SECTION_ORDER: DashboardSectionId[] = [
  'hero',
  'kpis',
  'spotlights',
  'quickShortcuts',
  'widgets',
  'suitesGrid',
  'notifications',
];

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  { widgetId: 'kpiActiveEntities', label: 'Active Entities & Clients', order: 0, size: 'sm', permissionState: 'Interactive', visible: true },
  { widgetId: 'kpiOpenDeadlines', label: 'Due Dates & Filings Open', order: 1, size: 'sm', permissionState: 'Interactive', visible: true },
  { widgetId: 'kpiTaxableTurnover', label: 'Taxable Turnover & Gross Income', order: 2, size: 'sm', permissionState: 'Visible', visible: true },
  { widgetId: 'kpiPendingTasks', label: 'Pending Practice Tasks', order: 3, size: 'sm', permissionState: 'Interactive', visible: true },
  { widgetId: 'spotlightClientMaster', label: 'Centralized Client Master Spotlight', order: 4, size: 'md', permissionState: 'Interactive', visible: true },
  { widgetId: 'spotlightDocumentRepo', label: 'Document Repository Spotlight', order: 5, size: 'md', permissionState: 'Interactive', visible: true },
  { widgetId: 'calendarDeadlines', label: 'Statutory Compliance Deadlines', order: 6, size: 'md', permissionState: 'Visible', visible: true },
  { widgetId: 'taskWorkload', label: 'Active Workload & Overdue Tracker', order: 7, size: 'md', permissionState: 'Interactive', visible: true },
  { widgetId: 'recentRecords', label: 'Recently Accessed Records', order: 8, size: 'sm', permissionState: 'Visible', visible: true },
];

export function createEmptySuiteAccess(): AppUser['suiteAccess'] {
  return {
    gst: false,
    incometax: false,
    tds: false,
    utilities: false,
    accounting: false,
    banking: false,
    proformas: false,
    audit: false,
    payroll: false,
    mis: false,
    global_tax: false,
    company_tax: false,
    updates: false,
  };
}

export function createFullSuiteAccess(): AppUser['suiteAccess'] {
  return {
    gst: true,
    incometax: true,
    tds: true,
    utilities: true,
    accounting: true,
    banking: true,
    proformas: true,
    audit: true,
    payroll: true,
    mis: true,
    global_tax: true,
    company_tax: true,
    updates: true,
  };
}

export function isSuperAdminUser(user?: Pick<AppUser, 'role' | 'roleCategory'> | null): boolean {
  if (!user) return false;
  return user.role === 'Super Admin' || user.roleCategory === 'Super Admin';
}

export function isAdminUser(user?: Pick<AppUser, 'role' | 'roleCategory'> | null): boolean {
  if (!user) return false;
  return (
    user.role === 'Super Admin' ||
    user.role === 'Admin' ||
    user.roleCategory === 'Super Admin' ||
    user.roleCategory === 'Admin'
  );
}

export function isClientLoginUser(
  user?: Pick<AppUser, 'designationTemplate' | 'designation'> | null
): boolean {
  if (!user) return false;
  if (user.designationTemplate === 'client_login') return true;
  return String(user.designation || '').trim().toLowerCase() === 'client login';
}

export const ALL_AI_DEPARTMENT_CODES: AiDepartmentCode[] = AI_WORKFORCE_DEPARTMENTS.map((d) => d.code);

export function getDefaultAiWorkforceAccessForRole(
  role?: AppUserRole | string
): AiUserWorkforceAccess {
  const r = String(role || 'Articles').trim();
  if (r === 'Super Admin' || r === 'Admin') {
    return {
      enabled: true,
      maxAutonomyLevel: 3,
      allowedDepartments: [...ALL_AI_DEPARTMENT_CODES],
      canApproveStage3: true,
      canAuthorizeStage4: true,
      dailyJobLimit: 250,
      monthlyTokenQuota: 2_500_000,
    };
  }
  if (r === 'Manager' || r === 'Reviewer') {
    return {
      enabled: true,
      maxAutonomyLevel: 2,
      allowedDepartments: [...ALL_AI_DEPARTMENT_CODES],
      canApproveStage3: true,
      canAuthorizeStage4: false,
      dailyJobLimit: 100,
      monthlyTokenQuota: 1_000_000,
    };
  }
  if (r === 'Team Leader') {
    return {
      enabled: true,
      maxAutonomyLevel: 2,
      allowedDepartments: ALL_AI_DEPARTMENT_CODES.filter((d) => d !== 'O_QUALITY_CONTROL'),
      canApproveStage3: false,
      canAuthorizeStage4: false,
      dailyJobLimit: 60,
      monthlyTokenQuota: 500_000,
    };
  }
  return {
    enabled: true,
    maxAutonomyLevel: 1,
    allowedDepartments: ['H_DOC_INTEL', 'G_ACCOUNTING', 'A_INCOME_TAX', 'B_GST', 'C_TDS_TCS'],
    canApproveStage3: false,
    canAuthorizeStage4: false,
    dailyJobLimit: 30,
    monthlyTokenQuota: 200_000,
  };
}

export function resolveUserAiWorkforceAccess(user?: AppUser | null): AiUserWorkforceAccess {
  if (!user) {
    return {
      enabled: false,
      maxAutonomyLevel: 1,
      allowedDepartments: [],
      canApproveStage3: false,
      canAuthorizeStage4: false,
      dailyJobLimit: 0,
      monthlyTokenQuota: 0,
    };
  }
  if (isSuperAdminUser(user)) {
    return getDefaultAiWorkforceAccessForRole('Super Admin');
  }
  const base = getDefaultAiWorkforceAccessForRole(user.role);
  if (!user.aiWorkforceAccess) return base;
  return {
    ...base,
    ...user.aiWorkforceAccess,
    allowedDepartments: Array.isArray(user.aiWorkforceAccess.allowedDepartments)
      ? user.aiWorkforceAccess.allowedDepartments
      : base.allowedDepartments,
  };
}

export function isUserAuthorizedForAiDepartment(
  user: AppUser | null | undefined,
  deptCode: AiDepartmentCode
): boolean {
  if (!user) return false;
  if (resolveUserAccountStatus(user) !== 'Active' || !user.active || user.canLogin === false) {
    return false;
  }
  const access = resolveUserAiWorkforceAccess(user);
  if (!access.enabled) return false;
  if (isSuperAdminUser(user) || isAdminUser(user)) return true;
  if (!access.allowedDepartments.includes(deptCode)) return false;
  const meta = AI_WORKFORCE_DEPARTMENTS.find((d) => d.code === deptCode);
  if (meta && meta.linkedSuiteId !== 'cross_suite') {
    return isUserAuthorizedForSuite(user, meta.linkedSuiteId).authorized;
  }
  return true;
}

export function defaultAiWorkforcePolicy(): AiWorkforcePolicy {
  return {
    defaultMaxAutonomyLevel: 2,
    requirePartnerStage4SignOff: true,
    redactPiiBeforeModel: true,
    dailyFirmTokenBudget: 5_000_000,
    updatedAt: new Date().toISOString(),
    updatedBy: 'System',
  };
}

export function resolveUserAccountStatus(user?: Partial<AppUser> | null): GovernanceAccountStatus {
  if (!user) return 'Suspended';
  if (user.accountStatus) return user.accountStatus;
  if (!user.active || user.canLogin === false) return 'Suspended';
  return 'Active';
}

export function isUserAccountLoginAllowed(user?: Partial<AppUser> | null): {
  allowed: boolean;
  reason?: string;
} {
  if (!user) return { allowed: false, reason: 'Operator account not found.' };
  const status = resolveUserAccountStatus(user);
  if (status === 'Pending Setup') {
    return {
      allowed: false,
      reason: 'Account is Pending Setup. Administrator must allocate suites and activate login first.',
    };
  }
  if (status === 'Suspended' || !user.active || user.canLogin === false) {
    return {
      allowed: false,
      reason: 'Account is Suspended. Contact Practice Administrator to re-activate access.',
    };
  }
  if (status === 'Locked') {
    return {
      allowed: false,
      reason: 'Account is Locked due to security policy or failed sign-in attempts.',
    };
  }
  if (user.permissionDuration === 'Temporary' && user.permissionExpiresAt) {
    const expMs = new Date(user.permissionExpiresAt).getTime();
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(user.permissionExpiresAt);
    const adjusted = isDateOnly ? expMs + 24 * 60 * 60 * 1000 - 1 : expMs;
    if (!Number.isNaN(adjusted) && Date.now() > adjusted) {
      return {
        allowed: false,
        reason: 'Temporary workspace access has expired. Request renewal from Administrator.',
      };
    }
  }
  return { allowed: true };
}

export function countActiveSuperAdmins(users: AppUser[] = []): number {
  return users.filter(
    (u) => isSuperAdminUser(u) && resolveUserAccountStatus(u) === 'Active' && u.active && u.canLogin !== false
  ).length;
}

export function canActorManageTargetUser(params: {
  actor: AppUser | null | undefined;
  target?: AppUser | null;
  allUsers?: AppUser[];
  nextRole?: AppUserRole;
  nextStatus?: GovernanceAccountStatus;
  actionType?: 'create' | 'edit' | 'delete' | 'suspend' | 'password_reset';
}): { allowed: boolean; reason?: string } {
  const { actor, target, allUsers = [], nextRole, nextStatus, actionType = 'edit' } = params;
  if (!actor || !isAdminUser(actor) || resolveUserAccountStatus(actor) !== 'Active') {
    return { allowed: false, reason: 'Active Administrator privileges are required.' };
  }
  const actorIsSuper = isSuperAdminUser(actor);
  const targetIsAdminOrSuper = target ? isAdminUser(target) : false;
  const targetIsSuper = target ? isSuperAdminUser(target) : false;

  if (!actorIsSuper) {
    if (targetIsAdminOrSuper) {
      return {
        allowed: false,
        reason: 'Security Policy: Only a Super Admin can modify, suspend, or reset Admin / Super Admin accounts.',
      };
    }
    if (nextRole === 'Admin' || nextRole === 'Super Admin') {
      return {
        allowed: false,
        reason: 'Security Policy: Only a Super Admin can create or promote users to Admin or Super Admin.',
      };
    }
  }

  if (target && target.id === actor.id && (actionType === 'delete' || actionType === 'suspend' || nextStatus === 'Suspended')) {
    return {
      allowed: false,
      reason: 'You cannot delete or suspend your own active administrator account.',
    };
  }

  if (target && targetIsSuper) {
    const activeSupers = countActiveSuperAdmins(allUsers);
    const demotingSuper = nextRole && nextRole !== 'Super Admin';
    const disablingSuper =
      actionType === 'delete' ||
      actionType === 'suspend' ||
      (nextStatus && nextStatus !== 'Active');
    if (activeSupers <= 1 && (demotingSuper || disablingSuper)) {
      return {
        allowed: false,
        reason: 'Last Super Admin Protection: At least one active Super Admin account must remain.',
      };
    }
  }

  return { allowed: true };
}

export function getAllocatedSuiteIds(user?: AppUser | null): ManagedSuiteId[] {
  if (!user) return [];
  return SUITE_REGISTRY.filter((s) => isUserAuthorizedForSuite(user, s.id).authorized).map((s) => s.id);
}

export function getDefaultFeaturePermissionsForRole(role?: AppUserRole | string): SuiteFeaturePermissionMap {
  const r = String(role || 'Articles').trim();
  if (r === 'Super Admin' || r === 'Admin') {
    const all: SuiteFeaturePermissionMap = {};
    GOVERNANCE_FEATURE_PERMISSIONS.forEach((p) => {
      all[p.key] = true;
    });
    return all;
  }
  if (r === 'Manager' || r === 'Reviewer') {
    return {
      view: true,
      create: true,
      edit: true,
      delete: false,
      upload: true,
      download: true,
      print: true,
      export: true,
      calculate: true,
      reconcile: true,
      prepare: true,
      submit: true,
      approve: true,
      reject: true,
      generateReports: true,
      viewHistory: true,
      manageRecords: true,
      manageSettings: false,
      prepareChallan: true,
      reviewChallan: true,
      authorizePayment: false,
      viewPaymentReceipts: true,
      manageLdcCertificates: true,
      exportPaymentReports: true,
      manageConsolidatedFiles: true,
      manageJustificationDefaults: true,
      prepareCorrections: true,
      approveReconciliations: true,
      manageStatutorySchemas: false,
      accessPortalWorkflows: true,
    };
  }
  if (r === 'Team Leader') {
    return {
      view: true,
      create: true,
      edit: true,
      delete: false,
      upload: true,
      download: true,
      print: true,
      export: true,
      calculate: true,
      reconcile: true,
      prepare: true,
      submit: false,
      approve: false,
      reject: false,
      generateReports: true,
      viewHistory: true,
      manageRecords: false,
      manageSettings: false,
      prepareChallan: true,
      reviewChallan: true,
      authorizePayment: false,
      viewPaymentReceipts: true,
      manageLdcCertificates: false,
      exportPaymentReports: true,
      manageConsolidatedFiles: true,
      manageJustificationDefaults: true,
      prepareCorrections: true,
      approveReconciliations: false,
      manageStatutorySchemas: false,
      accessPortalWorkflows: true,
    };
  }
  return {
    view: true,
    create: false,
    edit: true,
    delete: false,
    upload: true,
    download: false,
    print: true,
    export: false,
    calculate: true,
    reconcile: true,
    prepare: true,
    submit: false,
    approve: false,
    reject: false,
    generateReports: false,
    viewHistory: false,
    manageRecords: false,
    manageSettings: false,
    prepareChallan: false,
    reviewChallan: false,
    authorizePayment: false,
    viewPaymentReceipts: false,
    manageLdcCertificates: false,
    exportPaymentReports: false,
    manageConsolidatedFiles: r === 'Staff',
    manageJustificationDefaults: r === 'Staff',
    prepareCorrections: r === 'Staff',
    approveReconciliations: false,
    manageStatutorySchemas: false,
    accessPortalWorkflows: false,
  };
}

export function hasSuiteFeaturePermission(
  user: AppUser | null | undefined,
  suiteId: ManagedSuiteId,
  feature: GovernanceFeaturePermissionKey
): boolean {
  if (!user) return false;
  if (!isUserAuthorizedForSuite(user, suiteId).authorized) return false;
  if (isSuperAdminUser(user)) return true;

  const explicitSuiteMap = user.suitePermissions?.[suiteId];
  if (explicitSuiteMap && explicitSuiteMap[feature] !== undefined) {
    return Boolean(explicitSuiteMap[feature]);
  }

  // Compatibility bridge to legacy actionPermissions & clientPermissions
  if (user.actionPermissions) {
    if (feature === 'view') return Boolean(user.actionPermissions.view);
    if (feature === 'create') return Boolean(user.actionPermissions.add);
    if (feature === 'edit') return Boolean(user.actionPermissions.edit);
    if (feature === 'delete') return Boolean(user.actionPermissions.delete);
    if (feature === 'approve') return Boolean(user.actionPermissions.approve);
    if (feature === 'print') return Boolean(user.actionPermissions.print);
    if (feature === 'download' || feature === 'export') return Boolean(user.actionPermissions.download);
  }
  if (suiteId === 'utilities' && user.clientPermissions) {
    if (feature === 'create') return Boolean(user.clientPermissions.createClient);
    if (feature === 'edit') return Boolean(user.clientPermissions.editClient);
    if (feature === 'delete') return Boolean(user.clientPermissions.deleteClient);
    if (feature === 'upload') return Boolean(user.clientPermissions.uploadDocuments);
    if (feature === 'download') return Boolean(user.clientPermissions.downloadDocuments);
    if (feature === 'approve') return Boolean(user.clientPermissions.approveClientMasterChanges);
    if (feature === 'viewHistory') return Boolean(user.clientPermissions.viewClientAuditLogs);
  }

  const defaults = getDefaultFeaturePermissionsForRole(user.role);
  return Boolean(defaults[feature]);
}

export function resolveEffectiveAllowedClientCodes(
  user: AppUser | null | undefined,
  state?: Partial<AppState> | null
): 'ALL' | Set<string> {
  if (!user) return new Set<string>();
  const clientPortalOnly = isClientLoginUser(user);
  if (!clientPortalOnly && isSuperAdminUser(user)) return 'ALL';

  const alloc = user.clientAllocation;
  const clients: ClientMaster[] = Array.isArray(state?.clients) ? state.clients : [];

  if (clientPortalOnly) {
    // Fail-closed: Client Login can NEVER see all practice clients
    const out = new Set<string>();
    const codes = alloc?.clientCodes?.length ? alloc.clientCodes : user.allowedClientCodes || [];
    codes.forEach((c) => {
      const clean = String(c).trim().toUpperCase();
      if (clean) out.add(clean);
    });
    return out;
  }

  if (!alloc) {
    if (isAdminUser(user) && (!Array.isArray(user.allowedClientCodes) || user.allowedClientCodes.length === 0)) {
      return 'ALL';
    }
    const legacy = Array.isArray(user.allowedClientCodes) ? user.allowedClientCodes : [];
    return new Set(legacy.map((c) => String(c).trim().toUpperCase()).filter(Boolean));
  }

  if (alloc.mode === 'all') {
    return 'ALL';
  }

  const out = new Set<string>();
  if (alloc.mode === 'selected') {
    const src = alloc.clientCodes?.length ? alloc.clientCodes : user.allowedClientCodes || [];
    src.forEach((c) => {
      const clean = String(c).trim().toUpperCase();
      if (clean) out.add(clean);
    });
    return out;
  }

  const addExplicitSelfOrExtraCodes = (set: Set<string>) => {
    const src = alloc.clientCodes?.length ? alloc.clientCodes : user.allowedClientCodes || [];
    src.forEach((c) => {
      const clean = String(c).trim().toUpperCase();
      if (clean) set.add(clean);
    });
    (user.allowedClientCodes || []).forEach((c) => {
      const clean = String(c).trim().toUpperCase();
      if (clean) set.add(clean);
    });
    clients.forEach((cl: any) => {
      if (cl?.createdByUserId && cl.createdByUserId === user.id && cl.code) {
        set.add(String(cl.code).trim().toUpperCase());
      }
    });
  };

  if (alloc.mode === 'group') {
    const groupIds = new Set((alloc.clientGroupIds || []).map((g) => String(g).trim()));
    const groups = Array.isArray(state?.clientGroups) ? state.clientGroups : [];
    groups.forEach((g) => {
      if (groupIds.has(g.id) || groupIds.has(g.groupName)) {
        const codes: string[] = Array.isArray(g.memberClientCodes)
          ? g.memberClientCodes
          : Array.isArray((g as any).clientCodes)
          ? (g as any).clientCodes
          : [];
        codes.forEach((c: string) => {
          const clean = String(c).trim().toUpperCase();
          if (clean) out.add(clean);
        });
      }
    });
    clients.forEach((cl) => {
      const grp = cl.relationshipMeta?.clientGroupName || '';
      if (grp && groupIds.has(grp)) {
        out.add(String(cl.code).trim().toUpperCase());
      }
    });
    addExplicitSelfOrExtraCodes(out);
    return out;
  }

  if (alloc.mode === 'department') {
    const depts = new Set((alloc.departments || []).map((d) => String(d).trim().toLowerCase()).filter(Boolean));
    clients.forEach((cl) => {
      const cats = [
        cl.category,
        cl.constitutionCategory,
        cl.relationshipMeta?.clientGroupName,
      ]
        .filter(Boolean)
        .map((x) => String(x).trim().toLowerCase());
      if (cats.some((cat) => depts.has(cat))) {
        out.add(String(cl.code).trim().toUpperCase());
      }
    });
    addExplicitSelfOrExtraCodes(out);
    return out;
  }

  if (alloc.mode === 'assigned_only') {
    const tokens = new Set(
      [user.id, user.name, user.username, user.empCode]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase())
    );
    clients.forEach((cl) => {
      const rel = cl.relationshipMeta;
      if (!rel) return;
      const articlesList = Array.isArray(rel.assignedArticles)
        ? rel.assignedArticles
        : typeof rel.assignedArticles === 'string'
        ? rel.assignedArticles.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
        : [];
      const assigned = [
        rel.assignedManager,
        rel.assignedTeamLeader,
        rel.relationshipManager,
        ...articlesList,
      ]
        .filter(Boolean)
        .map((x) => String(x).trim().toLowerCase());
      if (assigned.some((a) => tokens.has(a))) {
        out.add(String(cl.code).trim().toUpperCase());
      }
    });
    addExplicitSelfOrExtraCodes(out);
    return out;
  }

  addExplicitSelfOrExtraCodes(out);
  return out;
}

export function isClientCodeAllowedForUser(
  user: AppUser | null | undefined,
  state: Partial<AppState> | null | undefined,
  clientCode?: string
): boolean {
  const clean = String(clientCode || '').trim().toUpperCase();
  const allowed = resolveEffectiveAllowedClientCodes(user, state);
  if (allowed === 'ALL') return true;
  if (!clean) return false;
  return allowed.has(clean);
}

export function filterClientScopedList<T extends Record<string, any>>(
  list: T[] | undefined,
  allowed: 'ALL' | Set<string>,
  allowEmptyCode = false
): T[] {
  if (!Array.isArray(list)) return [];
  if (allowed === 'ALL') return list;
  return list.filter((item) => {
    const raw = String(item?.code || item?.clientCode || '').trim().toUpperCase();
    if (!raw) return allowEmptyCode;
    return allowed.has(raw);
  });
}

function maskUserSafe(u: AppUser): AppUser {
  return {
    ...u,
    password: '••••••••',
  };
}

export function filterAppStateForUser(state: AppState, user: AppUser | null | undefined): AppState {
  if (!user) return state;
  const admin = isAdminUser(user);
  const superAdmin = isSuperAdminUser(user);
  const allowed = resolveEffectiveAllowedClientCodes(user, state);
  const hasSuite = (s: ManagedSuiteId) =>
    superAdmin || isUserAuthorizedForSuite(user, s).authorized;

  const clientScoped = <T extends Record<string, any>>(arr: T[] | undefined, allowEmpty = false) =>
    filterClientScopedList(arr, allowed, allowEmpty);

  // For Admin/SuperAdmin: return users cleanly masked, keeping governance collections intact
  if (admin) {
    const maskedUsers = (state.appUsers || []).map(maskUserSafe);
    if (allowed === 'ALL') {
      return {
        ...state,
        appUsers: maskedUsers,
      };
    }
    return {
      ...state,
      clients: clientScoped(state.clients),
      deductors: clientScoped(state.deductors),
      records: clientScoped(state.records),
      documents: clientScoped(state.documents, true),
      centralDocuments: clientScoped(state.centralDocuments),
      clientPortalCredentials: clientScoped(state.clientPortalCredentials),
      clientChangeApprovals: clientScoped(state.clientChangeApprovals),
      gstReturns: clientScoped(state.gstReturns),
      itrFilings: clientScoped(state.itrFilings),
      taxComputations: clientScoped(state.taxComputations),
      documentIntelligenceRecords: clientScoped(state.documentIntelligenceRecords, true),
      documentReconciliations: clientScoped(state.documentReconciliations, true),
      accountingVouchers: clientScoped(state.accountingVouchers),
      tdsInvoices: clientScoped(state.tdsInvoices),
      tdsInvoiceDeductees: clientScoped(state.tdsInvoiceDeductees),
      ldcCertificates: clientScoped(state.ldcCertificates),
      unifiedChallans: clientScoped(state.unifiedChallans),
      challanAuditLogs: clientScoped(state.challanAuditLogs),
      form141Schedules: clientScoped(state.form141Schedules),
      form142VdaEntries: clientScoped(state.form142VdaEntries),
      tracesConsolidatedFiles: clientScoped(state.tracesConsolidatedFiles),
      justificationReports: clientScoped(state.justificationReports),
      masterTaxReconciliationRuns: clientScoped(state.masterTaxReconciliationRuns),
      masterReconTransfers: clientScoped(state.masterReconTransfers),
      appUsers: maskedUsers,
    };
  }

  // Non-Admin Strict Scope Isolation:
  // 1. Hide all other users' profiles & dashboard configs
  // 2. Strip unallocated suite collections completely
  // 3. Restrict all remaining client-scoped records to allocated clients only
  const clientPortalOnly = isClientLoginUser(user);
  const docAccessNone = user.documentAccessLevel === 'None';
  const ownResolvedDashboard = resolveUserDashboardConfig(user, state);
  const userMatchTokens = new Set(
    [user.id, user.name, user.username, user.empCode].filter(Boolean).map((x) => String(x).toLowerCase())
  );

  return {
    ...state,
    clients: clientScoped(state.clients),
    clientGroups: clientPortalOnly
      ? []
      : (state.clientGroups || []).map((g) => ({
          ...g,
          memberClientCodes:
            allowed === 'ALL'
              ? g.memberClientCodes
              : (g.memberClientCodes || []).filter((c: string) => allowed.has(String(c).trim().toUpperCase())),
        })),
    clientPortalCredentials: !clientPortalOnly && hasSuite('utilities') ? clientScoped(state.clientPortalCredentials) : [],
    clientChangeApprovals: !clientPortalOnly && hasSuite('utilities') ? clientScoped(state.clientChangeApprovals) : [],
    centralDocuments: docAccessNone ? [] : clientScoped(state.centralDocuments),
    documentAuditLogs:
      !clientPortalOnly && !docAccessNone && hasSuite('utilities')
        ? (state.documentAuditLogs || []).filter((l: any) =>
            allowed === 'ALL' || !l.clientCode || allowed.has(String(l.clientCode).trim().toUpperCase())
          )
        : [],
    deductors: hasSuite('tds') || hasSuite('utilities') ? clientScoped(state.deductors) : [],
    records: hasSuite('tds') ? clientScoped(state.records) : [],
    documents: docAccessNone ? [] : clientScoped(state.documents, false),
    reconItems: hasSuite('tds') ? clientScoped(state.reconItems) : [],
    notices: hasSuite('tds') ? clientScoped(state.notices) : [],
    gstReturns: hasSuite('gst') ? clientScoped(state.gstReturns) : [],
    gstRegistrations: hasSuite('gst') ? clientScoped(state.gstRegistrations) : [],
    gstBranches: hasSuite('gst') ? clientScoped(state.gstBranches) : [],
    gstParties: hasSuite('gst') ? clientScoped(state.gstParties) : [],
    gstChallans: hasSuite('gst') ? clientScoped(state.gstChallans) : [],
    gstNotices: hasSuite('gst') ? clientScoped(state.gstNotices) : [],
    gstImports: hasSuite('gst') ? clientScoped(state.gstImports) : [],
    gstRecon: hasSuite('gst') ? clientScoped(state.gstRecon) : [],
    gstRegisters: hasSuite('gst') ? clientScoped(state.gstRegisters) : [],
    gstLedgers: hasSuite('gst') ? clientScoped(state.gstLedgers) : [],
    gstEInvoices: hasSuite('gst') ? clientScoped(state.gstEInvoices) : [],
    itrFilings: hasSuite('incometax') ? clientScoped(state.itrFilings) : [],
    taxComputations: hasSuite('incometax') ? clientScoped(state.taxComputations) : [],
    itImports: hasSuite('incometax') ? clientScoped(state.itImports) : [],
    documentIntelligenceRecords:
      !docAccessNone && (hasSuite('incometax') || hasSuite('utilities') || hasSuite('banking'))
        ? clientScoped(state.documentIntelligenceRecords, false)
        : [],
    documentBatches:
      !docAccessNone && (hasSuite('incometax') || hasSuite('utilities') || hasSuite('banking'))
        ? (state.documentBatches || []).filter((b) =>
            allowed === 'ALL' || !b.selectedClientCode || b.selectedClientCode === 'AUTO' || allowed.has(String(b.selectedClientCode).trim().toUpperCase())
          )
        : [],
    documentErrorLogs:
      !docAccessNone && (hasSuite('incometax') || hasSuite('utilities') || hasSuite('banking'))
        ? (state.documentErrorLogs || []).filter((err) => {
            const linked = (state.documentIntelligenceRecords || []).find((r) => r.docId === err.docId);
            if (!linked) return allowed === 'ALL';
            return allowed === 'ALL' || (linked.clientCode && allowed.has(String(linked.clientCode).trim().toUpperCase()));
          })
        : [],
    documentReconciliations:
      !docAccessNone && (hasSuite('incometax') || hasSuite('utilities'))
        ? clientScoped(state.documentReconciliations, false)
        : [],
    lossCarryForwards: hasSuite('incometax') ? clientScoped(state.lossCarryForwards) : [],
    itChallans280: hasSuite('incometax') ? clientScoped(state.itChallans280) : [],
    itNotices: hasSuite('incometax') ? clientScoped(state.itNotices) : [],
    tdsCertificates: hasSuite('tds') ? clientScoped(state.tdsCertificates) : [],
    fvuRecords: hasSuite('tds') ? clientScoped(state.fvuRecords) : [],
    tdsInvoices: hasSuite('tds') ? clientScoped(state.tdsInvoices) : [],
    tdsInvoiceDeductees: hasSuite('tds') ? clientScoped(state.tdsInvoiceDeductees) : [],
    ldcCertificates: hasSuite('tds') ? clientScoped(state.ldcCertificates) : [],
    form141Schedules: hasSuite('tds') ? clientScoped(state.form141Schedules) : [],
    form142VdaEntries: hasSuite('tds') ? clientScoped(state.form142VdaEntries) : [],
    tracesConsolidatedFiles: hasSuite('tds') ? clientScoped(state.tracesConsolidatedFiles) : [],
    justificationReports: hasSuite('tds') ? clientScoped(state.justificationReports) : [],
    masterTaxReconciliationRuns:
      hasSuite('tds') || hasSuite('incometax')
        ? clientScoped(state.masterTaxReconciliationRuns)
        : [],
    masterReconTransfers:
      hasSuite('tds') || hasSuite('incometax')
        ? clientScoped(state.masterReconTransfers)
        : [],
    unifiedChallans:
      hasSuite('tds') || hasSuite('gst') || hasSuite('incometax')
        ? clientScoped(state.unifiedChallans).filter((ch) => {
            if (!ch) return false;
            if (ch.challanType === 'Challan 280') return hasSuite('incometax');
            if (ch.challanType === 'Challan 281') return hasSuite('tds');
            if (ch.challanType === 'PMT-06') return hasSuite('gst');
            return false;
          })
        : [],
    challanAuditLogs:
      hasSuite('tds') || hasSuite('gst') || hasSuite('incometax')
        ? clientScoped(state.challanAuditLogs)
        : [],
    accountGroups: hasSuite('accounting') ? clientScoped(state.accountGroups) : [],
    ledgerAccounts: hasSuite('accounting') ? clientScoped(state.ledgerAccounts) : [],
    costCentres: hasSuite('accounting') ? clientScoped(state.costCentres) : [],
    accountingVouchers: hasSuite('accounting') ? clientScoped(state.accountingVouchers) : [],
    accountingImports: hasSuite('accounting') ? clientScoped(state.accountingImports) : [],
    fixedAssets: hasSuite('accounting') ? clientScoped(state.fixedAssets) : [],
    accountingEntries: hasSuite('accounting') || hasSuite('banking') ? clientScoped(state.accountingEntries) : [],
    accountingWorkbench:
      hasSuite('accounting') && state.accountingWorkbench
        ? {
            ...state.accountingWorkbench,
            stagedImports: clientScoped(state.accountingWorkbench.stagedImports),
            scrutinyFindings: clientScoped(state.accountingWorkbench.scrutinyFindings),
            yearEndAdjustments: clientScoped(state.accountingWorkbench.yearEndAdjustments),
            auditWorkpapers: clientScoped(state.accountingWorkbench.auditWorkpapers),
            finalizations: Object.fromEntries(
              Object.entries(state.accountingWorkbench.finalizations || {}).filter(([, fin]) => {
                if (allowed === 'ALL') return true;
                const c = String(fin?.clientCode || '').trim().toUpperCase();
                return c ? allowed.has(c) : false;
              })
            ),
          }
        : undefined,
    proformaRecords: hasSuite('proformas') ? clientScoped(state.proformaRecords) : [],
    auditWorkpapers: hasSuite('audit') ? clientScoped(state.auditWorkpapers) : [],
    auditClauses: hasSuite('audit') ? clientScoped(state.auditClauses) : [],
    msmeEntries: hasSuite('audit') || hasSuite('accounting') ? clientScoped(state.msmeEntries) : [],
    udinRegister: hasSuite('audit') ? clientScoped(state.udinRegister) : [],
    rocFilings: hasSuite('utilities') || hasSuite('company_tax') ? clientScoped(state.rocFilings) : [],
    dscTokens: hasSuite('utilities') ? clientScoped(state.dscTokens) : [],
    feeInvoices: hasSuite('utilities') || hasSuite('mis') ? clientScoped(state.feeInvoices) : [],
    clientComms: hasSuite('utilities') ? clientScoped(state.clientComms) : [],
    complianceTasks: (state.complianceTasks || []).filter((t) => {
      const codeOk = allowed === 'ALL' || (t.code && allowed.has(String(t.code).trim().toUpperCase()));
      const assignedOk = !clientPortalOnly && t.assignedTo && userMatchTokens.has(String(t.assignedTo).trim().toLowerCase());
      return codeOk || assignedOk;
    }),
    bankAccounts: hasSuite('banking') ? clientScoped(state.bankAccounts) : [],
    bankStatementLines: hasSuite('banking') ? clientScoped(state.bankStatementLines) : [],
    bankImportBatches: hasSuite('banking') ? clientScoped(state.bankImportBatches) : [],
    tdsControlItems: hasSuite('tds') ? clientScoped(state.tdsControlItems) : [],
    globalForeignIncomes: hasSuite('global_tax') ? clientScoped(state.globalForeignIncomes) : [],
    residentialAssessments: hasSuite('global_tax') ? clientScoped(state.residentialAssessments) : [],
    ftcComputations: hasSuite('global_tax') ? clientScoped(state.ftcComputations) : [],
    tpTransactions: hasSuite('global_tax') ? clientScoped(state.tpTransactions) : [],
    companyTaxRecords: hasSuite('company_tax') ? clientScoped(state.companyTaxRecords) : [],
    corporateDisallowances: hasSuite('company_tax') ? clientScoped(state.corporateDisallowances) : [],
    boardResolutions: hasSuite('company_tax') ? clientScoped(state.boardResolutions) : [],
    statutoryRegisters: hasSuite('company_tax') ? clientScoped(state.statutoryRegisters) : [],
    payrollEmployees: clientPortalOnly
      ? []
      : hasSuite('payroll')
      ? state.payrollEmployees || []
      : (state.payrollEmployees || []).filter((e) => e.id === user.employeeId || e.linkedUserId === user.id),
    payrollRuns: clientPortalOnly ? [] : hasSuite('payroll') ? state.payrollRuns || [] : [],
    appUsers: [maskUserSafe(user)],
    dashboardConfigs: { [user.id]: ownResolvedDashboard },
    dashboardConfigVersions: clientPortalOnly ? [] : (state.dashboardConfigVersions || []).filter((v) => v.userId === user.id),
    governanceAuditLogs: [],
    activeAuthSessions: (state.activeAuthSessions || []).filter((s) => s.userId === user.id),
    authLoginEvents: (state.authLoginEvents || []).filter((e) => e.userId === user.id),
    failedLoginAttempts: [],
    userActivityAudit: (state.userActivityAudit || []).filter((a) => a.userId === user.id),
  };
}

function buildCardsFromSuiteFlags(
  suiteFlags: Partial<Record<ManagedSuiteId, boolean>>,
  defaultPerm: DashboardItemPermissionState = 'Interactive'
): DashboardCardConfig[] {
  return SUITE_REGISTRY.map((s, idx) => ({
    suiteId: s.id,
    order: idx,
    size: idx < 4 ? 'md' : 'sm',
    permissionState: suiteFlags[s.id] ? defaultPerm : 'Hidden',
    visible: Boolean(suiteFlags[s.id]),
  }));
}

function buildShortcutsFromSuiteFlags(
  suiteFlags: Partial<Record<ManagedSuiteId, boolean>>,
  defaultPerm: DashboardItemPermissionState = 'Interactive'
): DashboardShortcutConfig[] {
  return WELCOME_FREQUENT_SHORTCUTS.map((sc, idx) => ({
    shortcutId: sc.id,
    suiteId: sc.suiteId,
    subTab: sc.subTab,
    label: sc.label,
    subtitle: sc.subtitle,
    order: idx,
    visible: Boolean(suiteFlags[sc.suiteId]),
    permissionState: suiteFlags[sc.suiteId] ? defaultPerm : 'Hidden',
  }));
}

export interface DesignationDashboardSpec {
  key: UserDesignationKey;
  label: string;
  baseRole: AppUserRole;
  roleCategory: PayrollRoleCategory;
  templateId: string;
  defaultLandingSuite: SuiteId;
  docAccessLevel: DocumentAccessLevel;
  defaultSuiteAccess: AppUser['suiteAccess'];
  defaultModules: Record<string, string[]>;
  featurePermissions: SuiteFeaturePermissionMap;
  kpiFocus: string[];
  description: string;
}

function makeSuiteAccessSubset(ids: ManagedSuiteId[]): AppUser['suiteAccess'] {
  const base = createEmptySuiteAccess();
  ids.forEach((id) => {
    (base as Record<string, boolean>)[id] = true;
  });
  return base;
}

export const DESIGNATION_DASHBOARD_MATRIX: Record<UserDesignationKey, DesignationDashboardSpec> = {
  super_admin: {
    key: 'super_admin',
    label: 'Super Admin',
    baseRole: 'Super Admin',
    roleCategory: 'Super Admin',
    templateId: 'tpl-super-admin',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'Full',
    defaultSuiteAccess: createFullSuiteAccess(),
    defaultModules: { all: ['*'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Super Admin'),
    kpiFocus: ['Compliance Rate', 'Firm Revenue & Billing', 'Critical Governance', 'All 13 Suites'],
    description: 'Unrestricted 13-suite executive governance, user management, security & firm telemetry.',
  },
  admin: {
    key: 'admin',
    label: 'Admin',
    baseRole: 'Admin',
    roleCategory: 'Admin',
    templateId: 'tpl-admin-control',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'Full',
    defaultSuiteAccess: createFullSuiteAccess(),
    defaultModules: { utilities: ['clients', 'vault', 'users', 'firm'], mis: ['overview'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Admin'),
    kpiFocus: ['User Governance', 'Security Sessions', 'Master Controls', 'System Settings'],
    description: 'Practice administration, user lifecycle assignment, client master & system configuration.',
  },
  partner_ca: {
    key: 'partner_ca',
    label: 'Partner / CA',
    baseRole: 'Manager',
    roleCategory: 'Manager',
    templateId: 'tpl-partner-ca',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'Full',
    defaultSuiteAccess: makeSuiteAccessSubset([
      'gst', 'incometax', 'tds', 'accounting', 'banking', 'audit', 'proformas', 'company_tax', 'global_tax', 'mis', 'utilities',
    ]),
    defaultModules: { audit: ['workpapers', 'udin'], mis: ['summary'], utilities: ['clients', 'vault'] },
    featurePermissions: { ...getDefaultFeaturePermissionsForRole('Manager'), delete: false, manageSettings: false },
    kpiFocus: ['Partner Sign-Off Queue', 'UDIN & 44AB Approvals', 'Practice Profitability', 'Notice Escalations'],
    description: 'Executive partner sign-off cockpit across Audit, Direct/Indirect Tax, MIS & Client Advisory.',
  },
  practice_manager: {
    key: 'practice_manager',
    label: 'Practice Manager',
    baseRole: 'Manager',
    roleCategory: 'Manager',
    templateId: 'tpl-manager',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'Full',
    defaultSuiteAccess: makeSuiteAccessSubset([
      'accounting', 'incometax', 'gst', 'tds', 'audit', 'proformas', 'mis', 'company_tax', 'global_tax', 'banking', 'utilities',
    ]),
    defaultModules: { utilities: ['clients', 'vault', 'compliance'], mis: ['summary'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Manager'),
    kpiFocus: ['Team Workload', 'Deadline Escalations', 'Client KYC Health', 'MIS Bottlenecks'],
    description: 'Practice-wide operations, team task allocation, SLA monitoring & review approvals.',
  },
  team_leader: {
    key: 'team_leader',
    label: 'Team Leader',
    baseRole: 'Team Leader',
    roleCategory: 'Team Leader',
    templateId: 'tpl-team-leader',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['accounting', 'incometax', 'gst', 'tds', 'proformas', 'banking']),
    defaultModules: { gst: ['returns', 'recon'], incometax: ['itr'], tds: ['filing'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Team Leader'),
    kpiFocus: ['Article Review Queue', 'Due Date Countdown', 'Draft Returns Staged', 'Client Follow-ups'],
    description: 'Mid-tier supervisory desk coordinating draft preparation, reconciliations & article reviews.',
  },
  income_tax_executive: {
    key: 'income_tax_executive',
    label: 'Income Tax Executive',
    baseRole: 'Team Leader',
    roleCategory: 'Team Leader',
    templateId: 'tpl-income-tax-exec',
    defaultLandingSuite: 'incometax',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['incometax', 'global_tax', 'tds', 'utilities']),
    defaultModules: { incometax: ['itr', 'computation', 'ais', 'challan280', 'notices'], utilities: ['vault'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Team Leader'),
    kpiFocus: ['ITR-1 to ITR-7 Pipeline', 'AIS / TIS Recon', 'Advance Tax 280', 'Sec 143(1)/139(9) Notices'],
    description: 'Dedicated Direct Tax desk for ITR 1–7, computations, AIS/26AS recon & CPC notices.',
  },
  gst_executive: {
    key: 'gst_executive',
    label: 'GST Executive',
    baseRole: 'Articles',
    roleCategory: 'Articles',
    templateId: 'tpl-gst-exec',
    defaultLandingSuite: 'gst',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['gst', 'utilities']),
    defaultModules: { gst: ['dashboard', 'returns', 'recon', 'invoices', 'challan', 'notices'], utilities: ['vault'] },
    featurePermissions: { ...getDefaultFeaturePermissionsForRole('Articles'), create: true, export: true },
    kpiFocus: ['GSTR-1/3B Due Filings', '2B ITC Mismatches', 'E-Invoice / EWB', 'ASMT-10 / DRC Notices'],
    description: 'Dedicated Indirect Tax desk for GSTR filings, GSTR-2B ITC matching, E-Way Bill & GST notices.',
  },
  tds_executive: {
    key: 'tds_executive',
    label: 'TDS Executive',
    baseRole: 'Articles',
    roleCategory: 'Articles',
    templateId: 'tpl-tds-exec',
    defaultLandingSuite: 'tds',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['tds', 'payroll']),
    defaultModules: { tds: ['home', 'filing', 'challans', 'fvu', 'certificates', 'notifications'] },
    featurePermissions: { ...getDefaultFeaturePermissionsForRole('Articles'), create: true, export: true },
    kpiFocus: ['Form 138 (24Q)', 'Form 140 (26Q)', 'Form 144 (27Q)', 'Form 143 (27EQ)'],
    description: 'Quarterly withholding tax desk for 138(24Q)/140(26Q)/144(27Q)/143(27EQ), FVU & TRACES.',
  },
  accountant: {
    key: 'accountant',
    label: 'Accountant',
    baseRole: 'Team Leader',
    roleCategory: 'Team Leader',
    templateId: 'tpl-accountant',
    defaultLandingSuite: 'accounting',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['accounting', 'banking', 'gst', 'tds']),
    defaultModules: { accounting: ['vouchers', 'ledgers', 'trialbalance', 'erp_bridge'], banking: ['brs'] },
    featurePermissions: { ...getDefaultFeaturePermissionsForRole('Team Leader'), reconcile: true },
    kpiFocus: ['Voucher Verification', 'Bank BRS Unmatched', 'Tally/Zoho/SAP Sync', 'Schedule III Close'],
    description: 'Full-cycle bookkeeping, BRS, ERP bridge sync, trial balance & statutory preparation.',
  },
  audit_staff: {
    key: 'audit_staff',
    label: 'Audit Staff',
    baseRole: 'Articles',
    roleCategory: 'Articles',
    templateId: 'tpl-audit-staff',
    defaultLandingSuite: 'audit',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['audit', 'proformas', 'accounting']),
    defaultModules: { audit: ['workpapers', 'tax_audit', 'statutory', 'msme43bh', 'udin'], proformas: ['list'] },
    featurePermissions: { ...getDefaultFeaturePermissionsForRole('Articles'), create: true, prepare: true },
    kpiFocus: ['Working Papers Pending', 'Form 3CD Clauses', 'MSME 43B(h)', 'Observation Log'],
    description: 'Statutory, Tax & Internal audit execution with 3CD clause schedules and working papers.',
  },
  company_law_roc_executive: {
    key: 'company_law_roc_executive',
    label: 'Company Law / ROC Executive',
    baseRole: 'Team Leader',
    roleCategory: 'Team Leader',
    templateId: 'tpl-roc-exec',
    defaultLandingSuite: 'company_tax',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['company_tax', 'audit', 'utilities']),
    defaultModules: { company_tax: ['roc', 'mat', 'resolutions', 'registers'], utilities: ['vault'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Team Leader'),
    kpiFocus: ['AOC-4 / MGT-7 Due', 'DIR-3 KYC & DSC Expiry', 'Board Resolutions', 'Statutory Registers'],
    description: 'Corporate governance, MCA/ROC filings, DIN/DSC tracking & secretarial registers.',
  },
  hr_payroll_executive: {
    key: 'hr_payroll_executive',
    label: 'HR & Payroll Executive',
    baseRole: 'Team Leader',
    roleCategory: 'Team Leader',
    templateId: 'tpl-hr-payroll',
    defaultLandingSuite: 'payroll',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: makeSuiteAccessSubset(['payroll', 'tds']),
    defaultModules: { payroll: ['dashboard', 'employees', 'runs', 'attendance', 'statutory'], tds: ['24q'] },
    featurePermissions: getDefaultFeaturePermissionsForRole('Team Leader'),
    kpiFocus: ['Monthly Salary Run', 'PF / ESIC / PT Challans', 'Sec 192 / Cl. 392 TDS', 'Leave & Attendance'],
    description: 'Employee master, attendance payroll runs, PF/ESIC/PT remittances & Form 16/24Q linkage.',
  },
  article_assistant: {
    key: 'article_assistant',
    label: 'Article Assistant',
    baseRole: 'Articles',
    roleCategory: 'Articles',
    templateId: 'tpl-article-denied',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'Upload & View',
    defaultSuiteAccess: createEmptySuiteAccess(),
    defaultModules: {},
    featurePermissions: getDefaultFeaturePermissionsForRole('Articles'),
    kpiFocus: ['Assigned Tasks', 'Uploaded Working Papers', 'Missing Doc Checklist', 'Deadline Tracker'],
    description: 'Default-deny trainee profile granted strictly allocated suites & assigned client files.',
  },
  client_login: {
    key: 'client_login',
    label: 'Client Login',
    baseRole: 'Staff',
    roleCategory: 'Articles',
    templateId: 'tpl-client-login',
    defaultLandingSuite: 'welcome',
    docAccessLevel: 'View Only',
    defaultSuiteAccess: makeSuiteAccessSubset(['utilities']),
    defaultModules: { utilities: ['vault'] },
    featurePermissions: {
      view: true,
      create: false,
      edit: false,
      delete: false,
      upload: true,
      download: true,
      print: true,
      export: false,
      calculate: false,
      reconcile: false,
      prepare: false,
      submit: false,
      approve: false,
      reject: false,
      generateReports: false,
      viewHistory: false,
      manageRecords: false,
      manageSettings: false,
    },
    kpiFocus: ['My Filing Status', 'Pending Approvals & Uploads', 'My Document Vault', 'Notices & Action Needed'],
    description: 'Strict zero-leakage client self-service portal for allocated client entity records only.',
  },
};

export const DESIGNATION_LIST: DesignationDashboardSpec[] = Object.values(DESIGNATION_DASHBOARD_MATRIX);

export function getDesignationMatrixSpec(
  userOrKey?: Pick<AppUser, 'designationTemplate' | 'designation' | 'role'> | UserDesignationKey | null
): DesignationDashboardSpec {
  if (!userOrKey) return DESIGNATION_DASHBOARD_MATRIX.article_assistant;
  if (typeof userOrKey === 'string') {
    return DESIGNATION_DASHBOARD_MATRIX[userOrKey] || DESIGNATION_DASHBOARD_MATRIX.article_assistant;
  }
  if (userOrKey.designationTemplate && DESIGNATION_DASHBOARD_MATRIX[userOrKey.designationTemplate]) {
    return DESIGNATION_DASHBOARD_MATRIX[userOrKey.designationTemplate];
  }
  const norm = String(userOrKey.designation || '').trim().toLowerCase();
  const byLabel = DESIGNATION_LIST.find((d) => d.label.toLowerCase() === norm);
  if (byLabel) return byLabel;
  if (userOrKey.role === 'Super Admin') return DESIGNATION_DASHBOARD_MATRIX.super_admin;
  if (userOrKey.role === 'Admin') return DESIGNATION_DASHBOARD_MATRIX.admin;
  if (userOrKey.role === 'Manager' || userOrKey.role === 'Reviewer') return DESIGNATION_DASHBOARD_MATRIX.practice_manager;
  if (userOrKey.role === 'Team Leader') return DESIGNATION_DASHBOARD_MATRIX.team_leader;
  return DESIGNATION_DASHBOARD_MATRIX.article_assistant;
}

function makeTemplate(params: {
  id: string;
  name: string;
  roleCategory: PayrollRoleCategory;
  designationTemplate?: UserDesignationKey;
  defaultLandingSuite?: SuiteId;
  description: string;
  layoutPreset: DashboardTemplateRecord['layoutPreset'];
  defaultSuiteAccess: Partial<Record<ManagedSuiteId, boolean>>;
  hiddenSections?: DashboardSectionId[];
  hiddenWidgets?: string[];
  showFinancialFigures?: boolean;
  notificationScope?: UserDashboardConfig['notificationScope'];
}): DashboardTemplateRecord {
  const now = '2026-04-01T00:00:00.000Z';
  const hiddenSecSet = new Set(params.hiddenSections || []);
  const hiddenWidSet = new Set(params.hiddenWidgets || []);
  const sectionVisibility = DEFAULT_SECTION_ORDER.reduce((acc, s) => {
    acc[s] = !hiddenSecSet.has(s);
    return acc;
  }, {} as Record<DashboardSectionId, boolean>);

  return {
    id: params.id,
    name: params.name,
    roleCategory: params.roleCategory,
    designationTemplate: params.designationTemplate,
    defaultLandingSuite: params.defaultLandingSuite || 'welcome',
    description: params.description,
    isSystemDefault: true,
    layoutPreset: params.layoutPreset,
    sectionVisibility,
    sectionOrder: [...DEFAULT_SECTION_ORDER],
    defaultSuiteAccess: params.defaultSuiteAccess,
    cards: buildCardsFromSuiteFlags(params.defaultSuiteAccess, 'Interactive'),
    widgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({
      ...w,
      visible: !hiddenWidSet.has(w.widgetId),
      permissionState: hiddenWidSet.has(w.widgetId) ? 'Hidden' : w.permissionState,
    })),
    shortcuts: buildShortcutsFromSuiteFlags(params.defaultSuiteAccess, 'Interactive'),
    summaryPreferences: {
      showFinancialFigures: params.showFinancialFigures ?? true,
      showClientCounts: true,
      showAuditAlerts: true,
      showComplianceClock: true,
      defaultWelcomeGroup: 'all',
    },
    notificationScope: params.notificationScope || 'allocated_suites_only',
    createdAt: now,
    updatedAt: now,
    createdBy: 'System Blueprint',
  };
}

export const DEFAULT_DASHBOARD_TEMPLATES: DashboardTemplateRecord[] = [
  makeTemplate({
    id: 'tpl-super-admin',
    name: 'Partner & Super Admin Command',
    roleCategory: 'Super Admin',
    designationTemplate: 'super_admin',
    defaultLandingSuite: 'welcome',
    description: 'Full 13-suite governance overview, firm KPIs, client master & audit controls.',
    layoutPreset: 'executive',
    defaultSuiteAccess: createFullSuiteAccess(),
    notificationScope: 'all_firm',
  }),
  makeTemplate({
    id: 'tpl-admin-control',
    name: 'Administrator Practice & Security Desk',
    roleCategory: 'Admin',
    designationTemplate: 'admin',
    defaultLandingSuite: 'welcome',
    description: 'User lifecycle governance, suite allocation, portal settings & client vault oversight.',
    layoutPreset: 'executive',
    defaultSuiteAccess: createFullSuiteAccess(),
    notificationScope: 'all_firm',
  }),
  makeTemplate({
    id: 'tpl-partner-ca',
    name: 'Partner / Signing CA Executive Cockpit',
    roleCategory: 'Manager',
    designationTemplate: 'partner_ca',
    defaultLandingSuite: 'welcome',
    description: 'High-level sign-off, UDIN, 44AB tax audit, notices & profitability MIS cockpit.',
    layoutPreset: 'executive',
    defaultSuiteAccess: DESIGNATION_DASHBOARD_MATRIX.partner_ca.defaultSuiteAccess,
    notificationScope: 'all_firm',
  }),
  makeTemplate({
    id: 'tpl-manager',
    name: 'Audit & Tax Manager Overview',
    roleCategory: 'Manager',
    designationTemplate: 'practice_manager',
    defaultLandingSuite: 'welcome',
    description: 'Practice-wide tax, accounting, audit, and team workload management layout.',
    layoutPreset: 'executive',
    defaultSuiteAccess: {
      accounting: true,
      incometax: true,
      gst: true,
      tds: true,
      audit: true,
      proformas: true,
      mis: true,
      company_tax: true,
      global_tax: true,
      banking: true,
    },
    notificationScope: 'allocated_suites_only',
  }),
  makeTemplate({
    id: 'tpl-team-leader',
    name: 'Team Leader Compliance Desk',
    roleCategory: 'Team Leader',
    designationTemplate: 'team_leader',
    defaultLandingSuite: 'welcome',
    description: 'Focused compliance deadlines, return filing suites, and pending task queue.',
    layoutPreset: 'compliance_focus',
    defaultSuiteAccess: {
      accounting: true,
      incometax: true,
      gst: true,
      tds: true,
      proformas: true,
      banking: true,
    },
    hiddenWidgets: ['kpiTaxableTurnover'],
    showFinancialFigures: true,
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-income-tax-exec',
    name: 'Income Tax Executive Desk',
    roleCategory: 'Team Leader',
    designationTemplate: 'income_tax_executive',
    defaultLandingSuite: 'incometax',
    description: 'ITR-1 to ITR-7 filings, AIS/26AS recon, Advance Tax 280 & tax notices.',
    layoutPreset: 'compliance_focus',
    defaultSuiteAccess: { incometax: true, global_tax: true, tds: true, utilities: true },
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-accountant',
    name: 'Accountant & Books Desk',
    roleCategory: 'Team Leader',
    designationTemplate: 'accountant',
    defaultLandingSuite: 'accounting',
    description: 'Double-entry books, bank BRS, Tally/Zoho bridge & GST/TDS return prep.',
    layoutPreset: 'compact',
    defaultSuiteAccess: {
      accounting: true,
      banking: true,
      gst: true,
      tds: true,
    },
    hiddenSections: ['spotlights'],
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-gst-exec',
    name: 'GST Executive Desk',
    roleCategory: 'Articles',
    designationTemplate: 'gst_executive',
    defaultLandingSuite: 'gst',
    description: 'GSTR-1..11, 2B ITC reconciliation, E-Invoice and allocated GST clients only.',
    layoutPreset: 'compact',
    defaultSuiteAccess: { gst: true },
    hiddenSections: ['spotlights'],
    hiddenWidgets: ['kpiTaxableTurnover'],
    showFinancialFigures: false,
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-tds-exec',
    name: 'TDS & Payroll Executive Desk',
    roleCategory: 'Articles',
    designationTemplate: 'tds_executive',
    defaultLandingSuite: 'tds',
    description: 'Quarterly 138(24Q)/140(26Q)/144(27Q)/143(27EQ), Form 16/16A, FVU & ESS.',
    layoutPreset: 'compact',
    defaultSuiteAccess: { tds: true, payroll: true },
    hiddenSections: ['spotlights'],
    hiddenWidgets: ['kpiTaxableTurnover'],
    showFinancialFigures: false,
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-audit-staff',
    name: 'Audit Staff & Working Papers Desk',
    roleCategory: 'Articles',
    designationTemplate: 'audit_staff',
    defaultLandingSuite: 'audit',
    description: 'Statutory Audit, Form 3CD Tax Audit clauses, MSME 43B(h) & Working Papers.',
    layoutPreset: 'compliance_focus',
    defaultSuiteAccess: { audit: true, proformas: true, accounting: true },
    hiddenSections: ['spotlights'],
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-roc-exec',
    name: 'Company Law & ROC Secretarial Desk',
    roleCategory: 'Team Leader',
    designationTemplate: 'company_law_roc_executive',
    defaultLandingSuite: 'company_tax',
    description: 'MCA/ROC AOC-4/MGT-7 filings, DIN/DSC tracking, board resolutions & registers.',
    layoutPreset: 'compliance_focus',
    defaultSuiteAccess: { company_tax: true, audit: true, utilities: true },
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-hr-payroll',
    name: 'HR & Payroll Executive Desk',
    roleCategory: 'Team Leader',
    designationTemplate: 'hr_payroll_executive',
    defaultLandingSuite: 'payroll',
    description: 'Monthly payroll runs, attendance, PF/ESIC/PT challans & Sec 192 Form 24Q sync.',
    layoutPreset: 'compact',
    defaultSuiteAccess: { payroll: true, tds: true },
    hiddenSections: ['spotlights'],
    notificationScope: 'allocated_suites_only',
  }),
  makeTemplate({
    id: 'tpl-article-denied',
    name: 'Article / Staff Zero-Trust Starter',
    roleCategory: 'Articles',
    designationTemplate: 'article_assistant',
    defaultLandingSuite: 'welcome',
    description: 'Blank default-deny layout showing only suites and clients explicitly allocated by Admin.',
    layoutPreset: 'compact',
    defaultSuiteAccess: createEmptySuiteAccess(),
    hiddenSections: ['spotlights'],
    hiddenWidgets: ['kpiTaxableTurnover'],
    showFinancialFigures: false,
    notificationScope: 'assigned_clients_only',
  }),
  makeTemplate({
    id: 'tpl-client-login',
    name: 'Client Self-Service Portal View',
    roleCategory: 'Articles',
    designationTemplate: 'client_login',
    defaultLandingSuite: 'welcome',
    description: 'Zero-leakage client view displaying only allocated client filings, notices & document vault.',
    layoutPreset: 'compact',
    defaultSuiteAccess: { utilities: true },
    hiddenSections: ['quickShortcuts'],
    hiddenWidgets: ['kpiTaxableTurnover'],
    showFinancialFigures: false,
    notificationScope: 'assigned_clients_only',
  }),
];

export function selectTemplateForUser(
  user: AppUser,
  templates: DashboardTemplateRecord[] = DEFAULT_DASHBOARD_TEMPLATES
): DashboardTemplateRecord {
  const list = templates.length > 0 ? templates : DEFAULT_DASHBOARD_TEMPLATES;
  if (user.designationTemplate) {
    const spec = DESIGNATION_DASHBOARD_MATRIX[user.designationTemplate];
    const byDesig =
      list.find((t) => t.designationTemplate === user.designationTemplate) ||
      (spec ? list.find((t) => t.id === spec.templateId) : undefined);
    if (byDesig) return byDesig;
  }
  if (isSuperAdminUser(user)) {
    return list.find((t) => t.id === 'tpl-super-admin') || list[0];
  }
  if (user.role === 'Admin') {
    return list.find((t) => t.id === 'tpl-admin-control') || list.find((t) => t.id === 'tpl-super-admin') || list[0];
  }
  if (user.role === 'Manager' || user.role === 'Reviewer') {
    return list.find((t) => t.id === 'tpl-manager') || list[0];
  }
  if (user.role === 'Team Leader') {
    return list.find((t) => t.id === 'tpl-team-leader') || list[0];
  }
  return list.find((t) => t.id === 'tpl-article-denied') || list[list.length - 1];
}

export function createUserDashboardFromTemplate(
  user: AppUser,
  template: DashboardTemplateRecord,
  actorName = 'System Administrator'
): UserDashboardConfig {
  const now = new Date().toISOString();
  const allocatedSet = new Set(getAllocatedSuiteIds(user));

  // Build cards strictly honoring user's allocated suites (never escalate beyond user's suiteAccess)
  const cards: DashboardCardConfig[] = SUITE_REGISTRY.map((s, idx): DashboardCardConfig => {
    const tplCard = template.cards.find((c) => c.suiteId === s.id);
    const hasSuite = allocatedSet.has(s.id);
    const permissionState: DashboardItemPermissionState = !hasSuite
      ? 'Hidden'
      : tplCard && tplCard.permissionState !== 'Hidden' && tplCard.permissionState !== 'Restricted'
      ? tplCard.permissionState
      : 'Interactive';
    return {
      suiteId: s.id,
      order: tplCard ? tplCard.order : idx,
      size: tplCard ? tplCard.size : idx < 4 ? 'md' : 'sm',
      visible: hasSuite && (tplCard ? tplCard.visible : true),
      permissionState,
      customLabel: tplCard?.customLabel,
    };
  }).sort((a, b) => a.order - b.order);

  const shortcuts: DashboardShortcutConfig[] = (template.shortcuts || []).map((sc, idx) => {
    const hasSuite = allocatedSet.has(sc.suiteId);
    return {
      ...sc,
      order: sc.order ?? idx,
      visible: hasSuite && sc.visible,
      permissionState: hasSuite ? sc.permissionState : 'Hidden',
    };
  });

  return {
    configId: user.dashboardConfigId || `dcfg-${user.id}`,
    userId: user.id,
    version: Math.max(1, Number(user.dashboardConfigVersion || 1)),
    status: 'Published',
    templateId: template.id,
    templateName: template.name,
    designationTemplate: user.designationTemplate || template.designationTemplate,
    defaultLandingSuite: user.defaultLandingSuite || template.defaultLandingSuite || 'welcome',
    layoutPreset: template.layoutPreset,
    sectionVisibility: { ...template.sectionVisibility },
    sectionOrder: [...template.sectionOrder],
    cards,
    widgets: template.widgets.map((w) => ({ ...w })),
    shortcuts,
    summaryPreferences: { ...template.summaryPreferences },
    notificationScope: template.notificationScope,
    updatedAt: now,
    updatedBy: actorName,
    publishedAt: now,
    publishedBy: actorName,
  };
}

/**
 * Resolves the active user's effective Dashboard Configuration while enforcing
 * strict zero-trust suite & permission intersection (no unallocated suite can
 * ever leak onto the Dashboard even from an older saved snapshot).
 */
export function resolveUserDashboardConfig(
  user: AppUser | null | undefined,
  state?: Partial<AppState> | null
): UserDashboardConfig {
  const templates =
    Array.isArray(state?.dashboardTemplates) && state.dashboardTemplates.length > 0
      ? state.dashboardTemplates
      : DEFAULT_DASHBOARD_TEMPLATES;

  if (!user) {
    const fallbackTpl = DEFAULT_DASHBOARD_TEMPLATES[DEFAULT_DASHBOARD_TEMPLATES.length - 1];
    return createUserDashboardFromTemplate(
      {
        id: 'guest',
        name: 'Guest',
        email: '',
        role: 'Staff',
        active: false,
        suiteAccess: createEmptySuiteAccess(),
        allowedClientCodes: [],
        lastLoginAt: '',
      },
      fallbackTpl,
      'System'
    );
  }

  const stored = state?.dashboardConfigs?.[user.id];
  const baseTpl = selectTemplateForUser(user, templates);
  const rawConfig = stored || createUserDashboardFromTemplate(user, baseTpl, 'Migration');

  const allocatedSet = new Set(getAllocatedSuiteIds(user));

  // Ensure every registered suite exists cleanly & unauthorized suites stay Hidden/Restricted
  const cardBySuite = new Map(rawConfig.cards.map((c) => [c.suiteId, c]));
  const cards: DashboardCardConfig[] = SUITE_REGISTRY.map((s, idx): DashboardCardConfig => {
    const existing = cardBySuite.get(s.id);
    const hasSuite = allocatedSet.has(s.id);
    if (!hasSuite) {
      return {
        suiteId: s.id,
        order: existing?.order ?? idx,
        size: existing?.size ?? 'sm',
        permissionState: 'Hidden' as DashboardItemPermissionState,
        customLabel: existing?.customLabel,
        visible: false,
      };
    }
    const perm: DashboardItemPermissionState =
      existing?.permissionState === 'Hidden' || existing?.permissionState === 'Restricted'
        ? existing.permissionState
        : existing?.permissionState === 'Read-Only'
        ? 'Read-Only'
        : existing?.permissionState === 'Visible'
        ? 'Visible'
        : 'Interactive';
    return {
      suiteId: s.id,
      order: existing?.order ?? idx,
      size: existing?.size ?? (idx < 4 ? 'md' : 'sm'),
      permissionState: perm,
      customLabel: existing?.customLabel,
      visible: existing ? existing.visible && perm !== 'Hidden' && perm !== 'Restricted' : true,
    };
  }).sort((a, b) => a.order - b.order);

  const shortcuts: DashboardShortcutConfig[] = (rawConfig.shortcuts || [])
    .map((sc, idx) => {
      const hasSuite = allocatedSet.has(sc.suiteId);
      return {
        ...sc,
        order: sc.order ?? idx,
        visible: hasSuite && sc.visible && sc.permissionState !== 'Hidden' && sc.permissionState !== 'Restricted',
        permissionState: hasSuite ? sc.permissionState : ('Hidden' as DashboardItemPermissionState),
      };
    })
    .sort((a, b) => a.order - b.order);

  const widgetMap = new Map((rawConfig.widgets || []).map((w) => [w.widgetId, w]));
  const widgets: DashboardWidgetConfig[] = DEFAULT_DASHBOARD_WIDGETS.map((defW, idx) => {
    const ex = widgetMap.get(defW.widgetId);
    if (!ex) return { ...defW, order: idx };
    return {
      ...ex,
      visible: ex.visible && ex.permissionState !== 'Hidden' && ex.permissionState !== 'Restricted',
    };
  }).sort((a, b) => a.order - b.order);

  return {
    ...rawConfig,
    configId: rawConfig.configId || `dcfg-${user.id}`,
    userId: user.id,
    designationTemplate: rawConfig.designationTemplate || user.designationTemplate || baseTpl.designationTemplate,
    defaultLandingSuite: rawConfig.defaultLandingSuite || user.defaultLandingSuite || baseTpl.defaultLandingSuite || 'welcome',
    cards,
    widgets,
    shortcuts,
  };
}

export interface DashboardConfigDiffItem {
  area: 'Section' | 'Suite Card' | 'Widget' | 'Shortcut' | 'Preference';
  item: string;
  before: string;
  after: string;
}

export function computeDashboardDiff(
  beforeCfg: UserDashboardConfig,
  afterCfg: UserDashboardConfig
): DashboardConfigDiffItem[] {
  const diffs: DashboardConfigDiffItem[] = [];

  DEFAULT_SECTION_ORDER.forEach((sec) => {
    const b = beforeCfg.sectionVisibility[sec] !== false;
    const a = afterCfg.sectionVisibility[sec] !== false;
    if (b !== a) {
      diffs.push({
        area: 'Section',
        item: sec,
        before: b ? 'Visible' : 'Hidden',
        after: a ? 'Visible' : 'Hidden',
      });
    }
  });

  if (beforeCfg.layoutPreset !== afterCfg.layoutPreset) {
    diffs.push({
      area: 'Preference',
      item: 'Layout Preset',
      before: beforeCfg.layoutPreset,
      after: afterCfg.layoutPreset,
    });
  }

  if (beforeCfg.notificationScope !== afterCfg.notificationScope) {
    diffs.push({
      area: 'Preference',
      item: 'Notification Scope',
      before: beforeCfg.notificationScope,
      after: afterCfg.notificationScope,
    });
  }

  SUITE_REGISTRY.forEach((s) => {
    const b = beforeCfg.cards.find((c) => c.suiteId === s.id);
    const a = afterCfg.cards.find((c) => c.suiteId === s.id);
    if (!b || !a) return;
    if (b.visible !== a.visible || b.permissionState !== a.permissionState || b.size !== a.size || b.order !== a.order) {
      diffs.push({
        area: 'Suite Card',
        item: s.shortName,
        before: `${b.visible ? b.permissionState : 'Hidden'} · ${b.size} · #${b.order + 1}`,
        after: `${a.visible ? a.permissionState : 'Hidden'} · ${a.size} · #${a.order + 1}`,
      });
    }
  });

  DEFAULT_DASHBOARD_WIDGETS.forEach((wDef) => {
    const b = beforeCfg.widgets.find((w) => w.widgetId === wDef.widgetId);
    const a = afterCfg.widgets.find((w) => w.widgetId === wDef.widgetId);
    if (!b || !a) return;
    if (b.visible !== a.visible || b.permissionState !== a.permissionState || b.order !== a.order) {
      diffs.push({
        area: 'Widget',
        item: wDef.label,
        before: `${b.visible ? b.permissionState : 'Hidden'} · #${b.order + 1}`,
        after: `${a.visible ? a.permissionState : 'Hidden'} · #${a.order + 1}`,
      });
    }
  });

  return diffs;
}

export function safeRestoreDashboardVersion(params: {
  targetUser: AppUser;
  versionSnapshot: DashboardConfigVersionSnapshot;
  actor: Pick<AppUser, 'id' | 'name' | 'role'>;
  currentVersionNumber: number;
}): {
  restoredConfig: UserDashboardConfig;
  newSnapshot: DashboardConfigVersionSnapshot;
  auditEntry: GovernanceAuditLogEntry;
} {
  const { targetUser, versionSnapshot, actor, currentVersionNumber } = params;
  const now = new Date().toISOString();
  const nextVersion = Math.max(currentVersionNumber + 1, Number(versionSnapshot.snapshot.version || 1) + 1);
  const allocated = new Set(getAllocatedSuiteIds(targetUser));

  // Security guard: intersect restored snapshot against user's CURRENT allocated suites so restore can never re-grant revoked access
  const rawSnap = versionSnapshot.snapshot;
  const restoredConfig: UserDashboardConfig = {
    ...rawSnap,
    configId: targetUser.dashboardConfigId || rawSnap.configId || `dcfg-${targetUser.id}`,
    userId: targetUser.id,
    version: nextVersion,
    status: 'Published',
    cards: (rawSnap.cards || []).map((c) => {
      const allowed = allocated.has(c.suiteId);
      return {
        ...c,
        visible: allowed && c.visible,
        permissionState: allowed ? c.permissionState : 'Hidden',
      };
    }),
    shortcuts: (rawSnap.shortcuts || []).map((sc) => {
      const allowed = allocated.has(sc.suiteId);
      return {
        ...sc,
        visible: allowed && sc.visible,
        permissionState: allowed ? sc.permissionState : 'Hidden',
      };
    }),
    updatedAt: now,
    updatedBy: actor.name,
    publishedAt: now,
    publishedBy: actor.name,
  };

  const newSnapshot: DashboardConfigVersionSnapshot = {
    id: `dver-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    userId: targetUser.id,
    configId: restoredConfig.configId,
    version: nextVersion,
    status: 'Restored',
    changeSummary: `Safely restored from v${versionSnapshot.version} (intersected with current suite allocations)`,
    changedBy: actor.name,
    changedById: actor.id,
    changedAt: now,
    snapshot: restoredConfig,
  };

  const auditEntry: GovernanceAuditLogEntry = {
    id: `gov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    targetUserId: targetUser.id,
    targetUserName: targetUser.name,
    category: 'Dashboard Config',
    action: 'RESTORE_DASHBOARD_VERSION',
    summary: `Restored ${targetUser.name}'s Dashboard from v${versionSnapshot.version} to v${nextVersion}`,
    beforeSummary: `v${currentVersionNumber}`,
    afterSummary: `v${nextVersion} (from v${versionSnapshot.version})`,
  };

  return { restoredConfig, newSnapshot, auditEntry };
}

export function defaultGovernanceSecurityPolicy(): GovernanceSecurityPolicy {
  return {
    requireAdminReauthForCriticalChanges: true,
    enforceDefaultDenyForNewUsers: true,
    invalidateSessionOnPermissionChange: true,
    maxFailedLoginAttempts: 10,
    defaultIdleLockMinutes: 20,
    updatedAt: new Date().toISOString(),
    updatedBy: 'System',
  };
}

/**
 * Non-destructive migration for existing appStates and legacy users:
 * - Preserves 100% of existing user access/records.
 * - Ensures primary admin or first active Admin becomes Super Admin if no Super Admin exists yet.
 * - Creates independent UserDashboardConfig records for every existing user.
 * - Never auto-grants privileges to future newly created users.
 */
export function migrateGovernanceState(state: AppState): AppState {
  const now = new Date().toISOString();
  const templates =
    Array.isArray(state.dashboardTemplates) && state.dashboardTemplates.length > 0
      ? state.dashboardTemplates
      : DEFAULT_DASHBOARD_TEMPLATES;

  const policy: GovernanceSecurityPolicy = {
    ...defaultGovernanceSecurityPolicy(),
    ...(state.governancePolicy || {}),
  };

  const rawUsers: AppUser[] = Array.isArray(state.appUsers) ? state.appUsers : [];
  const hasSuperAdmin = rawUsers.some((u) => isSuperAdminUser(u));

  let promotedFirstAdmin = false;
  const migratedUsers: AppUser[] = rawUsers.map((u) => {
    let nextRole: AppUserRole = u.role;
    let nextCat = u.roleCategory;
    if (!hasSuperAdmin && !promotedFirstAdmin && (u.id === 'usr-admin-1' || u.role === 'Admin')) {
      nextRole = 'Super Admin';
      nextCat = 'Super Admin';
      promotedFirstAdmin = true;
    }

    const status: GovernanceAccountStatus =
      u.accountStatus || (!u.active || u.canLogin === false ? 'Suspended' : 'Active');

    const isLegacyAdmin = nextRole === 'Super Admin' || nextRole === 'Admin';
    const nextSuiteAccess = isLegacyAdmin
      ? { ...createFullSuiteAccess(), ...(u.suiteAccess || {}) }
      : { ...createEmptySuiteAccess(), ...(u.suiteAccess || {}) };

    // Legacy compatibility: if a migrated user lacked `clientAllocation`, preserve their existing scope cleanly
    const legacyCodes = Array.isArray(u.allowedClientCodes) ? u.allowedClientCodes : [];
    const clientAllocation: ClientAllocationProfile = u.clientAllocation || {
      mode: legacyCodes.length === 0 ? 'all' : 'selected',
      clientCodes: legacyCodes,
      clientGroupIds: [],
      departments: [],
      includeNewClientsInScope: legacyCodes.length === 0,
    };

    const configId = u.dashboardConfigId || `dcfg-${u.id}`;
    const configVersion = Math.max(1, Number(u.dashboardConfigVersion || 1));

    return {
      ...u,
      role: nextRole,
      roleCategory: nextCat,
      accountStatus: status,
      authVersion: Math.max(1, Number(u.authVersion || 1)),
      suiteAccess: nextSuiteAccess,
      clientAllocation,
      dashboardConfigId: configId,
      dashboardConfigVersion: configVersion,
      createdAt: u.createdAt || u.updatedAt || now,
    };
  });

  const existingConfigs: Record<string, UserDashboardConfig> = {
    ...(state.dashboardConfigs || {}),
  };
  migratedUsers.forEach((u) => {
    if (!existingConfigs[u.id]) {
      const tpl = selectTemplateForUser(u, templates);
      existingConfigs[u.id] = createUserDashboardFromTemplate(u, tpl, 'Governance Migration');
    } else {
      // Ensure card permissions remain strictly bounded by allocated suites
      existingConfigs[u.id] = resolveUserDashboardConfig(u, {
        ...state,
        dashboardConfigs: existingConfigs,
        dashboardTemplates: templates,
      });
    }
  });

  return {
    ...state,
    appUsers: migratedUsers,
    dashboardTemplates: templates,
    dashboardConfigs: existingConfigs,
    dashboardConfigVersions: Array.isArray(state.dashboardConfigVersions) ? state.dashboardConfigVersions : [],
    governanceAuditLogs: Array.isArray(state.governanceAuditLogs) ? state.governanceAuditLogs : [],
    governanceRoles: Array.isArray(state.governanceRoles) ? state.governanceRoles : [],
    governancePolicy: policy,
    aiWorkforcePolicy: {
      ...defaultAiWorkforcePolicy(),
      ...(state.aiWorkforcePolicy || {}),
    },
  };
}
