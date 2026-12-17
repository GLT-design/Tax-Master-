import {
  AppState,
  AppUser,
  DueDateCalendarItem,
  FirmInfo,
  OfficialSourceStatus,
  StatutoryRuleVersion,
  SuiteId,
  SupportPlatform,
  SupportPriority,
  SupportPublicConfig,
  SupportRequestRecord,
  SupportRequestStatus,
  UpdateHistoryEntry,
  UpdatePackageManifest,
  UpdateSettingsPolicy,
  UpdateSuiteScope,
  UserDashboardConfig,
  DashboardTemplateRecord,
  DashboardConfigVersionSnapshot,
  GovernanceAuditLogEntry,
  AiActivityAuditLog,
  AiDepartmentDefinition,
  AiQuotaUsageRecord,
  AiUserWorkforceAccess,
  AiWorkforcePolicy,
  DocIntelBatchReport,
  DocIntelFileInput,
  DocIntelMissingSummary,
  DeptGAccountingReport,
  DeptIFinancialAnalysisReport,
  DeptMErpSyncReport,
  DeptDTaxAuditReport,
  DeptEStatutoryAuditReport,
  DeptFInternalAuditReport,
  DeptAIncomeTaxReport,
  DeptBGstComplianceReport,
  DeptCTdsTcsReport,
  DeptKTaxNoticeReport,
  DeptLCorporateComplianceReport,
  DeptJRegulatoryIntelReport,
  CompiledWorkpaperExport,
  DeptOQualityControlReport,
  StageTransitionResult,
  DeptNPracticeSummaryReport,
  AiApprovalStage,
  AiAuditException,
  MasterOrchestrationResult,
  AiAssignment,
  AiApprovalGate,
  AiWorkingPaper,
  CalculationTrace,
  AiDepartmentCode,
  ComplianceTaskItem,
  EmailAuditLogEntry,
  EmailDraftCategory,
  EmailDraftRecord,
  EmailFollowUpRecord,
  EmailHealthSnapshot,
  EmailMailboxConnection,
  EmailOfficePolicy,
  UnifiedEmailMessage,
  UserEmailPermissions,
} from '../types';
import { getActiveGmailToken } from './emailClientConnectors';

let inMemoryAuthToken: string | null = null;

export function getStoredAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setStoredAuthToken(token: string | null): void {
  inMemoryAuthToken = token || null;
}

export function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...(extra || {}),
    ...(inMemoryAuthToken ? { Authorization: `Bearer ${inMemoryAuthToken}` } : {}),
  };
}

async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = buildAuthHeaders(
    (init?.headers as Record<string, string> | undefined) || {}
  );
  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });
}

export interface AuthBootstrapResponse {
  success: boolean;
  showDefaultAdminHint?: boolean;
  firm: FirmInfo;
  authenticated: boolean;
  user: AppUser | null;
  authorizedSuites: string[];
}

export async function fetchAuthBootstrap(): Promise<AuthBootstrapResponse | null> {
  try {
    const res = await apiFetch('/api/auth/bootstrap', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export interface LoginServerResult {
  success: boolean;
  sessionToken?: string;
  user?: AppUser;
  authorizedSuites?: string[];
  code?: string;
  retryAfterSec?: number;
  error?: string;
}

export async function loginWithServerApi(
  loginId: string,
  password: string
): Promise<LoginServerResult> {
  try {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId, password }),
    });
    const json = await res.json();
    if (json?.success && json?.sessionToken) {
      setStoredAuthToken(json.sessionToken);
    }
    return json;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Login request failed' };
  }
}

export async function fetchServerSessionApi(): Promise<{
  success: boolean;
  user?: AppUser;
  authorizedSuites?: string[];
  status?: number;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/auth/session', {
      headers: { Accept: 'application/json' },
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, status: res.status, error: json?.error || `HTTP ${res.status}` };
    }
    return json;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Session check failed' };
  }
}

export async function logoutFromServerApi(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // ignore logout network errors
  } finally {
    setStoredAuthToken(null);
  }
}

export async function authorizeSuiteApi(suiteId: SuiteId): Promise<{
  success: boolean;
  authorized: boolean;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/suites/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suiteId }),
    });
    const json = await res.json();
    return {
      success: Boolean(json?.success),
      authorized: Boolean(json?.authorized),
      error: json?.error,
    };
  } catch (err: any) {
    return {
      success: false,
      authorized: false,
      error: err?.message || 'Suite authorization check failed',
    };
  }
}

export async function revokeOperatorSessionApi(sessionId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/payroll/sessions/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to revoke session' };
  }
}

export async function updateOperatorPasswordApi(
  userId: string,
  newPassword: string
): Promise<{ success: boolean; passwordHash?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/payroll/auth/hash-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, newPassword }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update password' };
  }
}

export interface ServerSyncResponse {
  success: boolean;
  data?: AppState | null;
  lastModified?: string;
  revision?: number;
  storagePath?: string;
  status?: number;
  error?: string;
}

export interface ServerInfoResponse {
  success: boolean;
  appUrl: string;
  storageFile: string;
  relativeStoragePath: string;
  storageType: string;
  lastModified: string;
  revision: number;
  description: string;
}

/**
 * Fetch synchronized state from Express backend
 */
export async function fetchServerState(): Promise<ServerSyncResponse> {
  try {
    const res = await apiFetch('/api/tds/state', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      return {
        success: false,
        status: res.status,
        error: json?.error || `Server returned HTTP ${res.status}`,
      };
    }
    return await res.json();
  } catch (err: any) {
    console.warn('[Sync] Failed to fetch server state:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Save synchronized state to Express backend
 */
export async function saveServerState(
  state: AppState,
  opts?: { keepalive?: boolean }
): Promise<{ success: boolean; revision?: number; updatedUser?: AppUser; error?: string; code?: string }> {
  try {
    const res = await apiFetch('/api/tds/state', {
      method: 'POST',
      keepalive: opts?.keepalive,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(state),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        success: false,
        error: json?.error || `Server returned HTTP ${res.status}`,
        code: json?.code,
      };
    }
    return json || { success: true };
  } catch (err: any) {
    console.warn('[Sync] Failed to push state to server:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Fetch detailed info about server storage location
 */
export async function fetchServerInfo(): Promise<ServerInfoResponse | null> {
  try {
    const res = await apiFetch('/api/tds/info');
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

export interface PortalProbeResult {
  success: boolean;
  reachable: boolean;
  httpStatus?: number;
  latencyMs?: number;
  finalUrl?: string;
  error?: string;
  message?: string;
}

export async function checkPortalConnectivity(
  url: string,
  timeoutMs = 6000
): Promise<PortalProbeResult> {
  try {
    const res = await apiFetch('/api/portal/diagnostics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, timeoutMs }),
    });
    const json = await res.json();
    return json;
  } catch (err: any) {
    return {
      success: false,
      reachable: false,
      error: err?.message || 'Unable to reach diagnostics service',
      message: 'Local diagnostics endpoint unavailable. Try opening the portal directly.',
    };
  }
}

export interface SystemDiagnosticsInfo {
  success: boolean;
  nodeVersion: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  revision: number;
  lastModified: string;
  stateSizeBytes: number;
  backupSizeBytes: number;
  stateSha256: string;
  snapshots: Array<{ name: string; sizeBytes: number; modifiedAt: string }>;
}

export async function fetchSystemDiagnostics(): Promise<SystemDiagnosticsInfo | null> {
  try {
    const res = await apiFetch('/api/system/diagnostics');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function computeSha256Client(text: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(text);
      const buf = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback to server checksum
  }
  try {
    const res = await apiFetch('/api/backup/checksum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: text }),
    });
    const j = await res.json();
    if (j?.sha256) return j.sha256;
  } catch {
    // Final deterministic fallback hash
  }
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

/* ---------- SOFTWARE UPDATE CENTER (§45) API WRAPPERS ---------- */
export interface UpdateCenterStatusResponse {
  success: boolean;
  appVersion: string;
  suiteVersions: Record<UpdateSuiteScope, string>;
  packages: UpdatePackageManifest[];
  sources: OfficialSourceStatus[];
  lastScheduledRunAt: string | null;
  frequency: string;
  updatesDir: string;
  signingMode: string;
  error?: string;
}

export interface InstallUpdatesResponse {
  success: boolean;
  requiresAdminApproval?: boolean;
  blockedByPolicy?: Array<{ id: string; title: string; reason: string }>;
  installedCount?: number;
  stepsLog?: Array<{ step: string; detail: string; status: 'done' | 'blocked' }>;
  historyEntry?: UpdateHistoryEntry;
  appVersion?: string;
  suiteVersions?: Record<UpdateSuiteScope, string>;
  statutoryRuleVersions?: StatutoryRuleVersion[];
  dueDateCalendar?: DueDateCalendarItem[];
  updateHistory?: UpdateHistoryEntry[];
  packages?: UpdatePackageManifest[];
  backupFileName?: string;
  error?: string;
}

export interface RollbackUpdateResponse {
  success: boolean;
  appVersion?: string;
  suiteVersions?: Record<UpdateSuiteScope, string>;
  statutoryRuleVersions?: StatutoryRuleVersion[];
  dueDateCalendar?: DueDateCalendarItem[];
  updateHistory?: UpdateHistoryEntry[];
  packages?: UpdatePackageManifest[];
  backupFileName?: string;
  message?: string;
  error?: string;
}

export async function fetchUpdateCenterStatus(): Promise<UpdateCenterStatusResponse | null> {
  try {
    const res = await apiFetch('/api/updates/status');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function checkForUpdatesApi(scanPortals = true): Promise<{
  success: boolean;
  packages?: UpdatePackageManifest[];
  sources?: OfficialSourceStatus[];
  lastScheduledRunAt?: string | null;
  availableCount?: number;
  message?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/updates/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scanPortals }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Update check failed' };
  }
}

export async function runOfficialSourceMonitorApi(): Promise<{
  success: boolean;
  sources?: OfficialSourceStatus[];
  lastScheduledRunAt?: string | null;
  frequency?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/updates/monitor', { method: 'POST' });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Official monitor failed' };
  }
}

export async function configureUpdateSchedulerApi(
  frequency: 'Daily' | 'Weekly' | 'Manual'
): Promise<{ success: boolean; frequency?: string; message?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/updates/scheduler', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frequency }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Scheduler update failed' };
  }
}

export async function downloadUpdatePackageApi(packageId: string): Promise<{
  success: boolean;
  package?: UpdatePackageManifest;
  packages?: UpdatePackageManifest[];
  verification?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/updates/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Download failed' };
  }
}

export async function approveUpdatePackageApi(
  packageId: string,
  decision: 'approve' | 'reject' | 'remind_later',
  adminName?: string
): Promise<{
  success: boolean;
  package?: UpdatePackageManifest;
  packages?: UpdatePackageManifest[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/updates/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageId, decision, adminName }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Approval update failed' };
  }
}

export async function installUpdatePackagesApi(params: {
  packageIds: string[];
  adminApprovedIds?: string[];
  adminName?: string;
  policy?: UpdateSettingsPolicy;
}): Promise<InstallUpdatesResponse> {
  try {
    const res = await apiFetch('/api/updates/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Install request failed' };
  }
}

export async function rollbackUpdateVersionApi(
  historyId: string,
  adminName?: string
): Promise<RollbackUpdateResponse> {
  try {
    const res = await apiFetch('/api/updates/rollback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ historyId, adminName }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Rollback request failed' };
  }
}

/* ---------- SERVER-SIDE AI & INTEGRITY API WRAPPERS ---------- */
export interface AiBankExtractedLine {
  txnDate: string;
  narration: string;
  referenceNo: string;
  debit: number;
  credit: number;
  closingBalance: number;
  suggestedLedger: string;
  suggestedCategory: string;
  confidence: number;
}

export async function fetchAiServiceStatus(): Promise<{
  success: boolean;
  configured: boolean;
  model: string;
}> {
  try {
    const res = await apiFetch('/api/ai/status');
    return await res.json();
  } catch {
    return { success: false, configured: false, model: 'gemini-4-hydrogen' };
  }
}

export async function aiExtractBankStatement(params: {
  clientCode?: string;
  base64Data?: string;
  mimeType?: string;
  textContent?: string;
  bankName?: string;
}): Promise<{
  success: boolean;
  summary?: string;
  transactions?: AiBankExtractedLine[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai/extract-bank-statement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'AI Bank extraction failed' };
  }
}

export async function aiClassifyDocument(params: {
  clientCode?: string;
  fileName: string;
  snippet?: string;
  base64Data?: string;
  mimeType?: string;
}): Promise<{
  success: boolean;
  suite?: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Accounting' | 'Banking' | 'Common';
  category?: string;
  detectedPan?: string;
  detectedGstin?: string;
  detectedFy?: string;
  summary?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai/classify-document', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'AI classification failed' };
  }
}

export async function aiAnalyzeNotice(params: {
  clientCode?: string;
  suite: 'GST' | 'Income Tax' | 'TDS/TCS';
  noticeRef: string;
  noticeType: string;
  demandAmount: number;
  noticeText: string;
}): Promise<{
  success: boolean;
  summary?: string;
  keyIssues?: string[];
  applicableSections?: string[];
  requiredEvidence?: string[];
  draftReplyPoints?: string[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai/analyze-notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Notice AI analysis failed' };
  }
}

export async function aiAuditAnomalies(params: {
  clientCode?: string;
  suite: string;
  fy: string;
  snapshotJson: string;
}): Promise<{
  success: boolean;
  riskScoreLabel?: 'Low' | 'Moderate' | 'Elevated';
  summary?: string;
  findings?: Array<{ title: string; severity: 'High' | 'Medium' | 'Low'; recommendation: string }>;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai/audit-anomalies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Anomaly audit request failed' };
  }
}

export async function aiAskComplianceAssistant(params: {
  clientCode?: string;
  question: string;
  activeSuite: string;
  fy: string;
  contextSummary: string;
}): Promise<{
  success: boolean;
  answer?: string;
  disclaimer?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai/compliance-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'AI Assistant request failed' };
  }
}

export interface PayrollCopilotActionItem {
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  ownerRole: string;
  rationale: string;
}

export interface PayrollCopilotApiResponse {
  success: boolean;
  summary?: string;
  riskLevel?: 'Low' | 'Moderate' | 'High';
  actionItems?: PayrollCopilotActionItem[];
  statutoryAlerts?: string[];
  recommendedBrief?: string;
  modelName?: string;
  error?: string;
}

export async function aiAskPayrollCopilot(params: {
  clientCode?: string;
  prompt: string;
  focusArea: string;
  fy: string;
  payrollSnapshotJson: string;
}): Promise<PayrollCopilotApiResponse> {
  try {
    const res = await apiFetch('/api/ai/payroll-copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Payroll AI Copilot request failed' };
  }
}

export interface ServerIntegritySummary {
  success: boolean;
  schemaVersion: number;
  revision: number;
  lastModified: string;
  stateSizeBytes?: number;
  counts: {
    clients: number;
    deductors: number;
    tdsRecords: number;
    gstReturns: number;
    itrFilings: number;
    accountingVouchers: number;
    bankAccounts: number;
    bankLines: number;
    documents: number;
  };
  unbalancedVouchers: number;
}

export async function fetchServerIntegritySummary(): Promise<ServerIntegritySummary | null> {
  try {
    const res = await apiFetch('/api/system/integrity', { method: 'POST' });
    return await res.json();
  } catch {
    return null;
  }
}

/* ============================================================================
 * CLIENT ASSISTANCE & REMOTE SUPPORT API HELPERS
 * ========================================================================== */

export interface SupportSubmitPayload {
  clientName: string;
  contactPerson: string;
  email: string;
  mobile: string;
  clientCode?: string;
  preferredMethod: SupportPlatform;
  subject: string;
  description: string;
  preferredDate?: string;
  preferredTime?: string;
  priority: SupportPriority;
  remoteIdHint?: string;
  consentAcknowledged: boolean;
  source?: 'Internal Workspace' | 'Welcome Portal' | 'Public Client URL';
}

export interface PublicSupportStatusView {
  requestNumber: string;
  clientNameMasked: string;
  contactPersonMasked: string;
  preferredMethod: SupportPlatform;
  subject: string;
  preferredDate: string;
  preferredTime: string;
  priority: SupportPriority;
  status: SupportRequestStatus;
  assignedTo: string;
  meetingUrl: string;
  createdAt: string;
  updatedAt: string;
}

export async function fetchPublicSupportConfig(): Promise<{
  success: boolean;
  config?: SupportPublicConfig;
  error?: string;
}> {
  try {
    const res = await fetch('/api/support/public/config', {
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to load support configuration' };
  }
}

export async function submitPublicSupportRequest(payload: SupportSubmitPayload): Promise<{
  success: boolean;
  duplicate?: boolean;
  existingRequestNumber?: string;
  requestNumber?: string;
  trackerPin?: string;
  status?: SupportRequestStatus;
  submittedAt?: string;
  request?: PublicSupportStatusView;
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/support/public/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to submit support request' };
  }
}

export async function lookupPublicSupportStatus(
  requestNumber: string,
  verification: string
): Promise<{
  success: boolean;
  request?: PublicSupportStatusView;
  error?: string;
}> {
  try {
    const res = await fetch('/api/support/public/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestNumber, verification }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Status lookup failed' };
  }
}

export async function submitInternalSupportRequest(payload: SupportSubmitPayload): Promise<{
  success: boolean;
  duplicate?: boolean;
  existingRequestNumber?: string;
  requestNumber?: string;
  trackerPin?: string;
  status?: SupportRequestStatus;
  submittedAt?: string;
  message?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/support/internal/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to submit support request' };
  }
}

export async function fetchSupportSummary(): Promise<{
  success: boolean;
  openCount: number;
  newCount: number;
  canManage: boolean;
}> {
  try {
    const res = await apiFetch('/api/support/admin/summary', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { success: false, openCount: 0, newCount: 0, canManage: false };
    return await res.json();
  } catch {
    return { success: false, openCount: 0, newCount: 0, canManage: false };
  }
}

export async function fetchAdminSupportRequests(): Promise<{
  success: boolean;
  config?: { teamsMeetingUrl: string; supportHours: string; updatedAt?: string; updatedBy?: string };
  requests?: SupportRequestRecord[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/support/admin/requests', {
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load support requests' };
  }
}

export async function saveAdminSupportConfig(params: {
  teamsMeetingUrl: string;
  supportHours: string;
}): Promise<{ success: boolean; config?: any; message?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/support/admin/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save support configuration' };
  }
}

export async function updateAdminSupportRequest(
  id: string,
  patch: {
    status?: SupportRequestStatus;
    assignedTo?: string;
    preferredDate?: string;
    preferredTime?: string;
    meetingUrl?: string;
    internalNotes?: string;
  }
): Promise<{
  success: boolean;
  request?: SupportRequestRecord;
  message?: string;
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/support/admin/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update support request' };
  }
}

/* ============================================================================
 * INBUILT WEBRTC SCREEN SHARING, AUDIO/VIDEO & ROOM SIGNALING HELPERS
 * ========================================================================== */

export type RtcPeerRole = 'host' | 'guest';

export interface RtcSignalItem {
  id: number;
  fromRole: RtcPeerRole;
  toRole: RtcPeerRole;
  type: 'offer' | 'answer' | 'ice' | 'renegotiate' | 'media-state' | 'bye';
  payload: any;
  createdAt: string;
}

export interface RtcChatItem {
  id: number;
  fromRole: RtcPeerRole;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface RtcRoomPollResponse {
  success: boolean;
  roomId?: string;
  subject?: string;
  hostName?: string;
  guestName?: string | null;
  status?: 'ACTIVE' | 'CLOSED';
  hostOnline?: boolean;
  guestOnline?: boolean;
  signals?: RtcSignalItem[];
  chat?: RtcChatItem[];
  iceServers?: RTCIceServer[];
  error?: string;
}

export async function createRtcRoomApi(params: {
  hostName: string;
  subject: string;
  clientCode?: string;
  requestNumber?: string;
  consentAccepted: boolean;
}): Promise<{
  success: boolean;
  roomId?: string;
  subject?: string;
  hostName?: string;
  iceServers?: RTCIceServer[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/rtc/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to start screen-sharing room' };
  }
}

export async function joinRtcRoomApi(
  roomId: string,
  params: { participantName: string; role: RtcPeerRole; consentAccepted: boolean }
): Promise<{
  success: boolean;
  roomId?: string;
  subject?: string;
  hostName?: string;
  guestName?: string | null;
  status?: 'ACTIVE' | 'CLOSED';
  iceServers?: RTCIceServer[];
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/rtc/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to join room' };
  }
}

export async function pollRtcRoomApi(
  roomId: string,
  params: { role: RtcPeerRole; sinceSignalId: number; sinceChatId: number }
): Promise<RtcRoomPollResponse> {
  try {
    const qs = new URLSearchParams({
      role: params.role,
      sinceSignalId: String(params.sinceSignalId),
      sinceChatId: String(params.sinceChatId),
    });
    const res = await fetch(`/api/rtc/rooms/${encodeURIComponent(roomId)}?${qs.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Room poll error' };
  }
}

export async function sendRtcSignalApi(
  roomId: string,
  params: {
    fromRole: RtcPeerRole;
    toRole: RtcPeerRole;
    type: RtcSignalItem['type'];
    payload: any;
  }
): Promise<{ success: boolean; id?: number; error?: string }> {
  try {
    const res = await fetch(`/api/rtc/rooms/${encodeURIComponent(roomId)}/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Signal dispatch failed' };
  }
}

export async function sendRtcChatApi(
  roomId: string,
  params: { fromRole: RtcPeerRole; senderName: string; text: string }
): Promise<{ success: boolean; message?: RtcChatItem; error?: string }> {
  try {
    const res = await fetch(`/api/rtc/rooms/${encodeURIComponent(roomId)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Chat send failed' };
  }
}

export async function closeRtcRoomApi(
  roomId: string,
  fromRole: RtcPeerRole
): Promise<{ success: boolean }> {
  try {
    const res = await fetch(`/api/rtc/rooms/${encodeURIComponent(roomId)}/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromRole }),
    });
    return await res.json();
  } catch {
    return { success: false };
  }
}

/* ============================================================================
 * CENTRALIZED USER GOVERNANCE & INDIVIDUAL DASHBOARD CONFIG API WRAPPERS
 * ========================================================================== */

export async function verifyGovernanceReauthApi(
  password: string
): Promise<{ success: boolean; verifiedAt?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/governance/verify-reauth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Re-authentication check failed' };
  }
}

export async function saveGovernanceUserApi(
  user: AppUser,
  initialTemplateId?: string
): Promise<{
  success: boolean;
  user?: AppUser;
  dashboardConfig?: UserDashboardConfig;
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/governance/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user, initialTemplateId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save operator governance settings' };
  }
}

export async function deleteGovernanceUserApi(userId: string): Promise<{
  success: boolean;
  deletedUserId?: string;
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/governance/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete operator' };
  }
}

export async function saveUserDashboardApi(params: {
  userId: string;
  config: UserDashboardConfig;
  publish?: boolean;
  changeSummary?: string;
}): Promise<{
  success: boolean;
  dashboardConfig?: UserDashboardConfig;
  versionSnapshot?: DashboardConfigVersionSnapshot;
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/governance/users/${encodeURIComponent(params.userId)}/dashboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        config: params.config,
        publish: params.publish !== false,
        changeSummary: params.changeSummary,
      }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save user dashboard config' };
  }
}

export async function restoreUserDashboardApi(
  userId: string,
  versionId: string
): Promise<{
  success: boolean;
  dashboardConfig?: UserDashboardConfig;
  versionSnapshot?: DashboardConfigVersionSnapshot;
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/governance/users/${encodeURIComponent(userId)}/dashboard/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ versionId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to restore dashboard snapshot' };
  }
}

export async function applyDashboardTemplateApi(
  userId: string,
  templateId: string
): Promise<{
  success: boolean;
  dashboardConfig?: UserDashboardConfig;
  versionSnapshot?: DashboardConfigVersionSnapshot;
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/governance/users/${encodeURIComponent(userId)}/apply-template`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to apply dashboard template' };
  }
}

export async function saveDashboardTemplateApi(
  template: DashboardTemplateRecord
): Promise<{
  success: boolean;
  template?: DashboardTemplateRecord;
  templates?: DashboardTemplateRecord[];
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/governance/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save template' };
  }
}

export async function deleteDashboardTemplateApi(templateId: string): Promise<{
  success: boolean;
  templates?: DashboardTemplateRecord[];
  auditEntry?: GovernanceAuditLogEntry;
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/governance/templates/${encodeURIComponent(templateId)}`, {
      method: 'DELETE',
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete template' };
  }
}

export interface NoticeReplyDraftResult {
  success: boolean;
  subjectLine?: string;
  noticeReference?: string;
  statutoryAuthority?: string;
  addressedTo?: string;
  executiveStandpoint?: string;
  pointWiseLegalSubmissions?: Array<{
    groundTitle: string;
    legalProvision: string;
    submissionBody: string;
  }>;
  reconciliationSummary?: string;
  supportingDocumentsChecklist?: string[];
  prayerForRelief?: string;
  fullFormattedDraftText?: string;
  caveatsForCaReview?: string[];
  modelName?: string;
  error?: string;
}

export async function aiGenerateNoticeReplyDraft(params: {
  clientCode?: string;
  suite: 'GST' | 'Income Tax';
  category: string;
  noticeRef: string;
  clientName: string;
  taxId?: string;
  fy: string;
  demandAmount: number;
  issueDate?: string;
  dueDate?: string;
  noticeDetails: string;
  reconciliationFacts?: string;
  tone?: 'Formal Legal' | 'Concise Factual' | 'Pre-Litigation Appeal';
}): Promise<NoticeReplyDraftResult> {
  try {
    const res = await apiFetch('/api/ai/notice-reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to generate statutory notice reply draft' };
  }
}

export interface AiWorkforceStatusResponse {
  success: boolean;
  geminiConfigured?: boolean;
  model?: string;
  policy?: AiWorkforcePolicy;
  userAccess?: AiUserWorkforceAccess;
  quotaUsage?: AiQuotaUsageRecord;
  departments?: Array<AiDepartmentDefinition & { authorized: boolean }>;
  partitionStats?: {
    baseDir: string;
    assignmentsCount: number;
    agentRunsCount: number;
    workingPapersCount: number;
    exceptionsCount: number;
    calculationTracesCount: number;
    regulatoryRulesCount: number;
    auditLogsCount: number;
    jobsCount: number;
  };
  error?: string;
}

export async function fetchAiWorkforceStatusApi(): Promise<AiWorkforceStatusResponse> {
  try {
    const res = await apiFetch('/api/ai-workforce/status', {
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load AI Workforce status' };
  }
}

export async function fetchAiWorkforceAuditLogsApi(
  limit = 100
): Promise<{ success: boolean; logs?: AiActivityAuditLog[]; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-workforce/audit-logs?limit=${encodeURIComponent(limit)}`, {
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load AI audit logs' };
  }
}

export async function updateAiWorkforcePolicyApi(
  policy: Partial<AiWorkforcePolicy>
): Promise<{ success: boolean; policy?: AiWorkforcePolicy; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/admin/policy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ policy }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating AI Workforce policy' };
  }
}

export async function updateAiWorkforceUserAccessApi(
  userId: string,
  aiWorkforceAccess: Partial<AiUserWorkforceAccess>
): Promise<{ success: boolean; user?: AppUser; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-workforce/admin/users/${encodeURIComponent(userId)}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aiWorkforceAccess }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating user AI Workforce permissions' };
  }
}

export async function runDeptHBatchExaminationApi(params: {
  clientCode: string;
  fy: string;
  files?: DocIntelFileInput[];
  centralDocIds?: string[];
  allowAiOcr?: boolean;
}): Promise<{ success: boolean; report?: DocIntelBatchReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/doc-intel/examine-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department H document examination failed' };
  }
}

export async function fetchDeptHMissingCheckApi(
  clientCode: string,
  fy: string
): Promise<{ success: boolean; summary?: DocIntelMissingSummary; code?: string; error?: string }> {
  try {
    const q = new URLSearchParams({ clientCode, fy });
    const res = await apiFetch(`/api/ai-workforce/doc-intel/missing-check?${q.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to run missing document check' };
  }
}

export async function runDeptGAccountingApi(
  clientCode: string,
  fy: string
): Promise<{ success: boolean; report?: DeptGAccountingReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/accounting/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientCode, fy }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department G accounting examination failed' };
  }
}

export async function runDeptMErpSyncApi(params: {
  clientCode: string;
  fy: string;
  erpFilePayload?: {
    fileName: string;
    preferredKind?: 'auto' | 'xml' | 'tally' | 'zoho' | 'sap_b1' | 'sap_s4hana' | 'tb';
    textContent?: string;
    base64Data?: string;
  };
}): Promise<{ success: boolean; report?: DeptMErpSyncReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/erp-sync/examine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department M ERP sync inspection failed' };
  }
}

export async function runDeptIFinancialAnalysisApi(params: {
  clientCode: string;
  fy: string;
  allowAiNarrative?: boolean;
}): Promise<{ success: boolean; report?: DeptIFinancialAnalysisReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/financial-analysis/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department I financial analysis failed' };
  }
}

export async function runDeptDTaxAuditApi(params: {
  clientCode: string;
  fy: string;
  turnoverOverride?: number;
}): Promise<{ success: boolean; report?: DeptDTaxAuditReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/tax-audit/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department D Tax Audit failed' };
  }
}

export async function runDeptEStatutoryAuditApi(params: {
  clientCode: string;
  fy: string;
  materialityBasis?: 'pbt' | 'turnover' | 'assets';
}): Promise<{ success: boolean; report?: DeptEStatutoryAuditReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/statutory-audit/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department E Statutory Audit failed' };
  }
}

export async function runDeptFInternalAuditApi(params: {
  clientCode: string;
  fy: string;
}): Promise<{ success: boolean; report?: DeptFInternalAuditReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/internal-audit/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department F Internal Audit failed' };
  }
}

export async function runDeptAIncomeTaxApi(params: {
  clientCode: string;
  fy: string;
  preferredRegime?: 'New' | 'Old';
  monthsDelayInFiling?: number;
}): Promise<{ success: boolean; report?: DeptAIncomeTaxReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/income-tax/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department A Income Tax failed' };
  }
}

export async function runDeptBGstApi(params: {
  clientCode: string;
  fy: string;
}): Promise<{ success: boolean; report?: DeptBGstComplianceReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/gst/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department B GST failed' };
  }
}

export async function runDeptCTdsTcsApi(params: {
  clientCode: string;
  fy: string;
}): Promise<{ success: boolean; report?: DeptCTdsTcsReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/tds/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department C TDS/TCS failed' };
  }
}

export async function runDeptKTaxNoticeApi(params: {
  clientCode: string;
  fy: string;
  domain: 'GST' | 'Income Tax' | 'TDS/TCS';
  noticeId?: string;
  generateDraftReply?: boolean;
}): Promise<{ success: boolean; report?: DeptKTaxNoticeReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/notices/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department K Tax Notice failed' };
  }
}

export async function runDeptLCorporateApi(params: {
  clientCode: string;
  fy: string;
}): Promise<{ success: boolean; report?: DeptLCorporateComplianceReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/corporate/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department L Corporate/MCA failed' };
  }
}

export async function runDeptJRegulatoryIntelApi(params: {
  clientCode?: string;
  fy: string;
  query: string;
  authorityFilter?: string;
  includeAiSummary?: boolean;
}): Promise<{ success: boolean; report?: DeptJRegulatoryIntelReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/regulatory-intel/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department J regulatory research failed' };
  }
}

export async function exportAiWorkingPaperApi(params: {
  workingPaperId: string;
  format: 'xlsx' | 'docx' | 'json';
}): Promise<{ success: boolean; exportPack?: CompiledWorkpaperExport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/working-papers/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Working paper export failed' };
  }
}

export async function runDeptOQualityCheckApi(params: {
  assignmentId: string;
}): Promise<{ success: boolean; report?: DeptOQualityControlReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/quality-check/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department O quality check failed' };
  }
}

export async function transitionAssignmentStageApi(params: {
  assignmentId: string;
  targetStage: AiApprovalStage;
  notes?: string;
  decision?: 'Approved' | 'Rejected';
}): Promise<{ success: boolean; result?: StageTransitionResult; code?: string; error?: string }> {
  try {
    const res = await apiFetch(
      `/api/ai-workforce/assignments/${encodeURIComponent(params.assignmentId)}/stage-transition`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetStage: params.targetStage,
          notes: params.notes,
          decision: params.decision,
        }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Stage transition failed' };
  }
}

export async function resolveAiExceptionApi(params: {
  exceptionId: string;
  resolutionStatus: AiAuditException['resolutionStatus'];
  resolutionNote?: string;
}): Promise<{ success: boolean; exception?: AiAuditException; code?: string; error?: string }> {
  try {
    const res = await apiFetch(
      `/api/ai-workforce/exceptions/${encodeURIComponent(params.exceptionId)}/resolve`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resolutionStatus: params.resolutionStatus,
          resolutionNote: params.resolutionNote,
        }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Exception update failed' };
  }
}

export async function runDeptNPracticeMgmtApi(params?: {
  fy?: string;
}): Promise<{ success: boolean; report?: DeptNPracticeSummaryReport; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/practice-mgmt/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {}),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Department N Practice Management failed' };
  }
}

export async function runMasterOrchestratorApi(params: {
  clientCode: string;
  fy: string;
  instruction: string;
  requestedDepartments?: AiDepartmentCode[];
  runQualityControl?: boolean;
}): Promise<{ success: boolean; result?: MasterOrchestrationResult; code?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-workforce/master/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Master AI orchestration failed' };
  }
}

export async function fetchAiAssignmentsApi(params?: {
  clientCode?: string;
  fy?: string;
}): Promise<{ success: boolean; assignments?: AiAssignment[]; error?: string }> {
  try {
    const q = new URLSearchParams();
    if (params?.clientCode) q.set('clientCode', params.clientCode);
    if (params?.fy) q.set('fy', params.fy);
    const qs = q.toString() ? `?${q.toString()}` : '';
    const res = await apiFetch(`/api/ai-workforce/assignments${qs}`);
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed fetching AI assignments' };
  }
}

export async function fetchAiAssignmentDetailApi(assignmentId: string): Promise<{
  success: boolean;
  assignment?: AiAssignment;
  approvalGate?: AiApprovalGate | null;
  workingPapers?: AiWorkingPaper[];
  exceptions?: AiAuditException[];
  traces?: CalculationTrace[];
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/ai-workforce/assignments/${encodeURIComponent(assignmentId)}`);
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed fetching assignment detail' };
  }
}

/* ============================================================================
 * CA AI OFFICE — UNIFIED GMAIL & MICROSOFT 365 EMAIL CLIENT HELPERS
 * ========================================================================== */

function gmailHeaders(extra?: Record<string, string>, emailHint?: string): Record<string, string> {
  const tok = getActiveGmailToken(emailHint);
  return {
    ...(extra || {}),
    ...(tok ? { 'X-Gmail-Token': tok } : {}),
  };
}

export async function fetchEmailOfficeOverviewApi(): Promise<{
  success: boolean;
  policy?: EmailOfficePolicy;
  permissions?: UserEmailPermissions;
  isAdmin?: boolean;
  health?: EmailHealthSnapshot;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai-office/email/overview');
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed loading Email Office overview' };
  }
}

export async function connectGmailMailboxApi(
  accessToken: string,
  email?: string
): Promise<{ success: boolean; mailbox?: EmailMailboxConnection; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-office/email/gmail/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gmail-Token': accessToken,
      },
      body: JSON.stringify({ email }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed connecting Gmail mailbox' };
  }
}

export async function connectOutlookMailboxApi(
  accessToken: string,
  email?: string
): Promise<{ success: boolean; mailbox?: EmailMailboxConnection; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-office/email/outlook/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Outlook-Token': accessToken,
      },
      body: JSON.stringify({ email }),
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { success: false, error: `Unexpected server response (HTTP ${res.status})` };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed connecting Outlook / M365 mailbox' };
  }
}

export async function fetchMicrosoftOAuthUrlApi(): Promise<{
  success: boolean;
  configured?: boolean;
  url?: string;
  redirectUri?: string;
  sharedRedirectUri?: string;
  requiredEnvVars?: string[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/oauth/microsoft/url');
    const ctype = res.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) {
      return {
        success: false,
        configured: false,
        error: `Microsoft OAuth endpoint returned HTTP ${res.status}. Sign in again if your session expired.`,
      };
    }
    return await res.json();
  } catch (err: any) {
    return { success: false, configured: false, error: err?.message || 'Failed initiating Microsoft OAuth' };
  }
}

export async function verifyMailboxApi(
  mailboxId: string,
  emailHint?: string
): Promise<{ success: boolean; mailbox?: EmailMailboxConnection; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-office/email/mailboxes/${encodeURIComponent(mailboxId)}/verify`, {
      method: 'POST',
      headers: gmailHeaders({ 'Content-Type': 'application/json' }, emailHint),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Mailbox verification failed' };
  }
}

export async function assignMailboxUsersApi(
  mailboxId: string,
  assignedUserIds: string[]
): Promise<{ success: boolean; mailbox?: EmailMailboxConnection; error?: string }> {
  try {
    const res = await apiFetch(
      `/api/ai-office/email/mailboxes/${encodeURIComponent(mailboxId)}/assign-users`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedUserIds }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed assigning mailbox users' };
  }
}

export async function disconnectMailboxApi(
  mailboxId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await apiFetch(
      `/api/ai-office/email/mailboxes/${encodeURIComponent(mailboxId)}/disconnect`,
      { method: 'POST' }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed disconnecting mailbox' };
  }
}

export async function syncEmailOfficeApi(
  mailboxId?: string
): Promise<{
  success: boolean;
  syncedCount?: number;
  results?: Array<{ mailboxId: string; email: string; ok: boolean; synced: number; error?: string }>;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai-office/email/sync', {
      method: 'POST',
      headers: gmailHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mailboxId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Inbox sync failed' };
  }
}

export async function fetchUnifiedMessagesApi(params?: {
  mailboxId?: string;
  provider?: string;
  folder?: string;
  clientCode?: string;
  department?: string;
  urgency?: string;
  q?: string;
}): Promise<{ success: boolean; messages?: UnifiedEmailMessage[]; error?: string }> {
  try {
    const q = new URLSearchParams();
    if (params?.mailboxId) q.set('mailboxId', params.mailboxId);
    if (params?.provider) q.set('provider', params.provider);
    if (params?.folder) q.set('folder', params.folder);
    if (params?.clientCode) q.set('clientCode', params.clientCode);
    if (params?.department) q.set('department', params.department);
    if (params?.urgency) q.set('urgency', params.urgency);
    if (params?.q) q.set('q', params.q);
    const qs = q.toString() ? `?${q.toString()}` : '';
    const res = await apiFetch(`/api/ai-office/email/messages${qs}`);
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed fetching inbox messages' };
  }
}

export async function performEmailMessageActionApi(
  messageId: string,
  action: 'mark_read' | 'mark_unread' | 'archive' | 'star' | 'trash'
): Promise<{ success: boolean; message?: UnifiedEmailMessage; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-office/email/messages/${encodeURIComponent(messageId)}/action`, {
      method: 'POST',
      headers: gmailHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ action }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Email action failed' };
  }
}

export async function assignEmailClientManualApi(
  messageId: string,
  clientCode: string
): Promise<{ success: boolean; message?: UnifiedEmailMessage; error?: string }> {
  try {
    const res = await apiFetch(
      `/api/ai-office/email/messages/${encodeURIComponent(messageId)}/assign-client`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientCode }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Client assignment failed' };
  }
}

export async function ingestEmailAttachmentApi(params: {
  messageId: string;
  attachmentId: string;
  clientCode?: string;
  fy?: string;
}): Promise<{
  success: boolean;
  status?: string;
  docId?: string;
  subfolder?: string;
  note?: string;
  message?: UnifiedEmailMessage;
  error?: string;
}> {
  try {
    const res = await apiFetch(
      `/api/ai-office/email/messages/${encodeURIComponent(params.messageId)}/ingest-attachment`,
      {
        method: 'POST',
        headers: gmailHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          attachmentId: params.attachmentId,
          clientCode: params.clientCode,
          fy: params.fy,
        }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Attachment ingestion failed' };
  }
}

export async function createTaskFromEmailApi(
  messageId: string,
  clientCode?: string
): Promise<{
  success: boolean;
  task?: ComplianceTaskItem;
  message?: UnifiedEmailMessage;
  error?: string;
}> {
  try {
    const res = await apiFetch(
      `/api/ai-office/email/messages/${encodeURIComponent(messageId)}/create-task`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientCode }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Task creation failed' };
  }
}

export async function fetchEmailDraftsApi(): Promise<{
  success: boolean;
  drafts?: EmailDraftRecord[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai-office/email/drafts');
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed loading email drafts' };
  }
}

export async function generateEmailDraftApi(params: {
  category: EmailDraftCategory;
  mailboxId?: string;
  clientCode?: string;
  fy?: string;
  contextNotes?: string;
  replyToMessageId?: string;
  to?: string[];
}): Promise<{ success: boolean; draft?: EmailDraftRecord; usedGemini?: boolean; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-office/email/drafts/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed generating email draft' };
  }
}

export async function saveEmailDraftApi(
  draft: Partial<EmailDraftRecord>
): Promise<{ success: boolean; draft?: EmailDraftRecord; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-office/email/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed saving draft' };
  }
}

export async function approveEmailDraftApi(
  draftId: string,
  decision: 'Approve' | 'Reject',
  reason?: string
): Promise<{ success: boolean; draft?: EmailDraftRecord; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-office/email/drafts/${encodeURIComponent(draftId)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reason }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Draft approval action failed' };
  }
}

export async function sendEmailDraftApi(
  draftId: string,
  userConfirmedSend: boolean
): Promise<{ success: boolean; draft?: EmailDraftRecord; code?: string; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-office/email/drafts/${encodeURIComponent(draftId)}/send`, {
      method: 'POST',
      headers: gmailHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ userConfirmedSend }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed sending email' };
  }
}

export async function fetchEmailFollowUpsApi(): Promise<{
  success: boolean;
  followups?: EmailFollowUpRecord[];
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai-office/email/followups');
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed loading follow-ups' };
  }
}

export async function createEmailFollowUpApi(params: {
  clientCode: string;
  fy?: string;
  category: string;
  subject: string;
  toEmail: string;
  mailboxId?: string;
  dueDate?: string;
  reminderIntervalDays?: number;
  maxReminders?: number;
}): Promise<{ success: boolean; followup?: EmailFollowUpRecord; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-office/email/followups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed creating follow-up schedule' };
  }
}

export async function updateEmailFollowUpApi(
  followUpId: string,
  status: EmailFollowUpRecord['status'],
  stopReason?: string
): Promise<{ success: boolean; followup?: EmailFollowUpRecord; error?: string }> {
  try {
    const res = await apiFetch(`/api/ai-office/email/followups/${encodeURIComponent(followUpId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, stopReason }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating follow-up' };
  }
}

export async function processDueFollowUpsApi(): Promise<{
  success: boolean;
  draftsQueued?: number;
  escalated?: number;
  error?: string;
}> {
  try {
    const res = await apiFetch('/api/ai-office/email/followups/process-due', {
      method: 'POST',
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed processing due follow-ups' };
  }
}

export async function fetchEmailAuditLogsApi(limit = 200): Promise<{
  success: boolean;
  logs?: EmailAuditLogEntry[];
  error?: string;
}> {
  try {
    const res = await apiFetch(`/api/ai-office/email/audit-logs?limit=${encodeURIComponent(limit)}`);
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed fetching email audit logs' };
  }
}

export async function updateEmailOfficePolicyApi(
  policy: Partial<EmailOfficePolicy>
): Promise<{ success: boolean; policy?: EmailOfficePolicy; error?: string }> {
  try {
    const res = await apiFetch('/api/ai-office/email/admin/policy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ policy }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating email policy' };
  }
}

export async function updateUserEmailPermissionsApi(
  userId: string,
  emailPermissions: Partial<UserEmailPermissions>
): Promise<{ success: boolean; emailPermissions?: UserEmailPermissions; error?: string }> {
  try {
    const res = await apiFetch(
      `/api/ai-office/email/admin/users/${encodeURIComponent(userId)}/permissions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailPermissions }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed updating user email permissions' };
  }
}


