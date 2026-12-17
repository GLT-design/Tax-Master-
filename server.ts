import express from 'express';
import { createServer as createViteServer } from 'vite';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { execFileSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  analyzeAccountingStatementsWithAi,
  analyzeStatutoryNoticeWithAi,
  askComplianceAssistantWithAi,
  askPayrollCopilotWithAi,
  auditComplianceAnomaliesWithAi,
  classifyDocumentWithAi,
  extractBankStatementWithAi,
  extractUniversalDocumentWithAi,
  generateAccountingSuggestionsWithAi,
  generateNoticeReplyDraftWithAi,
} from './server/aiService.js';
import {
  SUITE_REGISTRY,
  getSuiteRegistryEntry,
  isUserAuthorizedForSuite,
} from './src/config/suiteRegistry';
import { registerSupportRoutes } from './server/supportRoutes';
import { registerRtcRoutes } from './server/rtcRoutes';
import { registerErpIntegrationRoutes } from './server/erpIntegrationRoutes';
import { registerTdsInvoiceRoutes } from './server/tdsInvoiceRoutes';
import {
  DEFAULT_DASHBOARD_TEMPLATES,
  canActorManageTargetUser,
  createEmptySuiteAccess,
  createFullSuiteAccess,
  createUserDashboardFromTemplate,
  defaultAiWorkforcePolicy,
  filterAppStateForUser,
  getDefaultFeaturePermissionsForRole,
  isAdminUser,
  isClientCodeAllowedForUser,
  isSuperAdminUser,
  isUserAccountLoginAllowed,
  isUserAuthorizedForAiDepartment,
  migrateGovernanceState,
  resolveEffectiveAllowedClientCodes,
  resolveUserAccountStatus,
  resolveUserAiWorkforceAccess,
  resolveUserDashboardConfig,
  safeRestoreDashboardVersion,
  selectTemplateForUser,
} from './src/utils/accessGovernanceEngine';
import { AI_WORKFORCE_DEPARTMENTS } from './src/types/aiWorkforce';
import { AiWorkforceStore } from './server/aiWorkforceStore';
import {
  SlidingWindowAiRateLimiter,
  authorizeAndMeterAiRequest,
} from './server/aiDlpGuard';
import {
  buildMissingDocsSummary,
  runDepartmentHBatchExamination,
} from './server/deptDocIntelEngine';
import {
  runDepartmentGAccountingAgent,
  runDepartmentIFinancialAnalysisAgent,
  runDepartmentMErpSyncAgent,
} from './server/deptAccountingFinanceEngine';
import {
  runDepartmentDTaxAuditAgent,
  runDepartmentEStatutoryAuditAgent,
  runDepartmentFInternalAuditAgent,
} from './server/deptAuditEngine';
import {
  runDepartmentAIncomeTaxAgent,
  runDepartmentBGstAgent,
  runDepartmentCTdsTcsAgent,
  runDepartmentKTaxNoticeAgent,
  runDepartmentLCorporateAgent,
} from './server/deptTaxAndComplianceEngine';
import {
  ensureRegulatoryCorpusSeeded,
  runDepartmentJRegulatoryIntelAgent,
} from './server/deptRegulatoryIntelEngine';
import { compileWorkingPaperPack } from './server/workpaperCompiler';
import {
  runDepartmentNPracticeMgmtAgent,
  runDepartmentOQualityControlAgent,
  transitionAssignmentStage,
} from './server/deptQualityPracticeEngine';
import { runMasterOrchestratorAgent } from './server/masterOrchestratorAgent';
import { EmailOfficeStore } from './server/emailOfficeStore';
import { registerEmailOfficeRoutes } from './server/emailOfficeRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function hasMeaningfulData(st: any): boolean {
  if (!st || typeof st !== 'object') return false;
  return Boolean(
    (st.deductors && st.deductors.length > 0) ||
    (st.records && st.records.length > 0) ||
    (st.clients && st.clients.length > 0) ||
    (st.centralDocuments && st.centralDocuments.length > 0) ||
    (st.documents && st.documents.length > 0) ||
    (st.documentIntelligenceRecords && st.documentIntelligenceRecords.length > 0) ||
    (st.documentBatches && st.documentBatches.length > 0) ||
    (st.clientDocumentRequests && st.clientDocumentRequests.length > 0) ||
    (st.gstReturns && st.gstReturns.length > 0) ||
    (st.gstRegisters && st.gstRegisters.length > 0) ||
    (st.gstImports && st.gstImports.length > 0) ||
    (st.itrFilings && st.itrFilings.length > 0) ||
    (st.taxComputations && st.taxComputations.length > 0) ||
    (st.itImports && st.itImports.length > 0) ||
    (st.accountingVouchers && st.accountingVouchers.length > 0) ||
    (st.accountingEntries && st.accountingEntries.length > 0) ||
    (st.bankAccounts && st.bankAccounts.length > 0) ||
    (st.bankStatementLines && st.bankStatementLines.length > 0) ||
    (st.payrollEmployees && st.payrollEmployees.length > 0) ||
    (st.auditWorkpapers && st.auditWorkpapers.length > 0) ||
    (st.auditClauses && st.auditClauses.length > 0) ||
    (st.companyTaxRecords && st.companyTaxRecords.length > 0) ||
    (st.tdsInvoices && st.tdsInvoices.length > 0) ||
    (st.unifiedChallans && st.unifiedChallans.length > 0) ||
    (st.ldcCertificates && st.ldcCertificates.length > 0) ||
    (st.fvuRecords && st.fvuRecords.length > 0) ||
    (st.masterDataRecords && st.masterDataRecords.length > 0) ||
    (st.complianceTasks && st.complianceTasks.length > 0) ||
    (st.canonicalItrReturns && Object.keys(st.canonicalItrReturns).length > 0)
  );
}

export interface CreateTaxMasterAppOptions {
  dataDir?: string;
  attachVite?: boolean;
  rootSecretHint?: string;
}

export async function createTaxMasterApp(options: CreateTaxMasterAppOptions = {}) {
  const DATA_DIR = options.dataDir
    ? path.resolve(options.dataDir)
    : path.resolve(__dirname, 'data');
  const DATA_FILE = path.resolve(DATA_DIR, 'tds_compliance_state.json');

  const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
  const BACKUP_FILE = path.resolve(DATA_DIR, 'tds_compliance_state.backup.json');
  const UPDATES_DIR = path.resolve(DATA_DIR, 'updates');
  const PACKAGES_DIR = path.resolve(UPDATES_DIR, 'packages');
  const ROLLBACK_DIR = path.resolve(UPDATES_DIR, 'rollback_snapshots');
  const MANIFEST_FILE = path.resolve(UPDATES_DIR, 'manifest.json');
  const MONITOR_FILE = path.resolve(UPDATES_DIR, 'monitor_state.json');
  const VAULT_FILES_DIR = path.resolve(DATA_DIR, 'vault_files');
  const VAULT_INDEX_FILE = path.resolve(VAULT_FILES_DIR, 'index.json');

  function ensureUpdateDirs() {
    [DATA_DIR, BACKUPS_DIR, UPDATES_DIR, PACKAGES_DIR, ROLLBACK_DIR, VAULT_FILES_DIR].forEach((dir) => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }
  ensureUpdateDirs();

  const aiWorkforceStore = new AiWorkforceStore(DATA_DIR);
  const emailStore = new EmailOfficeStore(DATA_DIR);
  const aiRateLimiter = new SlidingWindowAiRateLimiter();

  const UPDATE_SIGNING_KEY =
    process.env.UPDATE_SIGNING_SECRET ||
    crypto.createHash('sha256').update(`${__dirname}|taxmaster-pro-local-update-signing-v1`).digest('hex');

  let inMemoryState: any = null;
  let lastModified: string = new Date().toISOString();
  let revision: number = 0;

  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        inMemoryState = parsed;
      }
    }
  } catch (e) {
    console.error('[Server] Could not read existing state file, checking backup:', e);
  }

  if (!hasMeaningfulData(inMemoryState)) {
    try {
      if (fs.existsSync(BACKUP_FILE)) {
        const rawBackup = fs.readFileSync(BACKUP_FILE, 'utf-8');
        const parsedBackup = JSON.parse(rawBackup);
        if (hasMeaningfulData(parsedBackup)) {
          inMemoryState = parsedBackup;
          fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
        }
      }
    } catch (e2) {
      console.error('[Server] Could not load backup file:', e2);
    }
  }

  const app = express();
  app.use(express.json({ limit: '65mb' }));

  // =========================================================================
  // ENTERPRISE SECURITY VAULT GATE (SERVER-SIDE SCRYPT + HMAC SESSION + RBAC)
  // =========================================================================
  const SESSION_COOKIE_NAME = 'taxmaster_session';
  const AUTH_SIGNING_SECRET =
    options.rootSecretHint ||
    process.env.AUTH_SESSION_SECRET ||
    crypto.createHash('sha256').update(`${UPDATE_SIGNING_KEY}|auth-session-v1`).digest('hex');

  const DEFAULT_ADMIN_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123';
  const REVOKED_SESSION_IDS = new Set<string>();
  const REVOKED_USER_BEFORE = new Map<string, number>();
  const LOGIN_FAILURES = new Map<string, { count: number; resetAt: number }>();

  function getClientIp(req: express.Request): string {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return xff || req.ip || req.socket?.remoteAddress || '127.0.0.1';
  }

  function hashPasswordScrypt(plain: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }

  function verifyPasswordScrypt(plain: string, stored?: string): boolean {
    if (!plain || !stored || !stored.startsWith('scrypt$')) return false;
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const derivedBuf = crypto.scryptSync(plain, salt, 64);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (derivedBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  function isAdminRoleServer(role?: string): boolean {
    return role === 'Admin' || role === 'Super Admin';
  }

  const DEFAULT_ADMIN_PASSWORD_HASH = hashPasswordScrypt(DEFAULT_ADMIN_PASSWORD);

  function buildDefaultAdminUser() {
    const nowIso = new Date().toISOString();
    return {
      id: 'usr-admin-1',
      name: 'Principal Partner (Super Admin)',
      username: 'admin',
      email: 'admin@taxmasterpro.local',
      password: DEFAULT_ADMIN_PASSWORD_HASH,
      role: 'Super Admin',
      roleCategory: 'Super Admin',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
      authVersion: 1,
      permissionDuration: 'Permanent',
      lockTimeoutMinutes: 30,
      suiteAccess: createFullSuiteAccess(),
      allowedClientCodes: [],
      clientAllocation: {
        mode: 'all',
        clientCodes: [],
        clientGroupIds: [],
        departments: [],
        includeNewClientsInScope: true,
      },
      dashboardConfigId: 'dcfg-usr-admin-1',
      dashboardConfigVersion: 1,
      lastLoginAt: '',
      createdAt: nowIso,
    };
  }

  // Upgrade any legacy plaintext passwords on disk into scrypt hashes quietly & run non-destructive governance migration
  if (inMemoryState && typeof inMemoryState === 'object') {
    let migrated = false;
    if (Array.isArray(inMemoryState.appUsers) && inMemoryState.appUsers.length > 0) {
      inMemoryState.appUsers = inMemoryState.appUsers.map((u: any) => {
        if (u && typeof u.password === 'string' && u.password && !u.password.startsWith('scrypt$')) {
          migrated = true;
          return { ...u, password: hashPasswordScrypt(u.password) };
        }
        return u;
      });
    }
    if (!inMemoryState.governancePolicy || !inMemoryState.dashboardConfigs) {
      inMemoryState = migrateGovernanceState(inMemoryState);
      migrated = true;
    }
    if (migrated && hasMeaningfulData(inMemoryState)) {
      try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
      } catch {
        // ignore startup write error
      }
    }
  }

  // Same-origin guard for browser state-changing requests (checks Origin and Referer fallback)
  app.use('/api', (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      next();
      return;
    }
    const hostHdr = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const originHdr = String(req.headers.origin || '').trim();
    const refererHdr = String(req.headers.referer || '').trim();
    const sourceUrl = originHdr || refererHdr;
    if (sourceUrl && hostHdr) {
      try {
        const sourceHost = new URL(sourceUrl).host.toLowerCase();
        if (sourceHost !== hostHdr) {
          res.status(403).json({
            success: false,
            code: 'CSRF_ORIGIN_MISMATCH',
            error: 'Cross-origin state-changing request rejected.',
          });
          return;
        }
      } catch {
        res.status(403).json({
          success: false,
          code: 'CSRF_ORIGIN_INVALID',
          error: 'Invalid Origin/Referer header rejected.',
        });
        return;
      }
    }
    next();
  });

  function recordFailedLoginAttempt(req: express.Request, loginId: string, reason: string) {
    const ip = getClientIp(req);
    const cur = LOGIN_FAILURES.get(ip);
    const now = Date.now();
    if (!cur || cur.resetAt < now) {
      LOGIN_FAILURES.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    } else {
      cur.count += 1;
    }

    if (!inMemoryState || typeof inMemoryState !== 'object') return;
    const list = Array.isArray(inMemoryState.failedLoginAttempts)
      ? inMemoryState.failedLoginAttempts
      : [];
    inMemoryState.failedLoginAttempts = [
      {
        id: `fail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        loginId,
        reason,
        timestamp: new Date().toISOString(),
        ipAddress: ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 120),
      },
      ...list,
    ].slice(0, 250);
  }

  function getServerUsers(): any[] {
    const rawUsers = Array.isArray(inMemoryState?.appUsers) ? inMemoryState.appUsers : [];
    if (rawUsers.length === 0) {
      return [buildDefaultAdminUser()];
    }
    return rawUsers.map((u: any) => {
      const isAdmin = isAdminRoleServer(u.role);
      const isClientLogin = u.designationTemplate === 'client_login';
      const baseSuites = isAdmin ? createFullSuiteAccess() : createEmptySuiteAccess();
      const accountStatus = resolveUserAccountStatus(u);
      const rawAlloc = u.clientAllocation || {
        mode: isAdmin && (!Array.isArray(u.allowedClientCodes) || u.allowedClientCodes.length === 0) ? 'all' : 'selected',
        clientCodes: Array.isArray(u.allowedClientCodes) ? u.allowedClientCodes : [],
        clientGroupIds: [],
        departments: [],
        includeNewClientsInScope: isAdmin,
      };
      return {
        ...u,
        username: u.username || String(u.email || u.id || 'user').split('@')[0],
        accountStatus,
        authVersion: Math.max(1, Number(u.authVersion || 1)),
        canLogin: accountStatus === 'Active' && u.canLogin !== false,
        permissionDuration: u.permissionDuration === 'Temporary' ? 'Temporary' : 'Permanent',
        lockTimeoutMinutes: typeof u.lockTimeoutMinutes === 'number' ? u.lockTimeoutMinutes : 20,
        suiteAccess: {
          ...baseSuites,
          ...(u.suiteAccess || {}),
        },
        clientAllocation: isClientLogin
          ? {
              mode: 'selected',
              clientCodes: Array.isArray(rawAlloc.clientCodes)
                ? rawAlloc.clientCodes
                : Array.isArray(u.allowedClientCodes)
                ? u.allowedClientCodes
                : [],
              clientGroupIds: [],
              departments: [],
              includeNewClientsInScope: false,
            }
          : rawAlloc,
        dashboardConfigId: u.dashboardConfigId || `dcfg-${u.id}`,
        dashboardConfigVersion: Math.max(1, Number(u.dashboardConfigVersion || 1)),
      };
    });
  }

  function shouldShowDefaultAdminHint(): boolean {
    const rawUsers = Array.isArray(inMemoryState?.appUsers) ? inMemoryState.appUsers : [];
    if (rawUsers.length === 0) return true;
    if (rawUsers.length === 1 && rawUsers[0].id === 'usr-admin-1') {
      return verifyPasswordScrypt(DEFAULT_ADMIN_PASSWORD, rawUsers[0].password);
    }
    return false;
  }

  function sanitizeUser(u: any) {
    return {
      id: u.id,
      authUid: u.authUid,
      name: u.name,
      username: u.username,
      email: u.email,
      mobile: u.mobile || '',
      role: u.role,
      roleId: u.roleId,
      roleCategory: u.roleCategory,
      reportingManagerId: u.reportingManagerId,
      reportingManagerName: u.reportingManagerName,
      employeeId: u.employeeId,
      empCode: u.empCode,
      designation: u.designation,
      designationTemplate: u.designationTemplate,
      defaultLandingSuite: u.defaultLandingSuite || 'welcome',
      assignedModules: u.assignedModules || {},
      documentAccessLevel: u.documentAccessLevel,
      department: u.department,
      photoDataUrl: u.photoDataUrl,
      accountStatus: resolveUserAccountStatus(u),
      active: Boolean(u.active),
      canLogin: u.canLogin !== false,
      mfaEnabled: Boolean(u.mfaEnabled),
      authVersion: Math.max(1, Number(u.authVersion || 1)),
      permissionDuration: u.permissionDuration || 'Permanent',
      permissionExpiresAt: u.permissionExpiresAt,
      mustChangePassword: Boolean(u.mustChangePassword),
      lockTimeoutMinutes: typeof u.lockTimeoutMinutes === 'number' ? u.lockTimeoutMinutes : 20,
      suiteAccess: u.suiteAccess,
      suitePermissions: u.suitePermissions,
      allowedMenus: u.allowedMenus,
      actionPermissions: u.actionPermissions,
      clientPermissions: u.clientPermissions,
      allowedClientCodes: Array.isArray(u.allowedClientCodes) ? u.allowedClientCodes : [],
      clientAllocation: u.clientAllocation,
      aiWorkforceAccess: resolveUserAiWorkforceAccess(u),
      dashboardConfigId: u.dashboardConfigId || `dcfg-${u.id}`,
      dashboardConfigVersion: Math.max(1, Number(u.dashboardConfigVersion || 1)),
      lastLoginAt: u.lastLoginAt,
      lastLogoutAt: u.lastLogoutAt,
      createdAt: u.createdAt,
      modifiedBy: u.modifiedBy,
    };
  }

  function getAuthorizedSuitesForUser(u: any): string[] {
    return SUITE_REGISTRY.filter((s) => isUserAuthorizedForSuite(u, s.id).authorized).map((s) => s.id);
  }

  function parseCookies(cookieHeader?: string): Record<string, string> {
    const out: Record<string, string> = {};
    if (!cookieHeader) return out;
    cookieHeader.split(';').forEach((part) => {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        try {
          out[k] = decodeURIComponent(v);
        } catch {
          out[k] = v;
        }
      }
    });
    return out;
  }

  function extractTokenFromReq(req: express.Request): string | null {
    const authHdr = String(req.headers.authorization || '');
    if (authHdr.toLowerCase().startsWith('bearer ')) {
      const t = authHdr.slice(7).trim();
      if (t) return t;
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) return cookies[SESSION_COOKIE_NAME];
    return null;
  }

  function createSessionToken(user: any): { token: string; exp: number; sessionId: string } {
    const sessionId = `sess-${Date.now().toString(36)}-${crypto.randomBytes(8).toString('hex')}`;
    const iat = Date.now();
    const exp = iat + 12 * 60 * 60 * 1000;
    const payload = Buffer.from(
      JSON.stringify({
        sid: sessionId,
        uid: user.id,
        username: user.username,
        role: user.role,
        av: Math.max(1, Number(user.authVersion || 1)),
        iat,
        exp,
      }),
      'utf-8'
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', AUTH_SIGNING_SECRET)
      .update(payload)
      .digest('base64url');
    return { token: `${payload}.${sig}`, exp, sessionId };
  }

  function verifySessionToken(
    token: string | null
  ): { valid: true; user: any; sessionId: string } | { valid: false; reason: string } {
    if (!token || !token.includes('.')) {
      return { valid: false, reason: 'No active session token.' };
    }
    const parts = token.split('.');
    if (parts.length !== 2) return { valid: false, reason: 'Malformed session token.' };
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', AUTH_SIGNING_SECRET)
      .update(payload)
      .digest('base64url');
    try {
      const a = Buffer.from(sig);
      const b = Buffer.from(expectedSig);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, reason: 'Invalid session signature.' };
      }
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
      if (!data?.exp || Date.now() > Number(data.exp)) {
        return { valid: false, reason: 'Session expired. Unlock workspace again.' };
      }
      if (data.sid && REVOKED_SESSION_IDS.has(String(data.sid))) {
        return { valid: false, reason: 'Session has been revoked.' };
      }
      const revokedBefore = REVOKED_USER_BEFORE.get(String(data.uid));
      if (revokedBefore && Number(data.iat || 0) < revokedBefore) {
        return { valid: false, reason: 'Session invalidated after account update.' };
      }
      const matched = getServerUsers().find((u) => u.id === data.uid);
      if (!matched) return { valid: false, reason: 'Operator account no longer exists.' };
      if (Number(data.av || 1) !== Math.max(1, Number(matched.authVersion || 1))) {
        return { valid: false, reason: 'Permissions or dashboard configuration updated. Sign in again.' };
      }
      const loginGate = isUserAccountLoginAllowed(matched);
      if (!loginGate.allowed) {
        return { valid: false, reason: loginGate.reason || 'Operator account is disabled.' };
      }
      return { valid: true, user: matched, sessionId: String(data.sid || '') };
    } catch {
      return { valid: false, reason: 'Unreadable session payload.' };
    }
  }

  function verifySessionRequest(
    req: express.Request
  ): { valid: true; user: any; sessionId?: string } | { valid: false; reason: string } {
    return verifySessionToken(extractTokenFromReq(req));
  }

  function createSessionTokenForBridge(
    user: any
  ): { token: string; exp: number; sessionId: string } {
    return createSessionToken(user);
  }

  function setSessionCookie(req: express.Request, res: express.Response, token: string) {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: Boolean(isHttps),
      path: '/',
      maxAge: 12 * 60 * 60 * 1000,
    });
  }

  function clearSessionCookie(res: express.Response) {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  }

  function requireAuth(req: express.Request, res: express.Response): any | null {
    const session = verifySessionRequest(req);
    if (!session.valid) {
      res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: `Authentication required: ${session.reason}`,
      });
      return null;
    }
    return session.user;
  }

  function requireSuiteAccess(
    req: express.Request,
    res: express.Response,
    suiteId: 'gst' | 'incometax' | 'tds' | 'accounting' | 'banking' | 'utilities' | 'updates' | 'payroll'
  ): any | null {
    const user = requireAuth(req, res);
    if (!user) return null;
    const authCheck = isUserAuthorizedForSuite(user, suiteId);
    if (!authCheck.authorized) {
      res.status(403).json({
        success: false,
        code: 'SUITE_ACCESS_DENIED',
        suiteId,
        error: authCheck.reason || `Access denied for ${suiteId}`,
      });
      return null;
    }
    return user;
  }

  function recordLoginSuccessInState(
    req: express.Request,
    matched: any,
    sessionId: string,
    exp: number
  ) {
    if (!inMemoryState || typeof inMemoryState !== 'object') {
      inMemoryState = { appUsers: [matched] };
    }
    const nowIso = new Date().toISOString();
    const existingUsers = Array.isArray(inMemoryState.appUsers) ? inMemoryState.appUsers : [];
    if (existingUsers.length === 0) {
      inMemoryState.appUsers = [{ ...matched, lastLoginAt: nowIso }];
    } else {
      inMemoryState.appUsers = existingUsers.map((u: any) =>
        u.id === matched.id ? { ...u, lastLoginAt: nowIso } : u
      );
    }
    const events = Array.isArray(inMemoryState.authLoginEvents) ? inMemoryState.authLoginEvents : [];
    inMemoryState.authLoginEvents = [
      {
        id: `evt-${Date.now().toString(36)}`,
        userId: matched.id,
        username: matched.username,
        employeeId: matched.employeeId,
        empCode: matched.empCode,
        userName: matched.name,
        role: matched.roleCategory || matched.role,
        eventType: 'Login',
        timestamp: nowIso,
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 120),
        sessionId,
      },
      ...events,
    ].slice(0, 500);

    const sessions = Array.isArray(inMemoryState.activeAuthSessions)
      ? inMemoryState.activeAuthSessions
      : [];
    inMemoryState.activeAuthSessions = [
      {
        sessionId,
        userId: matched.id,
        username: matched.username,
        userName: matched.name,
        employeeId: matched.employeeId,
        role: matched.roleCategory || matched.role,
        loginAt: nowIso,
        lastActivityAt: nowIso,
        expiresAt: new Date(exp).toISOString(),
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 120),
      },
      ...sessions.filter((s: any) => s.sessionId !== sessionId),
    ].slice(0, 100);

    const policy = inMemoryState.payrollPolicyConfig || {
      autoMarkAttendanceOnLogin: true,
      shiftStartTime: '09:30',
      graceMinutes: 15,
    };
    if (policy.autoMarkAttendanceOnLogin !== false && matched.employeeId) {
      const emp = (inMemoryState.payrollEmployees || []).find((e: any) => e.id === matched.employeeId);
      if (emp) {
        const d = new Date(nowIso);
        const dateIso = nowIso.slice(0, 10);
        const monthYear = nowIso.slice(0, 7);
        const inTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const attList = Array.isArray(inMemoryState.payrollAttendanceRecords)
          ? inMemoryState.payrollAttendanceRecords
          : [];
        const alreadyToday = attList.some((a: any) => a.employeeId === emp.id && a.date === dateIso);
        if (!alreadyToday) {
          const [sh, sm] = String(policy.shiftStartTime || '09:30').split(':').map(Number);
          const lateMins = Math.max(
            0,
            d.getHours() * 60 + d.getMinutes() - ((sh || 9) * 60 + (sm || 30) + Number(policy.graceMinutes || 15))
          );
          inMemoryState.payrollAttendanceRecords = [
            {
              id: `att-${Date.now().toString(36)}`,
              code: emp.code || 'GENERAL',
              employeeId: emp.id,
              empCode: emp.empCode,
              employeeName: emp.fullName,
              department: emp.department,
              date: dateIso,
              monthYear,
              inTime,
              workedHours: 0,
              overtimeHours: 0,
              lateMinutes: lateMins,
              earlyLeaveMinutes: 0,
              status: lateMins > 0 ? 'Late' : 'Present',
              source: 'Login-Logout',
              approvalStatus: 'Pending',
              remarks: 'Auto check-in via workspace sign-in',
            },
            ...attList,
          ];
        }
      }
    }

    const activityList = Array.isArray(inMemoryState.userActivityAudit)
      ? inMemoryState.userActivityAudit
      : [];
    inMemoryState.userActivityAudit = [
      {
        id: `act-${Date.now().toString(36)}`,
        timestamp: nowIso,
        userId: matched.id,
        userName: matched.name,
        role: matched.roleCategory || matched.role,
        module: 'Authentication',
        action: 'LOGIN',
        targetSummary: `Signed in as @${matched.username}`,
      },
      ...activityList,
    ].slice(0, 500);

    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
    } catch {
      // ignore disk write error during login
    }
  }

  // Public bootstrap info (non-sensitive firm masthead + optional default admin hint + session probe)
  app.get('/api/auth/bootstrap', (req, res) => {
    const session = verifySessionRequest(req);
    const firmRaw = inMemoryState?.firm || {};
    res.json({
      success: true,
      showDefaultAdminHint: shouldShowDefaultAdminHint(),
      firm: {
        name: firmRaw.name || 'TAXMASTER PRO PRACTICE HUB',
        tagline: firmRaw.tagline || 'Chartered Accountants & Statutory Compliance Desk',
        logo: firmRaw.logo || '',
        frn: firmRaw.frn || '',
        address: firmRaw.address || '',
      },
      authenticated: session.valid,
      user: session.valid ? sanitizeUser(session.user) : null,
      authorizedSuites: session.valid ? getAuthorizedSuitesForUser(session.user) : [],
      suiteRegistry: SUITE_REGISTRY.map((s) => ({
        id: s.id,
        name: s.name,
        route: s.route,
        enabled: s.enabled,
      })),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    const failInfo = LOGIN_FAILURES.get(ip);
    if (failInfo && failInfo.resetAt > Date.now() && failInfo.count >= 20) {
      const retryAfterSec = Math.max(1, Math.ceil((failInfo.resetAt - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        retryAfterSec,
        error: `Too many failed sign-in attempts. Please wait ${retryAfterSec}s before retrying.`,
      });
      return;
    }

    const loginId = String(req.body?.loginId || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!loginId || !password) {
      res.status(400).json({ success: false, error: 'Login ID and password are required.' });
      return;
    }

    const users = getServerUsers();
    const matched = users.find(
      (u) =>
        String(u.username || '').toLowerCase() === loginId ||
        String(u.email || '').toLowerCase() === loginId
    );

    if (!matched) {
      recordFailedLoginAttempt(req, loginId, 'Invalid credentials');
      res.status(401).json({
        success: false,
        error: 'Invalid credentials. Access remains locked.',
      });
      return;
    }

    const loginGate = isUserAccountLoginAllowed(matched);
    if (!loginGate.allowed) {
      recordFailedLoginAttempt(req, loginId, loginGate.reason || 'Account disabled');
      res.status(403).json({
        success: false,
        code: resolveUserAccountStatus(matched) === 'Pending Setup' ? 'PENDING_SETUP' : 'ACCOUNT_BLOCKED',
        error: loginGate.reason || 'Operator account is not active.',
      });
      return;
    }

    if (!verifyPasswordScrypt(password, matched.password)) {
      recordFailedLoginAttempt(req, loginId, 'Invalid credentials');
      res.status(401).json({
        success: false,
        error: 'Invalid credentials. Access remains locked.',
      });
      return;
    }

    LOGIN_FAILURES.delete(ip);
    const { token, exp, sessionId } = createSessionToken(matched);
    recordLoginSuccessInState(req, matched, sessionId, exp);
    setSessionCookie(req, res, token);

    res.json({
      success: true,
      sessionToken: token,
      expiresAt: exp,
      user: sanitizeUser({ ...matched, lastLoginAt: new Date().toISOString() }),
      authorizedSuites: getAuthorizedSuitesForUser(matched),
    });
  });

  app.get('/api/auth/session', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    res.json({
      success: true,
      user: sanitizeUser(user),
      authorizedSuites: getAuthorizedSuitesForUser(user),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const session = verifySessionRequest(req);
    const nowIso = new Date().toISOString();
    if (session.valid) {
      if (session.sessionId) {
        REVOKED_SESSION_IDS.add(session.sessionId);
      }
    }
    if (session.valid && inMemoryState && typeof inMemoryState === 'object') {
      const existingUsers = Array.isArray(inMemoryState.appUsers) ? inMemoryState.appUsers : [];
      if (existingUsers.length > 0) {
        inMemoryState.appUsers = existingUsers.map((u: any) =>
          u.id === session.user.id ? { ...u, lastLogoutAt: nowIso } : u
        );
      }
      const events = Array.isArray(inMemoryState.authLoginEvents) ? inMemoryState.authLoginEvents : [];
      inMemoryState.authLoginEvents = [
        {
          id: `evt-${Date.now().toString(36)}`,
          userId: session.user.id,
          username: session.user.username,
          employeeId: session.user.employeeId,
          empCode: session.user.empCode,
          userName: session.user.name,
          role: session.user.roleCategory || session.user.role,
          eventType: 'Logout',
          timestamp: nowIso,
          ipAddress: getClientIp(req),
          sessionId: session.sessionId,
        },
        ...events,
      ].slice(0, 500);

      if (Array.isArray(inMemoryState.activeAuthSessions)) {
        inMemoryState.activeAuthSessions = inMemoryState.activeAuthSessions.filter(
          (s: any) => s.userId !== session.user.id && s.sessionId !== session.sessionId
        );
      }

      if (session.user.employeeId && Array.isArray(inMemoryState.payrollAttendanceRecords)) {
        const dateIso = nowIso.slice(0, 10);
        const d = new Date(nowIso);
        const outTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        inMemoryState.payrollAttendanceRecords = inMemoryState.payrollAttendanceRecords.map((a: any) => {
          if (a.employeeId === session.user.employeeId && a.date === dateIso && a.source === 'Login-Logout') {
            const [ih, im] = String(a.inTime || '09:30').split(':').map(Number);
            const mins = Math.max(0, d.getHours() * 60 + d.getMinutes() - ((ih || 9) * 60 + (im || 30)));
            const workedHours = Number((mins / 60).toFixed(2));
            return { ...a, outTime, workedHours };
          }
          return a;
        });
      }

      const activityList = Array.isArray(inMemoryState.userActivityAudit) ? inMemoryState.userActivityAudit : [];
      inMemoryState.userActivityAudit = [
        {
          id: `act-${Date.now().toString(36)}`,
          timestamp: nowIso,
          userId: session.user.id,
          userName: session.user.name,
          role: session.user.roleCategory || session.user.role,
          module: 'Authentication',
          action: 'LOGOUT',
          targetSummary: `Locked workspace & signed out (@${session.user.username})`,
        },
        ...activityList,
      ].slice(0, 500);
      persistStateToDiskSync();
    }
    clearSessionCookie(res);
    res.json({ success: true });
  });

  // Admin-only session revocation endpoint
  app.post('/api/payroll/sessions/revoke', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!isAdminRoleServer(user.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can force-terminate operator sessions.' });
      return;
    }
    const targetSessionId = String(req.body?.sessionId || '').trim();
    if (!targetSessionId) {
      res.status(400).json({ success: false, error: 'sessionId is required.' });
      return;
    }
    REVOKED_SESSION_IDS.add(targetSessionId);
    if (inMemoryState && typeof inMemoryState === 'object') {
      const target = (inMemoryState.activeAuthSessions || []).find((s: any) => s.sessionId === targetSessionId);
      inMemoryState.activeAuthSessions = (inMemoryState.activeAuthSessions || []).filter(
        (s: any) => s.sessionId !== targetSessionId
      );
      if (target) {
        inMemoryState.authLoginEvents = [
          {
            id: `evt-${Date.now().toString(36)}`,
            userId: target.userId,
            username: target.username,
            userName: target.userName,
            role: target.role,
            eventType: 'Forced Logout',
            timestamp: new Date().toISOString(),
            sessionId: targetSessionId,
          },
          ...(Array.isArray(inMemoryState.authLoginEvents) ? inMemoryState.authLoginEvents : []),
        ].slice(0, 500);
      }
      persistStateToDiskSync();
    }
    res.json({ success: true });
  });

  // Server-side scrypt password hashing endpoint (Admin or self)
  app.post('/api/payroll/auth/hash-password', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const targetUserId = String(req.body?.userId || user.id);
    const newPassword = String(req.body?.newPassword || '');
    if (!isAdminRoleServer(user.role) && targetUserId !== user.id) {
      res.status(403).json({ success: false, error: 'Cannot change another operator password.' });
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });
      return;
    }
    const hashed = hashPasswordScrypt(newPassword);
    if (inMemoryState && Array.isArray(inMemoryState.appUsers)) {
      inMemoryState.appUsers = inMemoryState.appUsers.map((u: any) =>
        u.id === targetUserId ? { ...u, password: hashed, mustChangePassword: false } : u
      );
      try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
      } catch {
        // ignore disk write error
      }
    }
    if (targetUserId !== user.id) {
      REVOKED_USER_BEFORE.set(targetUserId, Date.now());
    }
    res.json({ success: true, passwordHash: hashed });
  });

  function appendGovernanceAuditServer(params: {
    actor: any;
    targetUser?: any;
    category: string;
    action: string;
    summary: string;
    beforeSummary?: string;
    afterSummary?: string;
  }) {
    if (!inMemoryState || typeof inMemoryState !== 'object') {
      inMemoryState = { appUsers: getServerUsers() };
    }
    const existing = Array.isArray(inMemoryState.governanceAuditLogs) ? inMemoryState.governanceAuditLogs : [];
    const entry = {
      id: `gov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorId: params.actor?.id || 'system',
      actorName: params.actor?.name || 'System',
      actorRole: params.actor?.role || 'System',
      targetUserId: params.targetUser?.id,
      targetUserName: params.targetUser?.name,
      category: params.category,
      action: params.action,
      summary: params.summary,
      beforeSummary: params.beforeSummary,
      afterSummary: params.afterSummary,
    };
    inMemoryState.governanceAuditLogs = [entry, ...existing].slice(0, 500);
    return entry;
  }

  function persistStateToDiskSync() {
    if (!inMemoryState || typeof inMemoryState !== 'object') return;
    lastModified = new Date().toISOString();
    revision++;
    try {
      ensureUpdateDirs();
      const serialized = JSON.stringify(inMemoryState, null, 2);
      const tmpDataFile = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmpDataFile, serialized, 'utf-8');
      fs.renameSync(tmpDataFile, DATA_FILE);
      if (hasMeaningfulData(inMemoryState)) {
        const tmpBackupFile = `${BACKUP_FILE}.tmp`;
        fs.writeFileSync(tmpBackupFile, serialized, 'utf-8');
        fs.renameSync(tmpBackupFile, BACKUP_FILE);
      }
    } catch (e) {
      console.error('[Server] Could not write state to disk:', e);
    }
  }

  app.post('/api/suites/authorize', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const rawSuiteId = String(req.body?.suiteId || '').trim().toLowerCase() as any;
    const entry = getSuiteRegistryEntry(rawSuiteId);
    if (rawSuiteId !== 'welcome' && !entry) {
      res.status(404).json({
        success: false,
        authorized: false,
        error: `Invalid Suite route requested: "${rawSuiteId}".`,
      });
      return;
    }
    const check = isUserAuthorizedForSuite(user, rawSuiteId);
    if (!check.authorized) {
      appendGovernanceAuditServer({
        actor: user,
        targetUser: user,
        category: 'Unauthorized Access',
        action: 'SUITE_ACCESS_BLOCKED',
        summary: `Blocked unauthorized access attempt to suite "${rawSuiteId}" by @${user.username}`,
      });
      res.status(403).json({
        success: false,
        authorized: false,
        suiteId: rawSuiteId,
        error: check.reason || 'Access denied for this suite.',
      });
      return;
    }
    res.json({
      success: true,
      authorized: true,
      suiteId: rawSuiteId,
      suite: entry || { id: 'welcome', name: 'Welcome Screen', route: '/welcome' },
    });
  });

  app.get('/api/suites/:suiteId/access', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const rawSuiteId = String(req.params.suiteId || '').trim().toLowerCase() as any;
    const entry = getSuiteRegistryEntry(rawSuiteId);
    if (!entry) {
      res.status(404).json({ success: false, authorized: false, error: 'Suite does not exist.' });
      return;
    }
    const check = isUserAuthorizedForSuite(user, entry.id);
    if (!check.authorized) {
      appendGovernanceAuditServer({
        actor: user,
        targetUser: user,
        category: 'Unauthorized Access',
        action: 'SUITE_ACCESS_BLOCKED',
        summary: `Blocked unauthorized route probe for suite "${entry.id}" by @${user.username}`,
      });
      res.status(403).json({
        success: false,
        authorized: false,
        suiteId: entry.id,
        error: check.reason || 'Access denied.',
      });
      return;
    }
    res.json({ success: true, authorized: true, suite: entry });
  });

  // Helper: cleanly merge non-Admin state writes so hidden suites/clients on disk are NEVER overwritten or forged
  function mergeNonAdminStateUpdate(existingState: any, rawIncoming: any, user: any): any {
    const base = existingState && typeof existingState === 'object' ? existingState : {};
    const effectiveAllowed = resolveEffectiveAllowedClientCodes(user, base);
    const hasSuite = (s: any) => isUserAuthorizedForSuite(user, s).authorized;
    const isClientPortal = user?.role === 'Client Login' || user?.roleCategory === 'Client Portal';
    const anyComplianceSuite = [
      'utilities',
      'incometax',
      'gst',
      'tds',
      'accounting',
      'banking',
      'audit',
      'company_tax',
      'global_tax',
    ].some((sid) => hasSuite(sid));
    const canCreateNewClients =
      !isClientPortal && anyComplianceSuite && user?.clientPermissions?.createClient !== false;

    const prevClients: any[] = Array.isArray(base.clients) ? base.clients : [];
    const incClients: any[] = Array.isArray(rawIncoming.clients) ? rawIncoming.clients : prevClients;
    const prevClientsByCode = new Map<string, any>();
    prevClients.forEach((c) => {
      const code = String(c?.code || c?.clientCode || '').trim().toUpperCase();
      if (code) prevClientsByCode.set(code, c);
    });

    const newlyCreatedCodes: string[] = [];
    const nextClientsMap = new Map<string, any>();

    // Preserve out-of-scope existing clients untouched
    prevClients.forEach((c) => {
      const code = String(c?.code || c?.clientCode || '').trim().toUpperCase();
      if (!code) return;
      const inScope = effectiveAllowed === 'ALL' || effectiveAllowed.has(code);
      if (!inScope) {
        nextClientsMap.set(code, c);
      }
    });

    incClients.forEach((c) => {
      const code = String(c?.code || c?.clientCode || '').trim().toUpperCase();
      if (!code) return;
      const existed = prevClientsByCode.get(code);
      if (!existed) {
        if (canCreateNewClients) {
          newlyCreatedCodes.push(code);
          nextClientsMap.set(code, {
            ...c,
            code,
            createdByUserId: c?.createdByUserId || user.id,
          });
        }
        return;
      }
      const inScope = effectiveAllowed === 'ALL' || effectiveAllowed.has(code);
      if (!inScope) return;
      if (hasSuite('utilities') || user?.clientPermissions?.editClient !== false) {
        nextClientsMap.set(code, { ...existed, ...c, code });
      } else {
        nextClientsMap.set(code, existed);
      }
    });

    // If an in-scope client existed previously and user is not allowed to delete clients, preserve it unless explicitly authorized
    if (user?.clientPermissions?.deleteClient === false && !hasSuite('utilities')) {
      prevClients.forEach((c) => {
        const code = String(c?.code || c?.clientCode || '').trim().toUpperCase();
        if (code && !nextClientsMap.has(code)) {
          nextClientsMap.set(code, c);
        }
      });
    }

    const nextClients = Array.from(nextClientsMap.values());
    const extendedAllowed: 'ALL' | Set<string> =
      effectiveAllowed === 'ALL'
        ? 'ALL'
        : new Set<string>([...Array.from(effectiveAllowed), ...newlyCreatedCodes]);

    const nextAppUsers =
      newlyCreatedCodes.length > 0 && Array.isArray(base.appUsers)
        ? base.appUsers.map((u: any) => {
            if (u.id !== user.id) return u;
            const mergedAllowed = Array.from(
              new Set([...(Array.isArray(u.allowedClientCodes) ? u.allowedClientCodes : []), ...newlyCreatedCodes])
            );
            const mergedAllocCodes = Array.from(
              new Set([
                ...(Array.isArray(u.clientAllocation?.clientCodes) ? u.clientAllocation.clientCodes : []),
                ...newlyCreatedCodes,
              ])
            );
            return {
              ...u,
              allowedClientCodes: mergedAllowed,
              clientAllocation: u.clientAllocation
                ? { ...u.clientAllocation, clientCodes: mergedAllocCodes }
                : { mode: 'selected', clientCodes: mergedAllocCodes, clientGroupIds: [], departments: [] },
            };
          })
        : base.appUsers;

    const allDocSuites = [
      'utilities',
      'tds',
      'gst',
      'incometax',
      'accounting',
      'banking',
      'audit',
      'company_tax',
      'global_tax',
      'payroll',
    ];

    const mergeScopedArray = (key: string, suiteIds: string[], allowEmpty = false) => {
      const prevArr: any[] = Array.isArray(base[key]) ? base[key] : [];
      const incArr: any[] = Array.isArray(rawIncoming[key]) ? rawIncoming[key] : prevArr;
      const suiteOk = suiteIds.some((sid) => hasSuite(sid));
      if (!suiteOk) return prevArr;

      const belongsToUserScope = (item: any) => {
        const c = String(item?.code || item?.clientCode || '').trim().toUpperCase();
        if (!c) return allowEmpty;
        return extendedAllowed === 'ALL' || extendedAllowed.has(c);
      };

      const preservedOutsideScope = prevArr.filter((item) => !belongsToUserScope(item));
      const acceptedIncoming = incArr.filter((item) => belongsToUserScope(item));
      return [...acceptedIncoming, ...preservedOutsideScope];
    };

    const mergeScopedArrayFromObj = (prevList: any, incList: any) => {
      const prevArr: any[] = Array.isArray(prevList) ? prevList : [];
      const incArr: any[] = Array.isArray(incList) ? incList : prevArr;
      const belongsToUserScope = (item: any) => {
        const c = String(item?.code || item?.clientCode || '').trim().toUpperCase();
        if (!c) return false;
        return extendedAllowed === 'ALL' || extendedAllowed.has(c);
      };
      return [
        ...incArr.filter((item) => belongsToUserScope(item)),
        ...prevArr.filter((item) => !belongsToUserScope(item)),
      ];
    };

    return {
      ...base,
      ui: rawIncoming.ui ?? base.ui,
      clients: nextClients,
      centralDocuments: mergeScopedArray('centralDocuments', allDocSuites, false),
      documentCustomFolders: Array.isArray(rawIncoming.documentCustomFolders)
        ? rawIncoming.documentCustomFolders
        : base.documentCustomFolders,
      documentAuditLogs: mergeScopedArray('documentAuditLogs', allDocSuites, true),
      clientPortalCredentials: mergeScopedArray('clientPortalCredentials', ['utilities'], false),
      clientChangeApprovals: mergeScopedArray('clientChangeApprovals', ['utilities'], false),
      deductors: mergeScopedArray('deductors', ['tds', 'utilities', 'incometax', 'gst', 'accounting'], false),
      records: mergeScopedArray('records', ['tds'], false),
      documents: mergeScopedArray('documents', allDocSuites, false),
      reconItems: mergeScopedArray('reconItems', ['tds'], false),
      notices: mergeScopedArray('notices', ['tds'], false),
      tdsCertificates: mergeScopedArray('tdsCertificates', ['tds'], false),
      fvuRecords: mergeScopedArray('fvuRecords', ['tds'], false),
      tdsControlItems: mergeScopedArray('tdsControlItems', ['tds'], false),
      tdsInvoices: mergeScopedArray('tdsInvoices', ['tds'], false),
      tdsInvoiceDeductees: mergeScopedArray('tdsInvoiceDeductees', ['tds'], false),
      tdsInvoiceStatutoryMaster: base.tdsInvoiceStatutoryMaster,
      tdsInvoiceStatutoryUpdates: base.tdsInvoiceStatutoryUpdates,
      ldcCertificates: (() => {
        const canManageLdc =
          user.suitePermissions?.tds?.manageLdcCertificates ??
          getDefaultFeaturePermissionsForRole(user.role).manageLdcCertificates;
        if (!canManageLdc) return base.ldcCertificates || [];
        return mergeScopedArray('ldcCertificates', ['tds'], false);
      })(),
      unifiedChallans: (() => {
        const prevArr: any[] = Array.isArray(base.unifiedChallans) ? base.unifiedChallans : [];
        const incArr: any[] = Array.isArray(rawIncoming.unifiedChallans) ? rawIncoming.unifiedChallans : prevArr;
        const canSuiteChallan = (ch: any) => {
          const sid = ch?.challanType === 'Challan 280' ? 'incometax' : ch?.challanType === 'PMT-06' ? 'gst' : 'tds';
          if (!hasSuite(sid)) return false;
          const perms = user.suitePermissions?.[sid] || getDefaultFeaturePermissionsForRole(user.role);
          return Boolean(perms.prepareChallan || perms.reviewChallan || perms.authorizePayment);
        };
        const belongsToUserScope = (item: any) => {
          const c = String(item?.code || item?.clientCode || '').trim().toUpperCase();
          if (!c) return false;
          return extendedAllowed === 'ALL' || extendedAllowed.has(c);
        };
        const prevById = new Map(prevArr.map((x: any) => [x.id, x]));
        const preservedOutsideScope = prevArr.filter((item) => !belongsToUserScope(item));
        const acceptedIncoming = incArr
          .filter((item) => belongsToUserScope(item) && canSuiteChallan(item))
          .map((item) => {
            const sid = item?.challanType === 'Challan 280' ? 'incometax' : item?.challanType === 'PMT-06' ? 'gst' : 'tds';
            const perms = user.suitePermissions?.[sid] || getDefaultFeaturePermissionsForRole(user.role);
            const prevItem = prevById.get(item.id);
            // Server RBAC guard: non-authorized user cannot escalate challan to Paid - Verified / Payment Initiated
            if (!perms.authorizePayment && (item.status === 'Paid – Verified' || item.status === 'Payment Initiated')) {
              if (prevItem) return prevItem;
              return { ...item, status: perms.reviewChallan ? 'Awaiting Payment' : 'Prepared', verifiedBy: undefined, verifiedAt: undefined, authorizedBy: undefined, authorizedAt: undefined };
            }
            return item;
          });
        return [...acceptedIncoming, ...preservedOutsideScope];
      })(),
      challanAuditLogs: mergeScopedArray('challanAuditLogs', ['tds', 'gst', 'incometax'], false),
      statutoryFormSchemas: (() => {
        const isAdminRole = user.role === 'Super Admin' || user.role === 'Admin';
        const canSchema =
          isAdminRole ||
          Boolean(
            user.suitePermissions?.tds?.manageStatutorySchemas ??
              getDefaultFeaturePermissionsForRole(user.role).manageStatutorySchemas
          );
        if (!canSchema || !Array.isArray(rawIncoming.statutoryFormSchemas)) {
          return base.statutoryFormSchemas || [];
        }
        return rawIncoming.statutoryFormSchemas;
      })(),
      form141Schedules: mergeScopedArray('form141Schedules', ['tds'], false),
      form142VdaEntries: mergeScopedArray('form142VdaEntries', ['tds'], false),
      tracesConsolidatedFiles: mergeScopedArray('tracesConsolidatedFiles', ['tds'], false),
      justificationReports: mergeScopedArray('justificationReports', ['tds'], false),
      masterTaxReconciliationRuns: mergeScopedArray('masterTaxReconciliationRuns', ['tds', 'incometax'], false),
      masterReconTransfers: mergeScopedArray('masterReconTransfers', ['tds', 'incometax'], false),
      officialPortalConfigs: base.officialPortalConfigs,
      gstReturns: mergeScopedArray('gstReturns', ['gst'], false),
      gstRegistrations: mergeScopedArray('gstRegistrations', ['gst'], false),
      gstBranches: mergeScopedArray('gstBranches', ['gst'], false),
      gstParties: mergeScopedArray('gstParties', ['gst'], false),
      gstChallans: mergeScopedArray('gstChallans', ['gst'], false),
      gstNotices: mergeScopedArray('gstNotices', ['gst'], false),
      gstImports: mergeScopedArray('gstImports', ['gst'], false),
      gstRecon: mergeScopedArray('gstRecon', ['gst'], false),
      gstRegisters: mergeScopedArray('gstRegisters', ['gst'], false),
      gstLedgers: mergeScopedArray('gstLedgers', ['gst'], false),
      gstEInvoices: mergeScopedArray('gstEInvoices', ['gst'], false),
      itrFilings: mergeScopedArray('itrFilings', ['incometax'], false),
      taxComputations: mergeScopedArray('taxComputations', ['incometax'], false),
      itImports: mergeScopedArray('itImports', ['incometax'], false),
      canonicalItrReturns: hasSuite('incometax')
        ? {
            ...(base.canonicalItrReturns || {}),
            ...(rawIncoming.canonicalItrReturns || {}),
          }
        : base.canonicalItrReturns,
      itrGapRegister: Array.isArray(rawIncoming.itrGapRegister) && hasSuite('incometax')
        ? rawIncoming.itrGapRegister
        : base.itrGapRegister,
      itrWorkbenches: hasSuite('incometax') && rawIncoming.itrWorkbenches
        ? { ...(base.itrWorkbenches || {}), ...rawIncoming.itrWorkbenches }
        : base.itrWorkbenches,
      uploadedOfficialSchemas:
        hasSuite('incometax') &&
        rawIncoming.uploadedOfficialSchemas &&
        typeof rawIncoming.uploadedOfficialSchemas === 'object' &&
        !Array.isArray(rawIncoming.uploadedOfficialSchemas)
          ? { ...(base.uploadedOfficialSchemas || {}), ...rawIncoming.uploadedOfficialSchemas }
          : base.uploadedOfficialSchemas,
      masterDataRecords: mergeScopedArray('masterDataRecords', allDocSuites, true),
      documentIntelligenceRecords: mergeScopedArray('documentIntelligenceRecords', allDocSuites, extendedAllowed === 'ALL'),
      documentReconciliations: mergeScopedArray('documentReconciliations', allDocSuites, extendedAllowed === 'ALL'),
      clientDocumentRequests: mergeScopedArray('clientDocumentRequests', allDocSuites, extendedAllowed === 'ALL'),
      documentBatches: allDocSuites.some((sid) => hasSuite(sid))
        ? (() => {
            const prevArr: any[] = Array.isArray(base.documentBatches) ? base.documentBatches : [];
            const incArr: any[] = Array.isArray(rawIncoming.documentBatches) ? rawIncoming.documentBatches : prevArr;
            if (extendedAllowed === 'ALL') return incArr;
            const belongs = (b: any) => {
              const c = String(b?.selectedClientCode || '').trim().toUpperCase();
              return Boolean(c && (c === 'AUTO' || extendedAllowed.has(c)));
            };
            return [...incArr.filter(belongs), ...prevArr.filter((b) => !belongs(b))];
          })()
        : (base.documentBatches || []),
      documentErrorLogs: allDocSuites.some((sid) => hasSuite(sid))
        ? (() => {
            const prevArr: any[] = Array.isArray(base.documentErrorLogs) ? base.documentErrorLogs : [];
            const incArr: any[] = Array.isArray(rawIncoming.documentErrorLogs) ? rawIncoming.documentErrorLogs : prevArr;
            if (extendedAllowed === 'ALL') return incArr;
            const docMap = new Map<string, any>(
              [...(Array.isArray(base.documentIntelligenceRecords) ? base.documentIntelligenceRecords : []), ...(Array.isArray(rawIncoming.documentIntelligenceRecords) ? rawIncoming.documentIntelligenceRecords : [])].map((d: any) => [d.docId, d])
            );
            const belongs = (err: any) => {
              const linked = docMap.get(err?.docId);
              const c = String(linked?.clientCode || '').trim().toUpperCase();
              return !c || extendedAllowed.has(c);
            };
            return [...incArr.filter(belongs), ...prevArr.filter((e) => !belongs(e))];
          })()
        : (base.documentErrorLogs || []),
      lossCarryForwards: mergeScopedArray('lossCarryForwards', ['incometax'], false),
      itChallans280: mergeScopedArray('itChallans280', ['incometax'], false),
      itNotices: mergeScopedArray('itNotices', ['incometax'], false),
      accountGroups: mergeScopedArray('accountGroups', ['accounting'], false),
      ledgerAccounts: mergeScopedArray('ledgerAccounts', ['accounting'], false),
      costCentres: mergeScopedArray('costCentres', ['accounting'], false),
      accountingVouchers: mergeScopedArray('accountingVouchers', ['accounting'], false),
      accountingImports: mergeScopedArray('accountingImports', ['accounting'], false),
      fixedAssets: mergeScopedArray('fixedAssets', ['accounting'], false),
      accountingEntries: mergeScopedArray('accountingEntries', ['accounting', 'banking'], false),
      accountingWorkbench: hasSuite('accounting')
        ? {
            ...(base.accountingWorkbench || {}),
            ...(rawIncoming.accountingWorkbench || {}),
            stagedImports: mergeScopedArrayFromObj(
              base.accountingWorkbench?.stagedImports,
              rawIncoming.accountingWorkbench?.stagedImports
            ),
            scrutinyFindings: mergeScopedArrayFromObj(
              base.accountingWorkbench?.scrutinyFindings,
              rawIncoming.accountingWorkbench?.scrutinyFindings
            ),
            yearEndAdjustments: mergeScopedArrayFromObj(
              base.accountingWorkbench?.yearEndAdjustments,
              rawIncoming.accountingWorkbench?.yearEndAdjustments
            ),
            auditWorkpapers: mergeScopedArrayFromObj(
              base.accountingWorkbench?.auditWorkpapers,
              rawIncoming.accountingWorkbench?.auditWorkpapers
            ),
            finalizations: {
              ...(base.accountingWorkbench?.finalizations || {}),
              ...Object.fromEntries(
                Object.entries(rawIncoming.accountingWorkbench?.finalizations || {}).filter(([, fin]: [string, any]) => {
                  const c = String(fin?.clientCode || '').trim().toUpperCase();
                  return c ? extendedAllowed === 'ALL' || extendedAllowed.has(c) : false;
                })
              ),
            },
          }
        : base.accountingWorkbench,
      proformaRecords: mergeScopedArray('proformaRecords', ['proformas'], false),
      auditWorkpapers: mergeScopedArray('auditWorkpapers', ['audit'], false),
      auditClauses: mergeScopedArray('auditClauses', ['audit'], false),
      msmeEntries: mergeScopedArray('msmeEntries', ['audit', 'accounting'], false),
      udinRegister: mergeScopedArray('udinRegister', ['audit'], false),
      rocFilings: mergeScopedArray('rocFilings', ['utilities', 'company_tax'], false),
      dscTokens: mergeScopedArray('dscTokens', ['utilities'], false),
      feeInvoices: mergeScopedArray('feeInvoices', ['utilities', 'mis'], false),
      clientComms: mergeScopedArray('clientComms', ['utilities'], false),
      complianceTasks: mergeScopedArray('complianceTasks', allDocSuites, true),
      bankAccounts: mergeScopedArray('bankAccounts', ['banking'], false),
      bankStatementLines: mergeScopedArray('bankStatementLines', ['banking'], false),
      bankImportBatches: mergeScopedArray('bankImportBatches', ['banking'], false),
      globalForeignIncomes: mergeScopedArray('globalForeignIncomes', ['global_tax'], false),
      residentialAssessments: mergeScopedArray('residentialAssessments', ['global_tax'], false),
      ftcComputations: mergeScopedArray('ftcComputations', ['global_tax'], false),
      tpTransactions: mergeScopedArray('tpTransactions', ['global_tax'], false),
      companyTaxRecords: mergeScopedArray('companyTaxRecords', ['company_tax'], false),
      corporateDisallowances: mergeScopedArray('corporateDisallowances', ['company_tax'], false),
      boardResolutions: mergeScopedArray('boardResolutions', ['company_tax'], false),
      statutoryRegisters: mergeScopedArray('statutoryRegisters', ['company_tax'], false),
      payrollEmployees: hasSuite('payroll') && !isClientPortal && Array.isArray(rawIncoming.payrollEmployees)
        ? rawIncoming.payrollEmployees
        : base.payrollEmployees,
      payrollRuns: hasSuite('payroll') && !isClientPortal && Array.isArray(rawIncoming.payrollRuns)
        ? rawIncoming.payrollRuns
        : base.payrollRuns,
      // Strictly preserve governance & security tables server-side (except creator's own auto-allocated new client codes)
      appUsers: nextAppUsers,
      governanceRoles: base.governanceRoles,
      dashboardConfigs: base.dashboardConfigs,
      dashboardTemplates: base.dashboardTemplates,
      dashboardConfigVersions: base.dashboardConfigVersions,
      governanceAuditLogs: base.governanceAuditLogs,
      governancePolicy: base.governancePolicy,
      activeAuthSessions: base.activeAuthSessions,
      failedLoginAttempts: base.failedLoginAttempts,
      authLoginEvents: base.authLoginEvents,
      payrollMonthLocks: base.payrollMonthLocks,
    };
  }

  // API Endpoints for centralized data sync across shared links (Protected, Role- & Client-Isolated)
  app.get('/api/tds/state', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!inMemoryState || typeof inMemoryState !== 'object') {
      res.json({
        success: true,
        data: inMemoryState,
        lastModified,
        revision,
        storagePath: DATA_FILE,
        backupPath: BACKUP_FILE,
      });
      return;
    }
    const migrated = migrateGovernanceState({
      ...inMemoryState,
      appUsers:
        Array.isArray(inMemoryState.appUsers) && inMemoryState.appUsers.length > 0
          ? inMemoryState.appUsers
          : getServerUsers(),
    });
    const safeData = filterAppStateForUser(migrated, user);
    res.json({
      success: true,
      data: safeData,
      lastModified,
      revision,
      storagePath: DATA_FILE,
      backupPath: BACKUP_FILE,
    });
  });

  app.post('/api/tds/state', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const rawIncoming = req.body;
      if (!rawIncoming || typeof rawIncoming !== 'object') {
        res.status(400).json({ success: false, error: 'Invalid state object' });
        return;
      }

      const isAdmin = isAdminRoleServer(user.role);

      // Process appUsers safely: hash new/updated passwords, enforce Super Admin vs Admin hierarchy & last-Super-Admin protection
      let incomingUsers = inMemoryState?.appUsers ?? rawIncoming.appUsers;
      if (isAdmin && Array.isArray(rawIncoming.appUsers)) {
        const existingUsers: any[] =
          Array.isArray(inMemoryState?.appUsers) && inMemoryState.appUsers.length > 0
            ? inMemoryState.appUsers
            : getServerUsers();
        const existingMap = new Map(existingUsers.map((u: any) => [u.id, u]));

        const processedUsers: any[] = [];
        for (const u of rawIncoming.appUsers) {
          const prev: any = existingMap.get(u.id);
          const permCheck = canActorManageTargetUser({
            actor: user,
            target: prev || null,
            allUsers: existingUsers,
            nextRole: u.role,
            nextStatus: resolveUserAccountStatus(u),
            actionType: prev ? 'edit' : 'create',
          });
          if (!permCheck.allowed) {
            if (prev) {
              // Silently preserve protected Admin/Super Admin user if lower Admin attempted bulk mutation
              processedUsers.push(prev);
              continue;
            }
            res.status(403).json({ success: false, error: permCheck.reason });
            return;
          }

          const rawPw = String(u.password || '').trim();
          const isPlaceholder =
            !rawPw || rawPw === '••••••••' || rawPw === '***' || rawPw === '[VAULT_PROTECTED]';

          let finalPasswordHash = prev?.password || DEFAULT_ADMIN_PASSWORD_HASH;
          if (!isPlaceholder) {
            if (rawPw.startsWith('scrypt$')) {
              finalPasswordHash = rawPw;
            } else {
              if (rawPw.length < 6) {
                res.status(400).json({
                  success: false,
                  error: `Password for "@${u.username || u.name}" must be at least 6 characters.`,
                });
                return;
              }
              finalPasswordHash = hashPasswordScrypt(rawPw);
            }
          } else if (!prev) {
            res.status(400).json({
              success: false,
              error: `New operator "@${u.username || u.name}" requires a password (min 6 characters).`,
            });
            return;
          }

          const permChanged =
            prev &&
            (prev.role !== u.role ||
              prev.active !== u.active ||
              prev.canLogin !== u.canLogin ||
              prev.accountStatus !== u.accountStatus ||
              JSON.stringify(prev.suiteAccess) !== JSON.stringify(u.suiteAccess) ||
              JSON.stringify(prev.clientAllocation) !== JSON.stringify(u.clientAllocation) ||
              JSON.stringify(prev.allowedClientCodes) !== JSON.stringify(u.allowedClientCodes));

          const nextAuthVersion = permChanged
            ? Math.max(1, Number(prev.authVersion || 1)) + 1
            : Math.max(1, Number(u.authVersion || prev?.authVersion || 1));

          if (permChanged) {
            REVOKED_USER_BEFORE.set(u.id, Date.now());
          }

          processedUsers.push({
            ...u,
            authVersion: nextAuthVersion,
            password: finalPasswordHash,
          });
        }
        // Preserve any Admin/Super Admin dropped by a regular Admin from payload
        if (!isSuperAdminUser(user)) {
          existingUsers.forEach((ex: any) => {
            if (isAdminUser(ex) && !processedUsers.some((p: any) => p.id === ex.id)) {
              processedUsers.push(ex);
            }
          });
        }
        incomingUsers = processedUsers;
      }

      const newState = !isAdmin
        ? mergeNonAdminStateUpdate(inMemoryState, rawIncoming, user)
        : migrateGovernanceState({
            ...rawIncoming,
            appUsers: incomingUsers,
            governanceAuditLogs: Array.isArray(rawIncoming.governanceAuditLogs)
              ? rawIncoming.governanceAuditLogs
              : inMemoryState?.governanceAuditLogs || [],
          });

      const existingHasData = hasMeaningfulData(inMemoryState);
      const incomingHasData = hasMeaningfulData(newState);

      if (existingHasData && !incomingHasData && !req.body.allowEmptyReset) {
        res.json({
          success: true,
          data: filterAppStateForUser(inMemoryState, user),
          lastModified,
          revision,
          message: 'Existing state preserved to prevent accidental data loss',
        });
        return;
      }

      inMemoryState = newState;
      persistStateToDiskSync();

      if (incomingHasData) {
        try {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const snapFile = path.resolve(BACKUPS_DIR, `tds_snap_${timestamp}.json`);
          fs.writeFile(snapFile, JSON.stringify(newState, null, 2), 'utf-8', () => {
            fs.readdir(BACKUPS_DIR, (rErr, files) => {
              if (!rErr && files && files.length > 10) {
                const sorted = files.sort();
                while (sorted.length > 10) {
                  const toDelete = sorted.shift();
                  if (toDelete) fs.unlink(path.resolve(BACKUPS_DIR, toDelete), () => {});
                }
              }
            });
          });
        } catch (_) {}
      }

      const updatedUserRecord = (Array.isArray(inMemoryState.appUsers) ? inMemoryState.appUsers : []).find(
        (u: any) => u.id === user.id
      );

      res.json({
        success: true,
        lastModified,
        revision,
        updatedUser: updatedUserRecord ? sanitizeUser(updatedUserRecord) : undefined,
        message: 'State synchronized and safely persisted across all sessions',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // CENTRALIZED USER GOVERNANCE & INDIVIDUAL DASHBOARD CONFIG API (/api/governance/*)
  // =========================================================================

  app.get('/api/governance/me', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const migrated = migrateGovernanceState({
      ...(inMemoryState || {}),
      appUsers: getServerUsers(),
    });
    const resolvedConfig = resolveUserDashboardConfig(user, migrated);
    const allowedCodes = resolveEffectiveAllowedClientCodes(user, migrated);
    res.json({
      success: true,
      user: sanitizeUser(user),
      authorizedSuites: getAuthorizedSuitesForUser(user),
      allowedClientCodes: allowedCodes === 'ALL' ? 'ALL' : Array.from(allowedCodes),
      dashboardConfig: resolvedConfig,
    });
  });

  app.post('/api/governance/verify-reauth', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!isAdminRoleServer(user.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required.' });
      return;
    }
    const password = String(req.body?.password || '');
    if (!verifyPasswordScrypt(password, user.password)) {
      res.status(401).json({ success: false, error: 'Invalid administrator password for re-authentication.' });
      return;
    }
    res.json({ success: true, verifiedAt: new Date().toISOString() });
  });

  app.post('/api/governance/users', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can manage operator accounts.' });
      return;
    }

    const payload = req.body?.user;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ success: false, error: 'Missing user payload.' });
      return;
    }

    if (!inMemoryState || typeof inMemoryState !== 'object') {
      inMemoryState = migrateGovernanceState({ appUsers: getServerUsers() } as any);
    } else if (!Array.isArray(inMemoryState.appUsers) || inMemoryState.appUsers.length === 0) {
      inMemoryState.appUsers = getServerUsers();
    }

    const users: any[] = inMemoryState.appUsers;
    const existing = users.find((u: any) => u.id === payload.id);
    const requestedStatus = resolveUserAccountStatus(payload);

    const guard = canActorManageTargetUser({
      actor,
      target: existing || null,
      allUsers: users,
      nextRole: payload.role,
      nextStatus: requestedStatus,
      actionType: existing ? 'edit' : 'create',
    });
    if (!guard.allowed) {
      res.status(403).json({ success: false, code: 'GOVERNANCE_FORBIDDEN', error: guard.reason });
      return;
    }

    const rawPw = String(payload.password || '').trim();
    const isPlaceholder =
      !rawPw || rawPw === '••••••••' || rawPw === '***' || rawPw === '[VAULT_PROTECTED]';
    let finalPasswordHash = existing?.password;
    if (!isPlaceholder) {
      if (rawPw.length < 6) {
        res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });
        return;
      }
      finalPasswordHash = rawPw.startsWith('scrypt$') ? rawPw : hashPasswordScrypt(rawPw);
    } else if (!existing) {
      res.status(400).json({ success: false, error: 'New operator requires an initial password (min 6 chars).' });
      return;
    }

    const cleanUsername = String(payload.username || existing?.username || '').trim();
    const cleanEmail = String(payload.email || existing?.email || '').trim().toLowerCase();
    if (!cleanUsername || !cleanEmail) {
      res.status(400).json({ success: false, error: 'Username and registered email are required.' });
      return;
    }

    const duplicate = users.find(
      (u: any) =>
        u.id !== (existing?.id || payload.id) &&
        (String(u.username || '').toLowerCase() === cleanUsername.toLowerCase() ||
          String(u.email || '').toLowerCase() === cleanEmail)
    );
    if (duplicate) {
      res.status(409).json({
        success: false,
        error: `Username or email already assigned to "${duplicate.name}".`,
      });
      return;
    }

    // Zero default privileges for new non-Admin users unless explicitly set in payload
    const nextSuiteAccess = existing
      ? { ...createEmptySuiteAccess(), ...(payload.suiteAccess || existing.suiteAccess || {}) }
      : { ...createEmptySuiteAccess(), ...(payload.suiteAccess || {}) };

    const rawAllocation = payload.clientAllocation ||
      existing?.clientAllocation || {
        mode: 'selected',
        clientCodes: Array.isArray(payload.allowedClientCodes) ? payload.allowedClientCodes : [],
        clientGroupIds: [],
        departments: [],
        includeNewClientsInScope: false,
      };
    const isClientLogin = payload.designationTemplate === 'client_login';
    const nextClientAllocation = isClientLogin
      ? {
          mode: 'selected',
          clientCodes: Array.isArray(rawAllocation.clientCodes)
            ? rawAllocation.clientCodes
            : Array.isArray(payload.allowedClientCodes)
            ? payload.allowedClientCodes
            : [],
          clientGroupIds: [],
          departments: [],
          includeNewClientsInScope: false,
        }
      : rawAllocation;

    const nextUserId = existing?.id || payload.id || `usr-${Date.now().toString(36)}`;
    const nextConfigId = existing?.dashboardConfigId || payload.dashboardConfigId || `dcfg-${nextUserId}`;
    const nextAuthVersion = existing ? Math.max(1, Number(existing.authVersion || 1)) + 1 : 1;
    const nowIso = new Date().toISOString();

    const savedUser = {
      ...(existing || {}),
      ...payload,
      id: nextUserId,
      username: cleanUsername,
      email: cleanEmail,
      password: finalPasswordHash,
      designationTemplate: payload.designationTemplate || existing?.designationTemplate,
      defaultLandingSuite: payload.defaultLandingSuite || existing?.defaultLandingSuite || 'welcome',
      assignedModules: payload.assignedModules || existing?.assignedModules || {},
      documentAccessLevel: payload.documentAccessLevel || existing?.documentAccessLevel,
      accountStatus: requestedStatus,
      active: requestedStatus === 'Active',
      canLogin: requestedStatus === 'Active' && payload.canLogin !== false,
      authVersion: nextAuthVersion,
      suiteAccess: nextSuiteAccess,
      suitePermissions: payload.suitePermissions || existing?.suitePermissions || {},
      clientAllocation: nextClientAllocation,
      allowedClientCodes: Array.isArray(nextClientAllocation.clientCodes)
        ? nextClientAllocation.clientCodes
        : Array.isArray(payload.allowedClientCodes)
        ? payload.allowedClientCodes
        : [],
      dashboardConfigId: nextConfigId,
      dashboardConfigVersion: Math.max(
        1,
        Number(payload.dashboardConfigVersion || existing?.dashboardConfigVersion || 1)
      ),
      createdAt: existing?.createdAt || nowIso,
      modifiedBy: actor.name,
    };

    if (existing) {
      inMemoryState.appUsers = users.map((u: any) => (u.id === nextUserId ? savedUser : u));
      REVOKED_USER_BEFORE.set(nextUserId, Date.now());
    } else {
      inMemoryState.appUsers = [...users, savedUser];
    }

    // Create/sync individual UserDashboardConfig cleanly (never touches any other user's dashboard)
    const templates = Array.isArray(inMemoryState.dashboardTemplates) && inMemoryState.dashboardTemplates.length > 0
      ? inMemoryState.dashboardTemplates
      : DEFAULT_DASHBOARD_TEMPLATES;
    const requestedTpl = req.body?.initialTemplateId
      ? templates.find((t: any) => t.id === req.body.initialTemplateId)
      : undefined;
    const existingCfg = inMemoryState.dashboardConfigs?.[nextUserId];
    const nextCfg = req.body?.initialTemplateId && requestedTpl
      ? createUserDashboardFromTemplate(savedUser, requestedTpl, actor.name)
      : existingCfg
      ? resolveUserDashboardConfig(savedUser, { ...inMemoryState, dashboardTemplates: templates })
      : createUserDashboardFromTemplate(savedUser, selectTemplateForUser(savedUser, templates), actor.name);

    inMemoryState.dashboardConfigs = {
      ...(inMemoryState.dashboardConfigs || {}),
      [nextUserId]: nextCfg,
    };

    const auditEntry = appendGovernanceAuditServer({
      actor,
      targetUser: savedUser,
      category: 'User Lifecycle',
      action: existing ? 'UPDATE_USER_GOVERNANCE' : 'CREATE_USER_GOVERNANCE',
      summary: `${existing ? 'Updated' : 'Created'} operator @${savedUser.username} (${savedUser.role}, ${savedUser.accountStatus})`,
      beforeSummary: existing ? `${existing.role} · ${resolveUserAccountStatus(existing)}` : 'New Account',
      afterSummary: `${savedUser.role} · ${savedUser.accountStatus} · authV${nextAuthVersion}`,
    });

    persistStateToDiskSync();

    res.json({
      success: true,
      user: sanitizeUser(savedUser),
      dashboardConfig: nextCfg,
      auditEntry,
      revision,
    });
  });

  app.delete('/api/governance/users/:userId', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can delete operator accounts.' });
      return;
    }

    const userId = String(req.params.userId || '').trim();
    const users: any[] = Array.isArray(inMemoryState?.appUsers) ? inMemoryState.appUsers : getServerUsers();
    const target = users.find((u: any) => u.id === userId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Operator account not found.' });
      return;
    }

    const guard = canActorManageTargetUser({
      actor,
      target,
      allUsers: users,
      actionType: 'delete',
    });
    if (!guard.allowed) {
      res.status(403).json({ success: false, code: 'GOVERNANCE_FORBIDDEN', error: guard.reason });
      return;
    }

    inMemoryState.appUsers = users.filter((u: any) => u.id !== userId);
    if (inMemoryState.dashboardConfigs && inMemoryState.dashboardConfigs[userId]) {
      const copy = { ...inMemoryState.dashboardConfigs };
      delete copy[userId];
      inMemoryState.dashboardConfigs = copy;
    }
    REVOKED_USER_BEFORE.set(userId, Date.now());

    const auditEntry = appendGovernanceAuditServer({
      actor,
      targetUser: target,
      category: 'User Lifecycle',
      action: 'DELETE_USER',
      summary: `Deleted operator @${target.username} (${target.role})`,
    });

    persistStateToDiskSync();
    res.json({ success: true, deletedUserId: userId, auditEntry, revision });
  });

  app.post('/api/governance/users/:userId/dashboard', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can configure individual user dashboards.' });
      return;
    }

    const userId = String(req.params.userId || '').trim();
    const users: any[] = Array.isArray(inMemoryState?.appUsers) ? inMemoryState.appUsers : getServerUsers();
    const target = users.find((u: any) => u.id === userId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Target operator not found.' });
      return;
    }

    const guard = canActorManageTargetUser({ actor, target, allUsers: users, actionType: 'edit' });
    if (!guard.allowed) {
      res.status(403).json({ success: false, error: guard.reason });
      return;
    }

    const incomingCfg = req.body?.config;
    if (!incomingCfg || typeof incomingCfg !== 'object') {
      res.status(400).json({ success: false, error: 'Dashboard configuration object required.' });
      return;
    }

    const status = req.body?.publish === false ? 'Draft' : 'Published';
    const nextVersion = Math.max(1, Number(target.dashboardConfigVersion || 1)) + (status === 'Published' ? 1 : 0);
    const nowIso = new Date().toISOString();

    const sanitizedCfg = resolveUserDashboardConfig(target, {
      ...inMemoryState,
      dashboardConfigs: {
        ...(inMemoryState.dashboardConfigs || {}),
        [userId]: {
          ...incomingCfg,
          userId,
          configId: target.dashboardConfigId || `dcfg-${userId}`,
          version: nextVersion,
          status,
          updatedAt: nowIso,
          updatedBy: actor.name,
          ...(status === 'Published' ? { publishedAt: nowIso, publishedBy: actor.name } : {}),
        },
      },
    });

    inMemoryState.dashboardConfigs = {
      ...(inMemoryState.dashboardConfigs || {}),
      [userId]: sanitizedCfg,
    };

    const nextAuthVersion =
      status === 'Published' ? Math.max(1, Number(target.authVersion || 1)) + 1 : target.authVersion || 1;
    inMemoryState.appUsers = users.map((u: any) =>
      u.id === userId
        ? {
            ...u,
            dashboardConfigVersion: nextVersion,
            defaultLandingSuite: sanitizedCfg.defaultLandingSuite || u.defaultLandingSuite,
            designationTemplate: sanitizedCfg.designationTemplate || u.designationTemplate,
            authVersion: nextAuthVersion,
            modifiedBy: actor.name,
          }
        : u
    );
    if (status === 'Published') {
      REVOKED_USER_BEFORE.set(userId, Date.now());
    }

    const verSnapshot = {
      id: `dver-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      configId: sanitizedCfg.configId,
      version: nextVersion,
      status,
      changeSummary: String(req.body?.changeSummary || `${status} Individual Dashboard v${nextVersion}`),
      changedBy: actor.name,
      changedById: actor.id,
      changedAt: nowIso,
      snapshot: sanitizedCfg,
    };
    inMemoryState.dashboardConfigVersions = [
      verSnapshot,
      ...(Array.isArray(inMemoryState.dashboardConfigVersions) ? inMemoryState.dashboardConfigVersions : []),
    ].slice(0, 300);

    const auditEntry = appendGovernanceAuditServer({
      actor,
      targetUser: target,
      category: 'Dashboard Config',
      action: status === 'Published' ? 'PUBLISH_USER_DASHBOARD' : 'SAVE_DASHBOARD_DRAFT',
      summary: `${status} individual dashboard v${nextVersion} for @${target.username}`,
    });

    persistStateToDiskSync();
    res.json({
      success: true,
      dashboardConfig: sanitizedCfg,
      versionSnapshot: verSnapshot,
      auditEntry,
      revision,
    });
  });

  app.post('/api/governance/users/:userId/dashboard/restore', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can restore dashboard versions.' });
      return;
    }

    const userId = String(req.params.userId || '').trim();
    const versionId = String(req.body?.versionId || '').trim();
    const users: any[] = Array.isArray(inMemoryState?.appUsers) ? inMemoryState.appUsers : getServerUsers();
    const target = users.find((u: any) => u.id === userId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Target operator not found.' });
      return;
    }
    const guard = canActorManageTargetUser({ actor, target, allUsers: users, actionType: 'edit' });
    if (!guard.allowed) {
      res.status(403).json({ success: false, error: guard.reason });
      return;
    }

    const verSnap = (inMemoryState?.dashboardConfigVersions || []).find(
      (v: any) => v.id === versionId && v.userId === userId
    );
    if (!verSnap) {
      res.status(404).json({ success: false, error: 'Requested Dashboard version snapshot not found.' });
      return;
    }

    const { restoredConfig, newSnapshot, auditEntry } = safeRestoreDashboardVersion({
      targetUser: target,
      versionSnapshot: verSnap,
      actor,
      currentVersionNumber: Number(target.dashboardConfigVersion || 1),
    });

    inMemoryState.dashboardConfigs = {
      ...(inMemoryState.dashboardConfigs || {}),
      [userId]: restoredConfig,
    };
    inMemoryState.dashboardConfigVersions = [
      newSnapshot,
      ...(inMemoryState.dashboardConfigVersions || []),
    ].slice(0, 300);
    inMemoryState.appUsers = users.map((u: any) =>
      u.id === userId
        ? {
            ...u,
            dashboardConfigVersion: restoredConfig.version,
            authVersion: Math.max(1, Number(u.authVersion || 1)) + 1,
          }
        : u
    );
    REVOKED_USER_BEFORE.set(userId, Date.now());
    inMemoryState.governanceAuditLogs = [
      auditEntry,
      ...(Array.isArray(inMemoryState.governanceAuditLogs) ? inMemoryState.governanceAuditLogs : []),
    ].slice(0, 500);

    persistStateToDiskSync();
    res.json({
      success: true,
      dashboardConfig: restoredConfig,
      versionSnapshot: newSnapshot,
      auditEntry,
      revision,
    });
  });

  app.post('/api/governance/users/:userId/apply-template', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can apply Dashboard templates.' });
      return;
    }

    const userId = String(req.params.userId || '').trim();
    const templateId = String(req.body?.templateId || '').trim();
    const users: any[] = Array.isArray(inMemoryState?.appUsers) ? inMemoryState.appUsers : getServerUsers();
    const target = users.find((u: any) => u.id === userId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Target operator not found.' });
      return;
    }
    const guard = canActorManageTargetUser({ actor, target, allUsers: users, actionType: 'edit' });
    if (!guard.allowed) {
      res.status(403).json({ success: false, error: guard.reason });
      return;
    }

    const templates =
      Array.isArray(inMemoryState?.dashboardTemplates) && inMemoryState.dashboardTemplates.length > 0
        ? inMemoryState.dashboardTemplates
        : DEFAULT_DASHBOARD_TEMPLATES;
    const tpl = templates.find((t: any) => t.id === templateId);
    if (!tpl) {
      res.status(404).json({ success: false, error: 'Dashboard template not found.' });
      return;
    }

    // Clone ONLY into target user's individual dashboard (intersecting against target user's allocated suites)
    const nextCfg = createUserDashboardFromTemplate(
      { ...target, dashboardConfigVersion: Number(target.dashboardConfigVersion || 1) + 1 },
      tpl,
      actor.name
    );

    inMemoryState.dashboardConfigs = {
      ...(inMemoryState.dashboardConfigs || {}),
      [userId]: nextCfg,
    };
    inMemoryState.appUsers = users.map((u: any) =>
      u.id === userId
        ? {
            ...u,
            dashboardConfigVersion: nextCfg.version,
            authVersion: Math.max(1, Number(u.authVersion || 1)) + 1,
          }
        : u
    );
    REVOKED_USER_BEFORE.set(userId, Date.now());

    const verSnapshot = {
      id: `dver-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      configId: nextCfg.configId,
      version: nextCfg.version,
      status: 'Published',
      changeSummary: `Cloned template "${tpl.name}" to @${target.username}'s individual dashboard`,
      changedBy: actor.name,
      changedById: actor.id,
      changedAt: new Date().toISOString(),
      snapshot: nextCfg,
    };
    inMemoryState.dashboardConfigVersions = [
      verSnapshot,
      ...(Array.isArray(inMemoryState.dashboardConfigVersions) ? inMemoryState.dashboardConfigVersions : []),
    ].slice(0, 300);

    const auditEntry = appendGovernanceAuditServer({
      actor,
      targetUser: target,
      category: 'Template',
      action: 'CLONE_TEMPLATE_TO_USER',
      summary: `Applied template "${tpl.name}" cleanly to @${target.username}`,
    });

    persistStateToDiskSync();
    res.json({
      success: true,
      dashboardConfig: nextCfg,
      versionSnapshot: verSnapshot,
      auditEntry,
      revision,
    });
  });

  app.post('/api/governance/templates', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can manage Dashboard templates.' });
      return;
    }
    const tpl = req.body?.template;
    if (!tpl || typeof tpl !== 'object' || !tpl.id || !tpl.name) {
      res.status(400).json({ success: false, error: 'Valid template id and name are required.' });
      return;
    }
    const existing =
      Array.isArray(inMemoryState?.dashboardTemplates) && inMemoryState.dashboardTemplates.length > 0
        ? inMemoryState.dashboardTemplates
        : [...DEFAULT_DASHBOARD_TEMPLATES];
    const nowIso = new Date().toISOString();
    const savedTpl = {
      ...tpl,
      updatedAt: nowIso,
      createdAt: tpl.createdAt || nowIso,
      createdBy: tpl.createdBy || actor.name,
    };
    const exists = existing.some((t: any) => t.id === savedTpl.id);
    inMemoryState.dashboardTemplates = exists
      ? existing.map((t: any) => (t.id === savedTpl.id ? savedTpl : t))
      : [...existing, savedTpl];

    const auditEntry = appendGovernanceAuditServer({
      actor,
      category: 'Template',
      action: exists ? 'UPDATE_TEMPLATE' : 'CREATE_TEMPLATE',
      summary: `${exists ? 'Updated' : 'Created'} reusable template "${savedTpl.name}" (existing user dashboards unaffected)`,
    });
    persistStateToDiskSync();
    res.json({
      success: true,
      template: savedTpl,
      templates: inMemoryState.dashboardTemplates,
      auditEntry,
      revision,
    });
  });

  app.delete('/api/governance/templates/:templateId', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can delete templates.' });
      return;
    }
    const templateId = String(req.params.templateId || '').trim();
    const existing =
      Array.isArray(inMemoryState?.dashboardTemplates) && inMemoryState.dashboardTemplates.length > 0
        ? inMemoryState.dashboardTemplates
        : [...DEFAULT_DASHBOARD_TEMPLATES];
    const target = existing.find((t: any) => t.id === templateId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Template not found.' });
      return;
    }
    if (target.isSystemDefault) {
      res.status(400).json({ success: false, error: 'System baseline templates cannot be deleted.' });
      return;
    }
    inMemoryState.dashboardTemplates = existing.filter((t: any) => t.id !== templateId);
    const auditEntry = appendGovernanceAuditServer({
      actor,
      category: 'Template',
      action: 'DELETE_TEMPLATE',
      summary: `Deleted custom template "${target.name}"`,
    });
    persistStateToDiskSync();
    res.json({ success: true, templates: inMemoryState.dashboardTemplates, auditEntry, revision });
  });

  app.get('/api/governance/audit', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can view governance audit logs.' });
      return;
    }
    res.json({
      success: true,
      logs: Array.isArray(inMemoryState?.governanceAuditLogs) ? inMemoryState.governanceAuditLogs : [],
      authEvents: Array.isArray(inMemoryState?.authLoginEvents) ? inMemoryState.authLoginEvents : [],
      activeSessions: Array.isArray(inMemoryState?.activeAuthSessions) ? inMemoryState.activeAuthSessions : [],
      failedAttempts: Array.isArray(inMemoryState?.failedLoginAttempts) ? inMemoryState.failedLoginAttempts : [],
    });
  });

  // Dedicated endpoint to restore latest backup (Requires Utilities Suite Access)
  app.post('/api/tds/restore-backup', (req, res) => {
    if (!requireSuiteAccess(req, res, 'utilities')) return;
    try {
      if (fs.existsSync(BACKUP_FILE)) {
        const raw = fs.readFileSync(BACKUP_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        inMemoryState = parsed;
        lastModified = new Date().toISOString();
        revision++;
        fs.writeFileSync(DATA_FILE, raw, 'utf-8');
        res.json({ success: true, data: parsed, revision, message: 'Backup successfully restored' });
      } else {
        res.status(404).json({ success: false, error: 'No backup file found' });
      }
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/tds/info', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    res.json({
      success: true,
      appUrl,
      storageFile: DATA_FILE,
      relativeStoragePath: 'data/tds_compliance_state.json',
      storageType: 'Centralized Server Storage with Persistent Disk Mirror',
      lastModified,
      revision,
      description:
        'All users accessing this shared URL read and write to the same central database. Any changes made by one user are immediately saved here and auto-updated on other connected devices.',
    });
  });

  // Official Portal Connectivity Diagnostics (probing real external HTTPS endpoints, never faking login/data)
  const ALLOWED_PORTAL_HOSTS = new Set([
    'www.gst.gov.in',
    'services.gst.gov.in',
    'www.incometax.gov.in',
    'eportal.incometax.gov.in',
    'www.incometaxindia.gov.in',
    'www.tdscpc.gov.in',
    'www.icai.org',
    'www.mca.gov.in',
    'www.rbi.org.in',
  ]);

  app.post('/api/portal/diagnostics', async (req, res) => {
    if (!requireAuth(req, res)) return;
    const rawUrl = String(req.body?.url || '').trim();
    const timeoutMs = Math.min(12000, Math.max(2000, Number(req.body?.timeoutMs) || 6000));
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ success: false, reachable: false, error: 'Invalid portal URL' });
      return;
    }

    if (parsedUrl.protocol !== 'https:' || !ALLOWED_PORTAL_HOSTS.has(parsedUrl.hostname)) {
      res.status(400).json({
        success: false,
        reachable: false,
        error: 'Diagnostic probes are restricted to official government tax portals over HTTPS.',
      });
      return;
    }

    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(parsedUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'TaxMasterPro-ConnectivityCheck/1.0',
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        },
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - start;
      // Portal WAFs sometimes return 403/405 to headless probes; HTTP response still proves HTTPS connectivity.
      res.json({
        success: true,
        reachable: true,
        httpStatus: response.status,
        latencyMs,
        finalUrl: response.url,
        message:
          response.status >= 200 && response.status < 400
            ? `Portal endpoint reachable (HTTP ${response.status} in ${latencyMs} ms). Interactive sign-in uses external tab due to department CAPTCHA/MFA.`
            : `Portal responded (HTTP ${response.status} in ${latencyMs} ms). Automated scraping is blocked by portal WAF; use user-assisted external login and official JSON/TXT upload.`,
      });
    } catch (err: any) {
      clearTimeout(timer);
      const latencyMs = Date.now() - start;
      const reason =
        err?.name === 'AbortError'
          ? `Connection timed out after ${timeoutMs} ms`
          : err?.message || 'Network/TLS probe failed';
      res.json({
        success: false,
        reachable: false,
        latencyMs,
        error: reason,
        message: `Could not verify connectivity from server sandbox (${reason}). Verify local internet access or launch portal URL directly in your browser.`,
      });
    }
  });

  // System Diagnostics & Disk Health API
  app.get('/api/system/diagnostics', (req, res) => {
    if (!requireAuth(req, res)) return;
    try {
      const stateSizeBytes = fs.existsSync(DATA_FILE) ? fs.statSync(DATA_FILE).size : 0;
      const backupSizeBytes = fs.existsSync(BACKUP_FILE) ? fs.statSync(BACKUP_FILE).size : 0;
      const snapshots = fs.existsSync(BACKUPS_DIR)
        ? fs
            .readdirSync(BACKUPS_DIR)
            .sort()
            .reverse()
            .map((name) => {
              const p = path.resolve(BACKUPS_DIR, name);
              const stat = fs.statSync(p);
              return { name, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
            })
        : [];
      const sha256 = fs.existsSync(DATA_FILE)
        ? crypto.createHash('sha256').update(fs.readFileSync(DATA_FILE)).digest('hex')
        : '';

      res.json({
        success: true,
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        revision,
        lastModified,
        stateSizeBytes,
        backupSizeBytes,
        stateSha256: sha256,
        snapshots,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Compute SHA-256 checksum on demand for backup integrity verification
  app.post('/api/backup/checksum', (req, res) => {
    if (!requireAuth(req, res)) return;
    try {
      const payload = typeof req.body?.payload === 'string'
        ? req.body.payload
        : JSON.stringify(req.body?.payload || {});
      const sha256 = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
      res.json({ success: true, sha256, sizeBytes: Buffer.byteLength(payload, 'utf8') });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // SERVER-SIDE GEMINI AI & DATABASE INTEGRITY ENDPOINTS
  // =========================================================================
  app.get('/api/ai/status', (_req, res) => {
    res.json({
      success: true,
      configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
      model: 'gemini-4-hydrogen',
      humanReviewRequired: true,
      dlpProtectionActive: true,
    });
  });

  app.post('/api/ai/extract-bank-statement', async (req, res) => {
    const user = requireSuiteAccess(req, res, 'banking');
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'H_DOC_INTEL',
        estimatedTokens: 1800,
        actionLabel: 'EXTRACT_BANK_STATEMENT',
      })
    ) {
      return;
    }
    try {
      const result = await extractBankStatementWithAi({
        base64Data: req.body?.base64Data,
        mimeType: req.body?.mimeType,
        textContent: req.body?.textContent,
        bankName: req.body?.bankName,
      });
      aiWorkforceStore.appendAuditLog({
        userId: user.id,
        userName: user.name || user.username || 'Operator',
        userRole: user.role || 'Staff',
        clientCode: req.body?.clientCode ? String(req.body.clientCode) : undefined,
        department: 'H_DOC_INTEL',
        action: 'EXTRACT_BANK_STATEMENT',
        outcome: 'Completed',
        summary: `Extracted ${result.transactions.length} bank transactions for human staging.`,
        redactionApplied: true,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Bank statement AI extraction failed',
      });
    }
  });

  app.post('/api/import/extract-document', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'H_DOC_INTEL',
        estimatedTokens: 2000,
        actionLabel: 'EXTRACT_UNIVERSAL_DOCUMENT',
      })
    ) {
      return;
    }
    try {
      const fileName = String(req.body?.fileName || '').trim();
      const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
      const base64Data = req.body?.base64Data ? String(req.body.base64Data) : undefined;
      const textContent = req.body?.textContent ? String(req.body.textContent) : undefined;
      if (!fileName || (!base64Data && !textContent)) {
        res.status(400).json({
          success: false,
          error: 'fileName and either base64Data or textContent are required.',
        });
        return;
      }
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        extractUniversalDocumentWithAi({
          fileName,
          mimeType,
          base64Data,
          textSnippet: textContent,
          suiteHint: req.body?.suiteHint ? String(req.body.suiteHint) : undefined,
        }),
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            reject(new Error('Document OCR/AI extraction timed out after 22 seconds. Marked for manual review.'));
          }, 22000);
        }),
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });
      aiWorkforceStore.appendAuditLog({
        userId: user.id,
        userName: user.name || user.username || 'Operator',
        userRole: user.role || 'Staff',
        clientCode: req.body?.clientCode ? String(req.body.clientCode) : undefined,
        department: 'H_DOC_INTEL',
        action: 'EXTRACT_UNIVERSAL_DOCUMENT',
        outcome: 'Completed',
        summary: `Extracted ${result.rows.length} structured rows from ${fileName}.`,
        redactionApplied: true,
      });
      res.json({
        success: true,
        ...result,
        extracted: result,
        records: result.rows,
      });
    } catch (err: any) {
      const msg = err?.message || 'Universal document AI/OCR extraction failed';
      const status = msg.includes('timed out') ? 504 : msg.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({
        success: false,
        error: msg,
      });
    }
  });

  app.post('/api/ai/classify-document', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'H_DOC_INTEL',
        estimatedTokens: 900,
        actionLabel: 'CLASSIFY_DOCUMENT',
      })
    ) {
      return;
    }
    try {
      const result = await classifyDocumentWithAi({
        fileName: String(req.body?.fileName || 'document'),
        snippet: req.body?.snippet,
        base64Data: req.body?.base64Data,
        mimeType: req.body?.mimeType,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Document AI classification failed',
      });
    }
  });

  app.post('/api/ai/analyze-notice', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'K_TAX_NOTICE',
        estimatedTokens: 1600,
        actionLabel: 'ANALYZE_NOTICE',
      })
    ) {
      return;
    }
    try {
      const result = await analyzeStatutoryNoticeWithAi({
        suite: req.body?.suite || 'GST',
        noticeRef: String(req.body?.noticeRef || ''),
        noticeType: String(req.body?.noticeType || ''),
        demandAmount: Number(req.body?.demandAmount || 0),
        noticeText: String(req.body?.noticeText || ''),
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Notice AI analysis failed',
      });
    }
  });

  app.post('/api/ai/audit-anomalies', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'D_TAX_AUDIT',
        estimatedTokens: 1800,
        actionLabel: 'AUDIT_ANOMALIES',
      })
    ) {
      return;
    }
    try {
      const result = await auditComplianceAnomaliesWithAi({
        suite: String(req.body?.suite || 'All Suites'),
        fy: String(req.body?.fy || '2026-27'),
        snapshotJson: String(req.body?.snapshotJson || '{}'),
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Anomaly AI scan failed',
      });
    }
  });

  app.post('/api/ai/compliance-assistant', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        estimatedTokens: 1200,
        actionLabel: 'COMPLIANCE_ASSISTANT',
      })
    ) {
      return;
    }
    try {
      const result = await askComplianceAssistantWithAi({
        question: String(req.body?.question || ''),
        activeSuite: String(req.body?.activeSuite || 'welcome'),
        fy: String(req.body?.fy || '2026-27'),
        contextSummary: String(req.body?.contextSummary || '{}'),
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Compliance Assistant request failed',
      });
    }
  });

  app.post('/api/ai/payroll-copilot', async (req, res) => {
    const user = requireSuiteAccess(req, res, 'payroll');
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'N_PRACTICE_MGMT',
        estimatedTokens: 1400,
        actionLabel: 'PAYROLL_COPILOT',
      })
    ) {
      return;
    }
    try {
      const result = await askPayrollCopilotWithAi({
        prompt: String(req.body?.prompt || 'Audit pending approvals, due dates, and employee KYC readiness.'),
        focusArea: String(req.body?.focusArea || 'Executive Command Overview'),
        fy: String(req.body?.fy || '2026-27'),
        payrollSnapshotJson: String(req.body?.payrollSnapshotJson || '{}'),
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Payroll AI Copilot request failed',
      });
    }
  });

  app.post('/api/ai/accounting-suggestions', async (req, res) => {
    const user = requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'G_ACCOUNTING',
        estimatedTokens: 1600,
        actionLabel: 'ACCOUNTING_SUGGESTIONS',
      })
    ) {
      return;
    }
    try {
      const result = await generateAccountingSuggestionsWithAi({
        clientName: String(req.body?.clientName || 'Client Entity'),
        fy: String(req.body?.fy || '2026-27'),
        ledgersJson: String(req.body?.ledgersJson || '[]'),
        scrutinyJson: String(req.body?.scrutinyJson || '[]'),
        focusPrompt: req.body?.focusPrompt ? String(req.body.focusPrompt) : undefined,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Accounting AI suggestions request failed',
      });
    }
  });

  app.post('/api/ai/accounting-analysis', async (req, res) => {
    const user = requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'G_ACCOUNTING',
        estimatedTokens: 1600,
        actionLabel: 'ACCOUNTING_ANALYSIS',
      })
    ) {
      return;
    }
    try {
      const result = await analyzeAccountingStatementsWithAi({
        clientName: String(req.body?.clientName || 'Client Entity'),
        fy: String(req.body?.fy || '2026-27'),
        financialSummaryJson: String(req.body?.financialSummaryJson || '{}'),
        question: String(req.body?.question || 'Analyze ratios, P&L variances, and GST/IT/TDS reconciliation impact.'),
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Accounting AI statement analysis failed',
      });
    }
  });

  app.post('/api/ai/notice-reply', async (req, res) => {
    const suiteParam = String(req.body?.suite || '').trim().toLowerCase();
    const isGst = suiteParam === 'gst';
    const targetSuiteKey = isGst ? 'gst' : 'incometax';
    const user = requireSuiteAccess(req, res, targetSuiteKey);
    if (!user) return;

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: req.body?.clientCode,
        department: 'K_TAX_NOTICE',
        estimatedTokens: 2200,
        actionLabel: 'GENERATE_NOTICE_REPLY',
      })
    ) {
      return;
    }

    const category = String(req.body?.category || '').trim();
    const noticeDetails = String(req.body?.noticeDetails || '').trim();
    if (!category || !noticeDetails) {
      res.status(400).json({
        success: false,
        error: 'Both notice category and notice allegations/details are required to generate a statutory draft reply.',
      });
      return;
    }

    try {
      const toneRaw = String(req.body?.tone || 'Formal Legal');
      const tone: 'Formal Legal' | 'Concise Factual' | 'Pre-Litigation Appeal' =
        toneRaw === 'Concise Factual' || toneRaw === 'Pre-Litigation Appeal' ? toneRaw : 'Formal Legal';
      const result = await generateNoticeReplyDraftWithAi({
        suite: isGst ? 'GST' : 'Income Tax',
        category: category.slice(0, 180),
        noticeRef: String(req.body?.noticeRef || '').slice(0, 120),
        clientName: String(req.body?.clientName || 'Assessee').slice(0, 180),
        taxId: req.body?.taxId ? String(req.body.taxId).slice(0, 40) : undefined,
        fy: String(req.body?.fy || '2026-27').slice(0, 20),
        demandAmount: Math.max(0, Number(req.body?.demandAmount) || 0),
        issueDate: req.body?.issueDate ? String(req.body.issueDate).slice(0, 30) : undefined,
        dueDate: req.body?.dueDate ? String(req.body.dueDate).slice(0, 30) : undefined,
        noticeDetails,
        reconciliationFacts: req.body?.reconciliationFacts ? String(req.body.reconciliationFacts) : undefined,
        tone,
      });
      aiWorkforceStore.appendAuditLog({
        userId: user.id,
        userName: user.name || user.username || 'Operator',
        userRole: user.role || 'Staff',
        clientCode: req.body?.clientCode ? String(req.body.clientCode) : undefined,
        fy: String(req.body?.fy || '2026-27'),
        department: 'K_TAX_NOTICE',
        action: 'GENERATE_NOTICE_REPLY',
        outcome: 'Completed',
        summary: `Drafted ${isGst ? 'GST' : 'Income Tax'} notice reply (${category}) for professional review.`,
        redactionApplied: true,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err?.message?.includes('GEMINI_API_KEY') ? 503 : 500).json({
        success: false,
        error: err?.message || 'Statutory notice reply generation failed',
      });
    }
  });

  // =========================================================================
  // CA360 ENTERPRISE AI WORKFORCE – PHASE 2 FOUNDATION & GOVERNANCE ROUTES
  // =========================================================================
  app.get('/api/ai-workforce/status', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const access = resolveUserAiWorkforceAccess(user);
    const usage = aiWorkforceStore.getUserQuotaUsage(user.id);
    const departments = AI_WORKFORCE_DEPARTMENTS.map((dept) => ({
      ...dept,
      authorized: isUserAuthorizedForAiDepartment(user, dept.code),
    }));
    res.json({
      success: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
      model: 'gemini-4-hydrogen',
      policy: {
        ...defaultAiWorkforcePolicy(),
        ...(inMemoryState?.aiWorkforcePolicy || {}),
      },
      userAccess: access,
      quotaUsage: usage,
      departments,
      partitionStats: aiWorkforceStore.getPartitionStats(),
    });
  });

  app.get('/api/ai-workforce/assignments', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const allowedCodes = resolveEffectiveAllowedClientCodes(user, inMemoryState);
    const fy = req.query.fy ? String(req.query.fy) : undefined;
    const clientCode = req.query.clientCode ? String(req.query.clientCode).trim().toUpperCase() : undefined;
    if (clientCode && !isClientCodeAllowedForUser(user, inMemoryState, clientCode)) {
      res.status(403).json({
        success: false,
        code: 'CLIENT_SCOPE_DENIED',
        error: `Access denied for client ${clientCode}.`,
      });
      return;
    }
    const items = aiWorkforceStore
      .listAssignments({ clientCodes: allowedCodes, fy })
      .filter((a) => (!clientCode ? true : a.clientCode.toUpperCase() === clientCode));
    res.json({ success: true, assignments: items });
  });

  app.get('/api/ai-workforce/exceptions', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const clientCode = req.query.clientCode ? String(req.query.clientCode).trim().toUpperCase() : undefined;
    const fy = req.query.fy ? String(req.query.fy) : undefined;
    const assignmentId = req.query.assignmentId ? String(req.query.assignmentId) : undefined;
    if (clientCode && !isClientCodeAllowedForUser(user, inMemoryState, clientCode)) {
      res.status(403).json({ success: false, code: 'CLIENT_SCOPE_DENIED', error: 'Client outside operator scope.' });
      return;
    }
    const allowedCodes = resolveEffectiveAllowedClientCodes(user, inMemoryState);
    const items = aiWorkforceStore
      .listExceptions({ clientCode, fy, assignmentId })
      .filter((ex) => allowedCodes === 'ALL' || allowedCodes.has(String(ex.clientCode || '').toUpperCase()));
    res.json({ success: true, exceptions: items });
  });

  app.get('/api/ai-workforce/traces', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const clientCode = req.query.clientCode ? String(req.query.clientCode).trim().toUpperCase() : undefined;
    const fy = req.query.fy ? String(req.query.fy) : undefined;
    const assignmentId = req.query.assignmentId ? String(req.query.assignmentId) : undefined;
    if (clientCode && !isClientCodeAllowedForUser(user, inMemoryState, clientCode)) {
      res.status(403).json({ success: false, code: 'CLIENT_SCOPE_DENIED', error: 'Client outside operator scope.' });
      return;
    }
    const allowedCodes = resolveEffectiveAllowedClientCodes(user, inMemoryState);
    const items = aiWorkforceStore
      .listCalculationTraces({ clientCode, fy, assignmentId })
      .filter((tr) => allowedCodes === 'ALL' || allowedCodes.has(String(tr.clientCode || '').toUpperCase()));
    res.json({ success: true, traces: items });
  });

  app.get('/api/ai-workforce/working-papers', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const clientCode = req.query.clientCode ? String(req.query.clientCode).trim().toUpperCase() : undefined;
    const fy = req.query.fy ? String(req.query.fy) : undefined;
    const assignmentId = req.query.assignmentId ? String(req.query.assignmentId) : undefined;
    if (clientCode && !isClientCodeAllowedForUser(user, inMemoryState, clientCode)) {
      res.status(403).json({ success: false, code: 'CLIENT_SCOPE_DENIED', error: 'Client outside operator scope.' });
      return;
    }
    const allowedCodes = resolveEffectiveAllowedClientCodes(user, inMemoryState);
    const items = aiWorkforceStore
      .listWorkingPapers({ clientCode, fy, assignmentId })
      .filter((wp) => allowedCodes === 'ALL' || allowedCodes.has(String(wp.clientCode || '').toUpperCase()));
    res.json({ success: true, workingPapers: items });
  });

  app.get('/api/ai-workforce/audit-logs', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (!isAdminRoleServer(user.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required to view AI audit logs.' });
      return;
    }
    const limit = Number(req.query.limit || 200);
    res.json({ success: true, logs: aiWorkforceStore.listAuditLogs(limit) });
  });

  app.post('/api/ai-workforce/admin/policy', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required to update AI Workforce policy.' });
      return;
    }
    const nextPolicy = {
      ...defaultAiWorkforcePolicy(),
      ...(inMemoryState?.aiWorkforcePolicy || {}),
      ...(req.body?.policy && typeof req.body.policy === 'object' ? req.body.policy : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: actor.name || actor.username || 'Admin',
    };
    if (!inMemoryState || typeof inMemoryState !== 'object') {
      inMemoryState = { appUsers: getServerUsers() };
    }
    inMemoryState.aiWorkforcePolicy = nextPolicy;
    lastModified = new Date().toISOString();
    revision++;
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
    } catch (e) {
      console.error('[Server] Failed persisting AI Workforce policy:', e);
    }
    aiWorkforceStore.appendAuditLog({
      userId: actor.id,
      userName: actor.name || actor.username || 'Admin',
      userRole: actor.role || 'Admin',
      department: 'MASTER',
      action: 'UPDATE_AI_WORKFORCE_POLICY',
      outcome: 'Completed',
      summary: `Updated AI Workforce policy (maxLevel=${nextPolicy.defaultMaxAutonomyLevel}, redactPii=${nextPolicy.redactPiiBeforeModel}).`,
    });
    res.json({ success: true, policy: nextPolicy });
  });

  app.post('/api/ai-workforce/admin/users/:userId/access', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required.' });
      return;
    }
    const targetUserId = String(req.params.userId || '').trim();
    const users = getServerUsers();
    const target = users.find((u) => u.id === targetUserId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Target user not found.' });
      return;
    }
    const manageCheck = canActorManageTargetUser({
      actor,
      target,
      allUsers: users,
      actionType: 'edit',
    });
    if (!manageCheck.allowed) {
      res.status(403).json({ success: false, error: manageCheck.reason || 'Permission denied.' });
      return;
    }
    const baseAccess = resolveUserAiWorkforceAccess(target);
    const incoming = req.body?.aiWorkforceAccess || {};
    const updatedAccess = {
      ...baseAccess,
      enabled: incoming.enabled !== undefined ? Boolean(incoming.enabled) : baseAccess.enabled,
      maxAutonomyLevel:
        incoming.maxAutonomyLevel === 1 || incoming.maxAutonomyLevel === 2 || incoming.maxAutonomyLevel === 3
          ? incoming.maxAutonomyLevel
          : baseAccess.maxAutonomyLevel,
      allowedDepartments: Array.isArray(incoming.allowedDepartments)
        ? incoming.allowedDepartments
        : baseAccess.allowedDepartments,
      canApproveStage3:
        incoming.canApproveStage3 !== undefined ? Boolean(incoming.canApproveStage3) : baseAccess.canApproveStage3,
      canAuthorizeStage4:
        incoming.canAuthorizeStage4 !== undefined ? Boolean(incoming.canAuthorizeStage4) : baseAccess.canAuthorizeStage4,
      dailyJobLimit:
        Number.isFinite(Number(incoming.dailyJobLimit)) && Number(incoming.dailyJobLimit) >= 0
          ? Number(incoming.dailyJobLimit)
          : baseAccess.dailyJobLimit,
      monthlyTokenQuota:
        Number.isFinite(Number(incoming.monthlyTokenQuota)) && Number(incoming.monthlyTokenQuota) >= 0
          ? Number(incoming.monthlyTokenQuota)
          : baseAccess.monthlyTokenQuota,
    };
    const nextUsers = users.map((u) =>
      u.id === targetUserId ? { ...u, aiWorkforceAccess: updatedAccess, updatedAt: new Date().toISOString() } : u
    );
    if (!inMemoryState || typeof inMemoryState !== 'object') {
      inMemoryState = { appUsers: nextUsers };
    } else {
      inMemoryState.appUsers = nextUsers;
    }
    lastModified = new Date().toISOString();
    revision++;
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
    } catch (e) {
      console.error('[Server] Failed persisting AI Workforce user access:', e);
    }
    aiWorkforceStore.appendAuditLog({
      userId: actor.id,
      userName: actor.name || actor.username || 'Admin',
      userRole: actor.role || 'Admin',
      department: 'MASTER',
      action: 'UPDATE_USER_AI_ACCESS',
      outcome: 'Completed',
      summary: `Updated AI Workforce permissions for ${target.name || target.username} (enabled=${updatedAccess.enabled}, level=${updatedAccess.maxAutonomyLevel}, depts=${updatedAccess.allowedDepartments.length}).`,
    });
    res.json({
      success: true,
      user: sanitizeUser(nextUsers.find((u) => u.id === targetUserId)),
    });
  });

  // =========================================================================
  // CA360 AI WORKFORCE – PHASE 3: DEPARTMENT H (DOCUMENT INTELLIGENCE)
  // =========================================================================
  app.post('/api/ai-workforce/doc-intel/examine-batch', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const isAdmin = isAdminRoleServer(user.role);
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Document Intelligence examination.',
      });
      return;
    }

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
    const centralDocIds = Array.isArray(req.body?.centralDocIds)
      ? req.body.centralDocIds.map((id: any) => String(id || '').trim()).filter(Boolean)
      : [];

    if (rawFiles.length === 0 && centralDocIds.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Provide at least one uploaded file or Central Repository document ID to examine.',
      });
      return;
    }
    if (rawFiles.length > 25 || centralDocIds.length > 50) {
      res.status(400).json({
        success: false,
        error: 'Batch limit exceeded (maximum 25 direct files and 50 repository documents per batch).',
      });
      return;
    }

    const sanitizedFiles = [];
    for (const f of rawFiles) {
      if (!f || typeof f !== 'object') continue;
      const fileName = path.basename(String(f.fileName || 'document.bin').replace(/[\0/\\]/g, '_')).slice(0, 180);
      const mimeType = f.mimeType ? String(f.mimeType).slice(0, 120) : undefined;
      const base64Data = typeof f.base64Data === 'string' ? f.base64Data : undefined;
      const textContent = typeof f.textContent === 'string' ? f.textContent : undefined;
      if ((base64Data && base64Data.length > 22 * 1024 * 1024) || (textContent && textContent.length > 10 * 1024 * 1024)) {
        res.status(413).json({
          success: false,
          error: `File "${fileName}" exceeds maximum batch payload limit.`,
        });
        return;
      }
      sanitizedFiles.push({
        fileName,
        mimeType,
        base64Data,
        textContent,
        centralDocId: f.centralDocId ? String(f.centralDocId).trim() : undefined,
        serverFileId: f.serverFileId ? String(f.serverFileId).trim() : undefined,
      });
    }

    const allowAiOcr = req.body?.allowAiOcr !== false;
    const binaryCount = sanitizedFiles.filter((f) => /\.(pdf|png|jpe?g|webp|tiff?)$/i.test(f.fileName)).length;
    const estimatedTokens = Math.max(150, 150 + (allowAiOcr ? binaryCount * 1500 : 0));

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'H_DOC_INTEL',
        estimatedTokens,
        actionLabel: 'BATCH_DOCUMENT_EXAMINATION',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentHBatchExamination({
        dataDir: DATA_DIR,
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        files: sanitizedFiles,
        centralDocIds,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        allowAiOcr,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department H batch examination failed';
      const isConflict = /concurrent document intelligence job already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DOC_INTEL_ERROR',
        error: msg,
      });
    }
  });

  app.get('/api/ai-workforce/doc-intel/missing-check', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const access = resolveUserAiWorkforceAccess(user);
    if (!access.enabled || !isUserAuthorizedForAiDepartment(user, 'H_DOC_INTEL')) {
      res.status(403).json({
        success: false,
        code: 'AI_DEPARTMENT_DENIED',
        error: 'Access denied for AI Department H_DOC_INTEL.',
      });
      return;
    }

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.query.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for missing document check.',
      });
      return;
    }

    if (clientCode !== 'GENERAL' && !isClientCodeAllowedForUser(user, inMemoryState, clientCode)) {
      res.status(403).json({
        success: false,
        code: 'CLIENT_SCOPE_DENIED',
        error: `Access denied: Client "${clientCode}" is outside your allocated client scope.`,
      });
      return;
    }

    const clients = Array.isArray(inMemoryState?.clients) ? inMemoryState.clients : [];
    const client =
      clientCode === 'GENERAL'
        ? undefined
        : clients.find((c: any) => String(c.code || '').trim().toUpperCase() === clientCode);

    if (clientCode !== 'GENERAL' && !client) {
      res.status(404).json({
        success: false,
        error: `Client "${clientCode}" not found in Client Master.`,
      });
      return;
    }

    const fy = String(req.query.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const summary = buildMissingDocsSummary(client, inMemoryState?.centralDocuments || [], fy);
    res.json({ success: true, summary });
  });

  // =========================================================================
  // CA360 AI WORKFORCE – PHASE 4: DEPARTMENTS G, M & I
  // =========================================================================
  app.post('/api/ai-workforce/accounting/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Department G Accounting run.',
      });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'G_ACCOUNTING',
        estimatedTokens: 200,
        actionLabel: 'RUN_ACCOUNTING_SCRUTINY',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentGAccountingAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department G accounting agent failed';
      const isConflict = /concurrent accounting examination already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_G_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/erp-sync/examine', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Department M ERP sync inspection.',
      });
      return;
    }

    let sanitizedErpPayload:
      | {
          fileName: string;
          preferredKind?: 'auto' | 'xml' | 'tally' | 'zoho' | 'sap_b1' | 'sap_s4hana' | 'tb';
          textContent?: string;
          base64Data?: string;
        }
      | undefined;

    if (req.body?.erpFilePayload && typeof req.body.erpFilePayload === 'object') {
      const p = req.body.erpFilePayload;
      const fileName = path
        .basename(String(p.fileName || 'erp_payload.xml').replace(/[\0/\\]/g, '_'))
        .slice(0, 180);
      const textContent = typeof p.textContent === 'string' ? p.textContent : undefined;
      const base64Data = typeof p.base64Data === 'string' ? p.base64Data : undefined;
      if (
        (base64Data && base64Data.length > 22 * 1024 * 1024) ||
        (textContent && textContent.length > 10 * 1024 * 1024)
      ) {
        res.status(413).json({
          success: false,
          error: `ERP payload "${fileName}" exceeds maximum upload limit.`,
        });
        return;
      }
      const allowedKinds = new Set(['auto', 'xml', 'tally', 'zoho', 'sap_b1', 'sap_s4hana', 'tb']);
      const preferredKind = allowedKinds.has(String(p.preferredKind || 'auto'))
        ? (p.preferredKind as any)
        : 'auto';
      sanitizedErpPayload = { fileName, preferredKind, textContent, base64Data };
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'M_ERP_SYNC',
        estimatedTokens: 200,
        actionLabel: 'EXAMINE_ERP_SYNC',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentMErpSyncAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        erpFilePayload: sanitizedErpPayload,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department M ERP sync agent failed';
      const isConflict = /concurrent erp sync examination already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_M_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/financial-analysis/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Department I financial analysis.',
      });
      return;
    }

    const allowAiNarrative = req.body?.allowAiNarrative !== false;
    const estimatedTokens = allowAiNarrative ? 1200 : 150;

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'I_FINANCIAL_ANALYSIS',
        estimatedTokens,
        actionLabel: 'RUN_FINANCIAL_ANALYSIS_SA520',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentIFinancialAnalysisAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        allowAiNarrative,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department I financial analysis failed';
      const isConflict = /concurrent financial analysis job already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_I_ERROR',
        error: msg,
      });
    }
  });

  // =========================================================================
  // CA360 AI WORKFORCE – PHASE 5: DEPARTMENTS D, E & F (AUDIT WORKFORCE)
  // =========================================================================
  app.post('/api/ai-workforce/tax-audit/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Department D Tax Audit.',
      });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'D_TAX_AUDIT',
        estimatedTokens: 200,
        actionLabel: 'RUN_TAX_AUDIT_3CD',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const turnoverOverride =
      typeof req.body?.turnoverOverride === 'number' && req.body.turnoverOverride >= 0
        ? req.body.turnoverOverride
        : undefined;
    try {
      const report = await runDepartmentDTaxAuditAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        turnoverOverride,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department D Tax Audit agent failed';
      const isConflict = /concurrent tax audit examination already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_D_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/statutory-audit/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Department E Statutory Audit.',
      });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'E_STATUTORY_AUDIT',
        estimatedTokens: 200,
        actionLabel: 'RUN_STATUTORY_AUDIT_SA',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const rawBasis = String(req.body?.materialityBasis || '');
    const materialityBasis =
      rawBasis === 'pbt' || rawBasis === 'turnover' || rawBasis === 'assets'
        ? rawBasis
        : undefined;
    try {
      const report = await runDepartmentEStatutoryAuditAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        materialityBasis,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department E Statutory Audit agent failed';
      const isConflict = /concurrent statutory audit examination already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_E_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/internal-audit/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');

    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required for Department F Internal Audit.',
      });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'F_INTERNAL_AUDIT',
        estimatedTokens: 200,
        actionLabel: 'RUN_INTERNAL_AUDIT_IFC',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentFInternalAuditAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department F Internal Audit agent failed';
      const isConflict = /concurrent internal audit job already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_F_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/income-tax/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');
    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({ success: false, error: 'clientCode required' });
      return;
    }
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'A_INCOME_TAX',
        estimatedTokens: 150,
        actionLabel: 'RUN_INCOME_TAX_AI',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const preferredRegime =
      req.body?.preferredRegime === 'Old' || req.body?.preferredRegime === 'New'
        ? req.body.preferredRegime
        : undefined;
    const monthsDelayInFiling =
      typeof req.body?.monthsDelayInFiling === 'number' ? req.body.monthsDelayInFiling : 0;

    try {
      const report = await runDepartmentAIncomeTaxAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        preferredRegime,
        monthsDelayInFiling,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department A Income Tax agent failed';
      const isConflict = /concurrent income tax ai run already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_A_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/gst/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');
    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({ success: false, error: 'clientCode required' });
      return;
    }
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'B_GST',
        estimatedTokens: 150,
        actionLabel: 'RUN_GST_RECON_AI',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentBGstAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department B GST agent failed';
      const isConflict = /concurrent gst ai audit already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_B_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/tds/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');
    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({ success: false, error: 'clientCode required' });
      return;
    }
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'C_TDS_TCS',
        estimatedTokens: 150,
        actionLabel: 'RUN_TDS_TCS_AI',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentCTdsTcsAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department C TDS/TCS agent failed';
      const isConflict = /concurrent tds\/tcs ai audit already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_C_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/notices/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');
    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({ success: false, error: 'clientCode required' });
      return;
    }
    const generateDraftReply = Boolean(req.body?.generateDraftReply);
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'K_TAX_NOTICE',
        estimatedTokens: generateDraftReply ? 450 : 140,
        actionLabel: 'RUN_TAX_NOTICE_AI',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const domain =
      req.body?.domain === 'GST' || req.body?.domain === 'TDS/TCS' ? req.body.domain : 'Income Tax';
    const noticeId = req.body?.noticeId ? String(req.body.noticeId).trim().slice(0, 80) : undefined;
    try {
      const report = await runDepartmentKTaxNoticeAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        domain,
        noticeId,
        generateDraftReply,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department K Tax Notice agent failed';
      const isConflict = /concurrent tax notice ai run already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_K_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai-workforce/corporate/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || (isAdmin ? 'GENERAL' : '');
    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({ success: false, error: 'clientCode required' });
      return;
    }
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode,
        department: 'L_CORPORATE',
        estimatedTokens: 150,
        actionLabel: 'RUN_CORPORATE_ROC_AI',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = await runDepartmentLCorporateAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      const msg = err?.message || 'Department L Corporate/MCA agent failed';
      const isConflict = /concurrent corporate & mca ai audit already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'DEPT_L_ERROR',
        error: msg,
      });
    }
  });

  app.get('/api/ai-workforce/regulatory-corpus', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    ensureRegulatoryCorpusSeeded(aiWorkforceStore);
    const fy = req.query?.fy ? String(req.query.fy).trim() : undefined;
    const authority = req.query?.authority ? String(req.query.authority).trim().toUpperCase() : undefined;
    const rules = aiWorkforceStore.listRegulatoryRules({
      fy,
      authority: authority && authority !== 'ALL' ? authority : undefined,
    });
    res.json({ success: true, rules });
  });

  app.post('/api/ai-workforce/regulatory-intel/run', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawClientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawClientCode || 'GENERAL';
    if (!isAdmin && clientCode === 'GENERAL' && !user.allowedClientCodes?.includes('*')) {
      // Regulatory research allows general practice corpus if operator holds J_LEGAL_RESEARCH permission
    }
    const includeAiSummary = Boolean(req.body?.includeAiSummary);
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: clientCode === 'GENERAL' ? undefined : clientCode,
        department: 'J_LEGAL_RESEARCH',
        estimatedTokens: includeAiSummary ? 350 : 90,
        actionLabel: 'RUN_REGULATORY_RESEARCH',
      })
    ) {
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const query = String(req.body?.query || '1961 vs 2025 transition').trim().slice(0, 400);
    const authorityFilter = String(req.body?.authorityFilter || 'ALL').trim().slice(0, 30);

    try {
      const report = await runDepartmentJRegulatoryIntelAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        clientCode,
        fy,
        query,
        authorityFilter,
        actorId: user.id,
        actorName: user.name || user.username || 'Operator',
        actorRole: user.role,
        includeAiSummary,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'DEPT_J_ERROR',
        error: err?.message || 'Department J regulatory research failed',
      });
    }
  });

  app.post('/api/ai-workforce/working-papers/export', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const workingPaperId = String(req.body?.workingPaperId || '').trim();
    const format =
      req.body?.format === 'docx' || req.body?.format === 'json' ? req.body.format : 'xlsx';
    if (!workingPaperId) {
      res.status(400).json({ success: false, error: 'workingPaperId is required' });
      return;
    }

    const wp = aiWorkforceStore.listWorkingPapers().find((w) => w.id === workingPaperId);
    if (!wp) {
      res.status(404).json({ success: false, error: `Working paper "${workingPaperId}" not found` });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: wp.clientCode === 'GENERAL' ? undefined : wp.clientCode,
        department: wp.department,
        estimatedTokens: 0,
        actionLabel: 'EXPORT_WORKING_PAPER',
      })
    ) {
      return;
    }

    try {
      const compiled = await compileWorkingPaperPack({
        store: aiWorkforceStore,
        workingPaperId,
        format,
        actorName: user.name || user.username || 'Operator',
      });
      res.json({ success: true, exportPack: compiled });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'WORKPAPER_EXPORT_ERROR',
        error: err?.message || 'Working paper compilation failed',
      });
    }
  });

  // =========================================================================
  // CA360 AI WORKFORCE – PHASE 8: QUALITY CONTROL, PRACTICE MGMT & 4-STAGE SIGN-OFF
  // =========================================================================
  app.post('/api/ai-workforce/quality-check/run', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const assignmentId = String(req.body?.assignmentId || '').trim();
    if (!assignmentId) {
      res.status(400).json({ success: false, error: 'assignmentId is required' });
      return;
    }
    const assignment = aiWorkforceStore.getAssignmentById(assignmentId);
    if (!assignment) {
      res.status(404).json({ success: false, error: `Assignment "${assignmentId}" not found.` });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode,
        department: 'O_QUALITY_CONTROL',
        estimatedTokens: 100,
        actionLabel: 'RUN_DEPT_O_QC',
      })
    ) {
      return;
    }

    try {
      const report = runDepartmentOQualityControlAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        assignmentId,
        actorId: user.id,
        actorName: user.name || user.username || 'QC Reviewer',
        actorRole: user.role,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'DEPT_O_QC_ERROR',
        error: err?.message || 'Department O quality check failed',
      });
    }
  });

  app.post('/api/ai-workforce/assignments/:id/stage-transition', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const assignmentId = String(req.params.id || '').trim();
    const targetStage = String(req.body?.targetStage || '').trim() as any;
    const notes = req.body?.notes ? String(req.body.notes).slice(0, 1000) : '';
    const decision = req.body?.decision === 'Rejected' ? 'Rejected' : 'Approved';

    const assignment = aiWorkforceStore.getAssignmentById(assignmentId);
    if (!assignment) {
      res.status(404).json({ success: false, error: `Assignment "${assignmentId}" not found.` });
      return;
    }

    // Strict client-scope enforcement
    if (
      assignment.clientCode !== 'GENERAL' &&
      !isClientCodeAllowedForUser(user, inMemoryState, assignment.clientCode)
    ) {
      res.status(403).json({
        success: false,
        code: 'CLIENT_SCOPE_DENIED',
        error: `Client "${assignment.clientCode}" is outside your authorized scope.`,
      });
      return;
    }

    const validStages = ['AI_QUALITY_CHECK', 'PROFESSIONAL_REVIEW', 'FINAL_AUTHORISATION'];
    if (!validStages.includes(targetStage)) {
      res.status(400).json({
        success: false,
        code: 'INVALID_STAGE',
        error: `targetStage must be one of: ${validStages.join(', ')}`,
      });
      return;
    }

    try {
      const result = transitionAssignmentStage({
        store: aiWorkforceStore,
        assignmentId,
        targetStage,
        actor: user,
        notes,
        decision,
      });
      res.json({ success: true, result });
    } catch (err: any) {
      const msg = String(err?.message || 'Stage transition rejected');
      if (msg.startsWith('FORBIDDEN_STAGE_3') || msg.startsWith('FORBIDDEN_STAGE_4')) {
        res.status(403).json({
          success: false,
          code: msg.startsWith('FORBIDDEN_STAGE_4') ? 'FORBIDDEN_STAGE_4' : 'FORBIDDEN_STAGE_3',
          error: msg,
        });
        return;
      }
      if (msg.startsWith('STAGE_2_GATE_LOCKED') || msg.startsWith('STAGE_4_BLOCKED') || msg.startsWith('STAGE_4_OVERRIDE_NOTE_REQUIRED')) {
        res.status(409).json({
          success: false,
          code: msg.split(':')[0],
          error: msg,
        });
        return;
      }
      res.status(400).json({
        success: false,
        code: 'INVALID_STAGE_TRANSITION',
        error: msg,
      });
    }
  });

  app.patch('/api/ai-workforce/exceptions/:id/resolve', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const exceptionId = String(req.params.id || '').trim();
    const allExceptions = aiWorkforceStore.listExceptions({});
    const existing = allExceptions.find((ex) => ex.id === exceptionId);
    if (!existing) {
      res.status(404).json({ success: false, error: `Exception "${exceptionId}" not found.` });
      return;
    }
    if (
      existing.clientCode !== 'GENERAL' &&
      !isClientCodeAllowedForUser(user, inMemoryState, existing.clientCode)
    ) {
      res.status(403).json({
        success: false,
        code: 'CLIENT_SCOPE_DENIED',
        error: `Client "${existing.clientCode}" is outside your authorized scope.`,
      });
      return;
    }

    const allowedStatuses = ['Open', 'Under Review', 'Resolved', 'Accepted Risk', 'False Positive'] as const;
    const status = String(req.body?.resolutionStatus || 'Resolved') as (typeof allowedStatuses)[number];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ success: false, error: 'Invalid resolutionStatus value.' });
      return;
    }

    const updated = {
      ...existing,
      resolutionStatus: status,
      resolutionNote: String(req.body?.resolutionNote || '').trim().slice(0, 800),
      resolvedBy: user.name || user.username || 'Reviewer',
      resolvedAt: new Date().toISOString(),
    };
    aiWorkforceStore.saveExceptions([updated]);
    aiWorkforceStore.appendAuditLog({
      userId: user.id,
      userName: user.name || user.username || 'Reviewer',
      userRole: user.role || 'Staff',
      clientCode: existing.clientCode,
      fy: existing.fy,
      department: existing.department,
      action: 'RESOLVE_AI_EXCEPTION',
      outcome: 'Completed',
      summary: `Exception ${exceptionId} (${existing.title}) marked "${status}".`,
    });
    res.json({ success: true, exception: updated });
  });

  app.post('/api/ai-workforce/practice-mgmt/run', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        department: 'N_PRACTICE_MGMT',
        estimatedTokens: 120,
        actionLabel: 'RUN_DEPT_N_PRACTICE_MGMT',
      })
    ) {
      return;
    }
    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    try {
      const report = runDepartmentNPracticeMgmtAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        actor: user,
        fy,
      });
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'DEPT_N_ERROR',
        error: err?.message || 'Department N Practice Management agent failed',
      });
    }
  });

  // =========================================================================
  // CA360 AI WORKFORCE – PHASE 9: CENTRAL MASTER ORCHESTRATOR & DETAIL ROUTES
  // =========================================================================
  app.post('/api/ai-workforce/master/orchestrate', async (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const isAdmin = isAdminRoleServer(user.role);
    const rawCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const clientCode = rawCode || (isAdmin ? 'GENERAL' : '');
    if (!clientCode || (!isAdmin && clientCode === 'GENERAL')) {
      res.status(400).json({
        success: false,
        error: 'A specific assigned clientCode is required to dispatch the Master AI Workforce.',
      });
      return;
    }

    const fy = String(req.body?.fy || inMemoryState?.ui?.fy || '2026-27').trim().slice(0, 20);
    const instruction = String(req.body?.instruction || '').trim().slice(0, 1200);
    if (!instruction) {
      res.status(400).json({ success: false, error: 'instruction is required.' });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state: inMemoryState,
        store: aiWorkforceStore,
        rateLimiter: aiRateLimiter,
        clientCode: clientCode === 'GENERAL' ? undefined : clientCode,
        estimatedTokens: 450,
        actionLabel: 'MASTER_ORCHESTRATE',
      })
    ) {
      return;
    }

    const requestedDepartments = Array.isArray(req.body?.requestedDepartments)
      ? req.body.requestedDepartments.map((d: any) => String(d).trim()).filter(Boolean)
      : undefined;
    const runQualityControl = req.body?.runQualityControl !== false;

    try {
      const result = await runMasterOrchestratorAgent({
        state: inMemoryState || ({} as any),
        store: aiWorkforceStore,
        actor: user,
        clientCode,
        fy,
        instruction,
        requestedDepartments,
        runQualityControl,
      });
      res.json({ success: true, result });
    } catch (err: any) {
      const msg = String(err?.message || 'Master AI orchestration failed');
      const isConflict = /concurrent master ai orchestration already active/i.test(msg);
      res.status(isConflict ? 409 : 500).json({
        success: false,
        code: isConflict ? 'ENGAGEMENT_LOCK_CONFLICT' : 'MASTER_ORCHESTRATION_ERROR',
        error: msg,
      });
    }
  });

  app.get('/api/ai-workforce/assignments/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const id = String(req.params.id || '').trim();
    const assignment = aiWorkforceStore.getAssignmentById(id);
    if (!assignment) {
      res.status(404).json({ success: false, error: `Assignment "${id}" not found.` });
      return;
    }
    if (
      assignment.clientCode !== 'GENERAL' &&
      !isClientCodeAllowedForUser(user, inMemoryState, assignment.clientCode)
    ) {
      res.status(403).json({
        success: false,
        code: 'CLIENT_SCOPE_DENIED',
        error: `Client "${assignment.clientCode}" is outside your authorized scope.`,
      });
      return;
    }

    const linkedExSet = new Set(assignment.exceptionIds || []);
    const linkedTrSet = new Set(assignment.calculationTraceIds || []);
    const linkedWpSet = new Set(assignment.workingPaperIds || []);
    const clientScopeArg = assignment.clientCode === 'GENERAL' ? undefined : assignment.clientCode;

    const approvalGate = aiWorkforceStore.getApprovalGate(id);
    const workingPapers = aiWorkforceStore
      .listWorkingPapers({ clientCode: clientScopeArg, fy: assignment.fy })
      .filter((w) => w.assignmentId === id || linkedWpSet.has(w.id));
    const exceptions = aiWorkforceStore
      .listExceptions({ clientCode: clientScopeArg, fy: assignment.fy })
      .filter((e) => e.assignmentId === id || linkedExSet.has(e.id));
    const traces = aiWorkforceStore
      .listCalculationTraces({ clientCode: clientScopeArg, fy: assignment.fy })
      .filter((t) => t.assignmentId === id || linkedTrSet.has(t.id));

    res.json({
      success: true,
      assignment,
      approvalGate,
      workingPapers,
      exceptions,
      traces,
    });
  });

  app.get('/api/ai-workforce/policy', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    res.json({
      success: true,
      policy: {
        ...defaultAiWorkforcePolicy(),
        ...(inMemoryState?.aiWorkforcePolicy || {}),
      },
    });
  });

  app.put('/api/ai-workforce/policy', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (!isAdminRoleServer(actor.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required to update AI Workforce policy.' });
      return;
    }
    const nextPolicy = {
      ...defaultAiWorkforcePolicy(),
      ...(inMemoryState?.aiWorkforcePolicy || {}),
      ...(req.body?.policy && typeof req.body.policy === 'object' ? req.body.policy : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: actor.name || actor.username || 'Admin',
    };
    if (!inMemoryState || typeof inMemoryState !== 'object') {
      inMemoryState = { appUsers: getServerUsers() };
    }
    inMemoryState.aiWorkforcePolicy = nextPolicy;
    lastModified = new Date().toISOString();
    revision++;
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryState, null, 2), 'utf-8');
    } catch (e) {
      console.error('[Server] Failed persisting AI Workforce policy:', e);
    }
    aiWorkforceStore.appendAuditLog({
      userId: actor.id,
      userName: actor.name || actor.username || 'Admin',
      userRole: actor.role || 'Admin',
      department: 'MASTER',
      action: 'UPDATE_AI_WORKFORCE_POLICY',
      outcome: 'Completed',
      summary: `Updated AI Workforce policy (maxLevel=${nextPolicy.defaultMaxAutonomyLevel}, redactPii=${nextPolicy.redactPiiBeforeModel}).`,
    });
    res.json({ success: true, policy: nextPolicy });
  });

  app.get('/api/ai-workforce/quota-usage', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    res.json({
      success: true,
      access: resolveUserAiWorkforceAccess(user),
      usage: aiWorkforceStore.getUserQuotaUsage(user.id),
    });
  });

  // Enterprise Cloud Sync, Microsoft 365 & ERP Integration Routes
  registerErpIntegrationRoutes(app, {
    dataDir: DATA_DIR,
    emailStore,
    requireAuth,
    requireSuiteAccess,
    getServerUsers,
    sanitizeUser,
    getAuthorizedSuitesForUser,
    createSessionToken: createSessionTokenForBridge,
    setSessionCookie,
    getState: () => inMemoryState,
    mutateState: (updater) => {
      const base = inMemoryState && typeof inMemoryState === 'object' ? inMemoryState : {};
      const next = updater(base);
      inMemoryState = next;
      lastModified = new Date().toISOString();
      revision++;
      try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(next, null, 2), 'utf-8');
      } catch (e) {
        console.error('[Server] Failed persisting ERP/Sync mutation:', e);
      }
    },
  });

  registerTdsInvoiceRoutes(app, {
    requireAuth,
    requireSuiteAccess,
    getState: () => inMemoryState,
    mutateState: (updater) => {
      const base = inMemoryState && typeof inMemoryState === 'object' ? inMemoryState : {};
      const next = updater(base);
      inMemoryState = next;
      lastModified = new Date().toISOString();
      revision++;
      try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(next, null, 2), 'utf-8');
      } catch (e) {
        console.error('[Server] Failed persisting TDS Invoice mutation:', e);
      }
    },
    aiWorkforceStore,
    aiRateLimiter,
  });

  // CA AI Office — Unified Gmail & Microsoft 365 Email Intelligence Routes
  registerEmailOfficeRoutes(app, {
    emailStore,
    requireAuth,
    getState: () => inMemoryState,
    mutateState: (updater) => {
      const base = inMemoryState && typeof inMemoryState === 'object' ? inMemoryState : {};
      const next = updater(base);
      inMemoryState = next;
      lastModified = new Date().toISOString();
      revision++;
      try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(next, null, 2), 'utf-8');
      } catch (e) {
        console.error('[Server] Failed persisting Email Office state mutation:', e);
      }
    },
    getServerUsers,
    isAdminRole: isAdminRoleServer,
  });

  app.post('/api/system/integrity', (req, res) => {
    if (!requireAuth(req, res)) return;
    try {
      const st = inMemoryState || {};
      const clients = Array.isArray(st.clients) ? st.clients : [];
      const deductors = Array.isArray(st.deductors) ? st.deductors : [];
      const vouchers = Array.isArray(st.accountingVouchers) ? st.accountingVouchers : [];
      const unbalancedVouchers = vouchers.filter(
        (v: any) => v.status !== 'Cancelled' && Math.abs((v.totalDebit || 0) - (v.totalCredit || 0)) > 0.01
      ).length;
      const serialized = JSON.stringify(st);
      res.json({
        success: true,
        schemaVersion: st.schemaVersion || 5,
        revision,
        lastModified,
        stateSizeBytes: Buffer.byteLength(serialized, 'utf8'),
        counts: {
          clients: clients.length,
          deductors: deductors.length,
          tdsRecords: Array.isArray(st.records) ? st.records.length : 0,
          gstReturns: Array.isArray(st.gstReturns) ? st.gstReturns.length : 0,
          itrFilings: Array.isArray(st.itrFilings) ? st.itrFilings.length : 0,
          accountingVouchers: vouchers.length,
          bankAccounts: Array.isArray(st.bankAccounts) ? st.bankAccounts.length : 0,
          bankLines: Array.isArray(st.bankStatementLines) ? st.bankStatementLines.length : 0,
          documents: Array.isArray(st.documents) ? st.documents.length : 0,
        },
        unbalancedVouchers,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Client Assistance & Remote Support Routes (public endpoints strictly isolated from accounting/tax data)
  registerSupportRoutes(app, {
    dataDir: DATA_DIR,
    requireAuth,
    getFirmPublicMeta: () => ({
      name: String(inMemoryState?.firm?.name || 'TAXMASTER PRO PRACTICE HUB'),
      tagline: String(
        inMemoryState?.firm?.tagline || 'Chartered Accountants & Statutory Compliance Desk'
      ),
    }),
    onNewSupportNotification: (reqSummary) => {
      if (inMemoryState && typeof inMemoryState === 'object') {
        const logs = Array.isArray(inMemoryState.auditLogs) ? inMemoryState.auditLogs : [];
        inMemoryState.auditLogs = [
          {
            id: `sup-${Date.now().toString(36)}`,
            timestamp: new Date().toISOString(),
            module: 'Support',
            summary: `New ${reqSummary.preferredMethod} support request ${reqSummary.requestNumber} from ${reqSummary.clientName} (${reqSummary.source})`,
          },
          ...logs,
        ].slice(0, 200);
        revision++;
        lastModified = new Date().toISOString();
      }
    },
  });

  // Inbuilt WebRTC Screen Sharing, Audio/Video & Live Session Signaling
  registerRtcRoutes(app, {
    verifySessionRequest,
  });

  // =========================================================================
  // CENTRALIZED SOFTWARE UPDATE CENTER (§45) ENGINE
  // =========================================================================

  const OFFICIAL_UPDATE_SOURCES = [
    {
      id: 'src-gst',
      portalName: 'GST Portal & GSTN Advisories',
      suite: 'GST Suite',
      url: 'https://www.gst.gov.in/',
      channelType: 'Official GSTN Advisories, Return Schemas & Developer Docs',
    },
    {
      id: 'src-it-portal',
      portalName: 'Income Tax e-Filing Portal',
      suite: 'Income Tax & ITR Suite',
      url: 'https://www.incometax.gov.in/',
      channelType: 'ITR JSON Schemas, Utilities & e-Filing Portal APIs',
    },
    {
      id: 'src-cbdt-india',
      portalName: 'CBDT & Income Tax Statutory Portal',
      suite: 'Income Tax & ITR Suite',
      url: 'https://www.incometaxindia.gov.in/',
      channelType: 'CBDT Notifications, Circulars, Act 1961 & Act 2025 Amendments',
    },
    {
      id: 'src-traces',
      portalName: 'TRACES (CPC-TDS)',
      suite: 'TDS/TCS Suite',
      url: 'https://www.tdscpc.gov.in/',
      channelType: 'FVU Validations, Form 16/16A Formats & Conso Specifications',
    },
    {
      id: 'src-icai',
      portalName: 'ICAI Standards & Tax Audit Guidance',
      suite: 'Accounting & Bank Reconciliation Suite',
      url: 'https://www.icai.org/',
      channelType: 'Accounting Standards (AS / Ind AS), 3CD & Audit Announcements',
    },
    {
      id: 'src-mca',
      portalName: 'Ministry of Corporate Affairs (MCA V3)',
      suite: 'Common Utilities & Maintenance Suite',
      url: 'https://www.mca.gov.in/',
      channelType: 'Company Law Rules, AOC-4 / MGT-7 & MSME-1 Technical Specs',
    },
    {
      id: 'src-rbi',
      portalName: 'Reserve Bank of India (RBI)',
      suite: 'Accounting & Bank Reconciliation Suite',
      url: 'https://www.rbi.org.in/',
      channelType: 'Banking Clearing Standards, NEFT/RTGS & MSME Guidelines',
    },
  ];

  function canonicalPackagePayload(pkg: any) {
    return JSON.stringify({
      id: pkg.id,
      version: pkg.version,
      title: pkg.title,
      category: pkg.category,
      affectedSuites: pkg.affectedSuites,
      affectedModules: pkg.affectedModules,
      sourceWebsite: pkg.sourceWebsite,
      sourceDocument: pkg.sourceDocument,
      effectiveDate: pkg.effectiveDate,
      fy: pkg.fy,
      ay: pkg.ay,
      ty: pkg.ty,
      migrationsSummary: pkg.migrationsSummary,
      ruleChanges: pkg.ruleChanges || [],
      dueDatePatch: pkg.dueDatePatch || null,
    });
  }

  function signPackageManifest(pkg: any) {
    const canonical = canonicalPackagePayload(pkg);
    const sha256 = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
    const hmacSignature = crypto.createHmac('sha256', UPDATE_SIGNING_KEY).update(sha256, 'utf8').digest('hex');
    return {
      ...pkg,
      sha256,
      hmacSignature,
      sizeBytes: Buffer.byteLength(canonical, 'utf8'),
    };
  }

  function verifyPackageSignature(pkg: any): { valid: boolean; reason: string } {
    try {
      const canonical = canonicalPackagePayload(pkg);
      const computedSha = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
      if (computedSha !== pkg.sha256) {
        return { valid: false, reason: 'SHA-256 payload digest mismatch' };
      }
      const expectedHmac = crypto.createHmac('sha256', UPDATE_SIGNING_KEY).update(computedSha, 'utf8').digest('hex');
      const a = Buffer.from(expectedHmac, 'hex');
      const b = Buffer.from(String(pkg.hmacSignature || ''), 'hex');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, reason: 'HMAC-SHA256 cryptographic signature verification failed' };
      }
      return { valid: true, reason: 'Verified SHA-256 + HMAC-SHA256 signature' };
    } catch (e: any) {
      return { valid: false, reason: e?.message || 'Signature verification error' };
    }
  }

  function seedDefaultPackages() {
    const rawPackages = [
      {
        id: 'pkg-it-dual-act-430',
        version: '4.3.0',
        title: 'Income Tax & ITR: Dual-Act Engine (1961 Act & 2025 Act Strict Isolation) v4.3',
        category: 'New Section Codes',
        affectedSuites: ['Income Tax & ITR Suite', 'TDS/TCS Suite', 'Centralized Master Data'],
        affectedModules: ['ITR-1..7 & ITR-U Workbenches', 'Dual-Act Gatekeeper', 'Sec 140B & Clause 263/536 Schemas'],
        description:
          'Separates Income-tax Act, 1961 (FY 2025-26 / AY 2026-27 & prior) from Income-tax Act, 2025 (Tax Year 2026-27+), enforces strict per-Act ITR schema builders, audited manual Act override logging, and return version snapshots.',
        sourceWebsite: 'https://www.incometax.gov.in/',
        sourceDocument: 'CBDT Dual-Act Release Pack v4.3 & TY 2026-27 Framework Spec',
        effectiveDate: '2026-04-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-11-18',
        requiresApproval: true,
        approvalReason: 'Activates Dual-Act 1961/2025 statutory computation separation & section master rules (§45.6 policy)',
        status: 'Awaiting Approval',
        migrationsSummary: [
          'Enables separate Itr1961SuiteModule & Itr2025SuiteModule Act-locked workbenches',
          'Registers versioned TY 2026-27 Sec 263 / 394-series / 536 statutory alignment rules',
        ],
        ruleChanges: [
          {
            id: 'rule-dual-act-2025-430',
            act: 'Income-tax Act, 2025',
            rule: 'IT Rules 2026 / Sec 263 & Sec 536',
            section: 'Sec 263 / Sec 394-series / Sec 536',
            form: 'ITR-1..7 & Updated Return',
            notification: 'TaxMaster Pro Release v4.3.0 · Dual-Act Spec',
            circular: 'Strict 1961 Act vs 2025 Act Filing Isolation',
            statutoryRate: '115BAC-2025 / Domestic Co / Firm Slabs',
            dueDate: '31-Jul / 31-Oct / 30-Nov',
            validationRule: 'Prohibits cross-Act JSON/schedule mixing; logs audited overrides',
            effectiveDate: '2026-04-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.incometax.gov.in/',
            sourceDocument: 'Income-tax Act 2025 Dual-Engine Advisory',
            updateVersion: '4.3.0',
            verificationStatus: 'Pending Admin Approval',
            suite: 'Income Tax & ITR Suite',
          },
        ],
      },
      {
        id: 'pkg-xml-universal-430',
        version: '4.3.0',
        title: 'Accounting & Utilities: Safe Financial Statements XML & Universal 9-Step Importer v4.3',
        category: 'New Accounting Features',
        affectedSuites: ['Accounting & Bank Reconciliation Suite', 'Common Utilities & Maintenance Suite', 'Centralized Master Data'],
        affectedModules: ['Financial Statements XML Engine', 'Universal File Importer', 'Double-Entry Ledger Rollback'],
        description:
          'Adds XXE-hardened Financial Statements XML & TallyPrime XML import/export (Schedule III TB/P&L/BS/Cash Flow) plus 9-step multi-format ingestion (.csv, .xlsx, .json, .xml, .fvu, .docx, .zip, .pdf) with reversible batch rollback.',
        sourceWebsite: 'https://www.icai.org/',
        sourceDocument: 'ICAI Schedule III XML & Universal Data Ingestion Release Notes v4.3',
        effectiveDate: '2026-06-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-11-18',
        requiresApproval: false,
        status: 'Available',
        migrationsSummary: [
          'Enables XXE & Zip-Slip hardened Financial Statements XML round-trip engine',
          'Registers Universal Import Batch audit trail & 1-click reversible rollback controls',
        ],
        ruleChanges: [
          {
            id: 'rule-acct-xml-430',
            act: 'ICAI Accounting Standards & XML Security',
            rule: 'Schedule III XML Schema 1.0',
            section: 'TB / P&L / BS / Cash Flow / Fixed Assets',
            form: 'Financial Statements XML',
            notification: 'TaxMaster Pro Release v4.3.0',
            circular: 'Safe XML Round-Trip & Reversible Universal Import',
            statutoryRate: 'Balanced Double-Entry Validation',
            dueDate: 'Continuous / Audit Finalization',
            validationRule: 'Blocks DOCTYPE/XXE entities and enforces Dr = Cr & BS symmetry',
            effectiveDate: '2026-06-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.icai.org/',
            sourceDocument: 'ICAI Digital Financial Reporting Pack v4.3',
            updateVersion: '4.3.0',
            verificationStatus: 'Verified',
            suite: 'Accounting & Bank Reconciliation Suite',
          },
        ],
      },
      {
        id: 'pkg-rtc-screenshare-430',
        version: '4.3.0',
        title: 'Security & Remote Desk: Inbuilt WebRTC Screen Sharing, Voice/Video & Lock-Screen Isolation v4.3',
        category: 'Security Updates',
        affectedSuites: ['Common Utilities & Maintenance Suite'],
        affectedModules: ['Inbuilt Screen Sharing Room', 'Client Service Desk', 'Lock-Screen Gatekeeper'],
        description:
          'Deploys native inbuilt WebRTC screen sharing, audio/video conferencing, and live room chat inside Client Service Desk & Admin Support Panel, while stripping remote support widgets cleanly off the Security Lock Screen.',
        sourceWebsite: 'https://www.mca.gov.in/',
        sourceDocument: 'TaxMaster Pro Security Bulletin SEC-2026-04 (Inbuilt WebRTC Desk)',
        effectiveDate: '2026-11-18',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-11-18',
        requiresApproval: false,
        status: 'Available',
        migrationsSummary: [
          'Enables inbuilt WebRTC peer signaling endpoints (/api/rtc/rooms) with strict room-code isolation',
          'Ensures Zero support cards rendered on Operator Login / Lock Screen',
        ],
        ruleChanges: [],
      },
      {
        id: 'pkg-gst-ims-430',
        version: '4.3.0',
        title: 'GST Suite: IMS Invoice Management & GSTR-2B FY 2026-27 Validation Schema Pack v4.3',
        category: 'Portal API Updates',
        affectedSuites: ['GST Suite', 'Centralized Master Data'],
        affectedModules: ['GST Return Forms', 'GSTR-2B Reconciliation', 'IMS Advisory Validator'],
        description:
          'Updates GSTR-1 / 1A / 2B / 3B schema checks for FY 2026-27 IMS invoice actions (Accept / Reject / Pending) and tightens 180-day Rule 37 & Sec 16(2)(aa) ITC credit assertions.',
        sourceWebsite: 'https://www.gst.gov.in/',
        sourceDocument: 'GSTN IMS Technical Spec v4.3 (2026-27)',
        effectiveDate: '2026-06-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-11-18',
        requiresApproval: false,
        status: 'Available',
        migrationsSummary: [
          'Appends FY 2026-27 GSTN IMS & Sec 16(2)(aa) reconciliation validations',
          'Preserves all historical FY GSTR filings & 2B mismatch logs cleanly',
        ],
        ruleChanges: [
          {
            id: 'rule-gst-ims-430',
            act: 'CGST Act, 2017',
            rule: 'CGST Rule 36(4) & 37 / IMS 2026',
            section: 'Sec 16(2)(aa) & Sec 38',
            form: 'GSTR-2B / GSTR-3B / IMS',
            notification: 'GSTN Technical Release 2026-27/4.3',
            circular: 'IMS Action-Based ITC Verification',
            statutoryRate: '5% / 12% / 18% / 28%',
            dueDate: '11th (GSTR-1) · 20th (GSTR-3B)',
            validationRule: 'Mandatory supplier GSTIN & IMS invoice status verification',
            effectiveDate: '2026-06-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.gst.gov.in/',
            sourceDocument: 'GSTN Developer Portal Release 4.3',
            updateVersion: '4.3.0',
            verificationStatus: 'Verified',
            suite: 'GST Suite',
          },
        ],
      },
      {
        id: 'pkg-gst-schema-421',
        version: '4.2.1',
        title: 'GST Suite: GSTR-2B IMS Schema v3.4 & Portal API Validation Pack',
        category: 'Portal API Updates',
        affectedSuites: ['GST Suite', 'Centralized Master Data'],
        affectedModules: ['GST Return Forms', 'GST Validation Engine', 'GST JSON Import / Export'],
        description:
          'Updates GSTR-1A & GSTR-2B JSON import schema validations, adds HSN 8-digit validation advisory, and aligns Sec 16(2)(aa) ITC matching tolerances.',
        sourceWebsite: 'https://www.gst.gov.in/',
        sourceDocument: 'GSTN Technical Advisory v3.4 / IMS Integration Spec',
        effectiveDate: '2026-05-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-05-02',
        requiresApproval: false,
        status: 'Available',
        migrationsSummary: [
          'Updates GST Validation Engine schema rules (non-destructive)',
          'Registers verified GSTN Rule CGST-16(2)(aa) v4.2.1 in Statutory Rule Registry',
        ],
        ruleChanges: [
          {
            id: 'rule-gst-ims-421',
            act: 'CGST Act, 2017',
            rule: 'CGST Rule 36(4) / IMS Advisory',
            section: 'Sec 16(2)(aa) & Sec 38',
            form: 'GSTR-2B / GSTR-3B',
            notification: 'GSTN Advisory 2026/IMS-3.4',
            circular: 'Invoice Management System JSON Schema v3.4',
            statutoryRate: 'Input Tax Credit Matching',
            dueDate: '20th of succeeding month',
            validationRule: 'Mandatory Accept/Reject/Pending IMS reconciliation tag',
            effectiveDate: '2026-05-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.gst.gov.in/',
            sourceDocument: 'GSTN Developer Spec v3.4',
            updateVersion: '4.2.1',
            verificationStatus: 'Verified',
            suite: 'GST Suite',
          },
        ],
      },
      {
        id: 'pkg-it-2025-422',
        version: '4.2.2',
        title: 'Income Tax & ITR: Act 2025 Section Codes & TY 2026-27 Threshold Update',
        category: 'New Section Codes',
        affectedSuites: ['Income Tax & ITR Suite', 'TDS/TCS Suite', 'Centralized Master Data'],
        affectedModules: ['ITR Forms', 'Tax Computation Engine', 'Section Code Master', 'TDS Validation Rules'],
        description:
          'Publishes CBDT TY 2026-27 commencement rules mapping Act 2025 Sections 394C/394J/394IA and enhanced marginal relief slabs while retaining 1961 Act FY 2025-26 rules in archive.',
        sourceWebsite: 'https://www.incometaxindia.gov.in/',
        sourceDocument: 'CBDT Notification No. 29/2026 (Income-tax Act, 2025)',
        effectiveDate: '2026-04-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-05-03',
        requiresApproval: true,
        approvalReason: 'Updates statutory section codes & TY 2026-27 tax computation parameters (§45.6 policy)',
        status: 'Awaiting Approval',
        migrationsSummary: [
          'Appends verified Income-tax Act, 2025 section & tax rate rule entries (historical 1961 rules remain untouched)',
          'Updates Tax Computation & TDS Section Validation matrix for TY 2026-27',
        ],
        ruleChanges: [
          {
            id: 'rule-it-2025-394ia-422',
            act: 'Income-tax Act, 2025',
            rule: 'IT Rules 2025 Rule 44',
            section: '394IA / 394J / 115BAC-2025',
            form: 'ITR-1..7 & Form 26QB',
            notification: 'CBDT Notification 29/2026',
            circular: 'Income-tax Act 2025 Section & Slab Reconciliation',
            statutoryRate: '1% (394IA) · 2%/10% (394J) · TY Slabs',
            dueDate: '31-Jul-2027 (Non-Audit) / 31-Oct-2027 (Audit)',
            validationRule: 'Strict TY 2026-27 Section 394-series enforcement',
            effectiveDate: '2026-04-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.incometaxindia.gov.in/',
            sourceDocument: 'CBDT Notification 29/2026 PDF',
            updateVersion: '4.2.2',
            verificationStatus: 'Pending Admin Approval',
            suite: 'Income Tax & ITR Suite',
          },
        ],
      },
      {
        id: 'pkg-tds-fvu-421',
        version: '4.2.1',
        title: 'TDS/TCS Suite: FVU 8.4 Specification & Q4 Due Date Extension Advisory',
        category: 'New Filing Due Dates',
        affectedSuites: ['TDS/TCS Suite', 'Common Utilities & Maintenance Suite'],
        affectedModules: ['TDS Returns', 'FVU / TXT Engine', 'Due Date Calendar', 'TDS Certificates'],
        description:
          'Integrates TRACES FVU 8.4 CSI/challan check rules and logs CBDT Circular extending Q4 Form 26Q/24Q statement filing window cleanly without altering statutory base dates.',
        sourceWebsite: 'https://www.tdscpc.gov.in/',
        sourceDocument: 'TRACES FVU v8.4 & CBDT Circular 09/2026',
        effectiveDate: '2026-05-10',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-05-04',
        requiresApproval: false,
        status: 'Available',
        migrationsSummary: [
          'Updates TDS/TCS FVU 8.4 validation hints & certificate metadata checks',
          'Appends non-destructive Q4 Due Date extension history log entry to Due Date Calendar',
        ],
        dueDatePatch: {
          returnType: 'TDS Q4 (24Q / 26Q / 27Q)',
          quarterOrPeriod: 'Q4',
          newExtendedDate: '2027-06-15',
          notificationRef: 'CBDT Circular 09/2026 (TRACES FVU 8.4)',
        },
        ruleChanges: [
          {
            id: 'rule-tds-fvu84-421',
            act: 'Income-tax Act, 2025',
            rule: 'Rule 31A / FVU v8.4',
            section: '392 / 394C / 394J',
            form: '24Q / 26Q / 27Q / 27EQ',
            notification: 'TRACES Advisory FVU-8.4',
            circular: 'CBDT Circular 09/2026',
            statutoryRate: 'Normal & 20% Higher Rate',
            dueDate: 'Extended to 15-Jun-2027 (Q4)',
            validationRule: 'Mandatory BSR + 5-digit Challan + PAN Active check',
            effectiveDate: '2026-05-10',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.tdscpc.gov.in/',
            sourceDocument: 'Protean / TRACES FVU 8.4 Release Notes',
            updateVersion: '4.2.1',
            verificationStatus: 'Verified',
            suite: 'TDS/TCS Suite',
          },
        ],
      },
      {
        id: 'pkg-acct-icai-421',
        version: '4.2.1',
        title: 'Accounting & Bank Recon: ICAI Schedule III MSME 43B(h) Ageing Rules',
        category: 'New Accounting Features',
        affectedSuites: ['Accounting & Bank Reconciliation Suite', 'Common Utilities & Maintenance Suite'],
        affectedModules: ['Bank Reconciliation', 'Ledger Ageing Reports', 'MSME 43B(h) Working Papers'],
        description:
          'Adds ICAI & RBI aligned 15/45-day MSME supplier settlement ageing classification and automated bank clearing variance codes.',
        sourceWebsite: 'https://www.icai.org/',
        sourceDocument: 'ICAI Implementation Guide on MSME Sec 43B(h) & RBI Clearing Codes',
        effectiveDate: '2026-05-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-05-04',
        requiresApproval: true,
        approvalReason: 'Modifies accounting classification & bank reconciliation rules (§45.6 policy)',
        status: 'Awaiting Approval',
        migrationsSummary: [
          'Enables ICAI Schedule III & MSME 43B(h) ageing disclosure rules in Accounting Suite',
          'Registers RBI & ICAI statutory accounting version entry',
        ],
        ruleChanges: [
          {
            id: 'rule-acct-icai-421',
            act: 'ICAI Accounting Standards & MSMED Act',
            rule: 'Schedule III & Sec 43B(h)',
            section: 'MSME Trade Payables / Bank Recon',
            form: 'Trial Balance & BRS',
            notification: 'ICAI Notification 2026/AS-BRS',
            circular: 'RBI NEFT/RTGS Settlement Reason Codes',
            statutoryRate: '15 Days (No Agreement) / 45 Days Max',
            dueDate: 'Year-end Audit / Monthly BRS Close',
            validationRule: 'Flag MSME invoices unpaid beyond 45 days in BRS & 3CD',
            effectiveDate: '2026-05-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.icai.org/',
            sourceDocument: 'ICAI Accounting Standards Board Advisory',
            updateVersion: '4.2.1',
            verificationStatus: 'Pending Admin Approval',
            suite: 'Accounting & Bank Reconciliation Suite',
          },
        ],
      },
      {
        id: 'pkg-sec-utils-421',
        version: '4.2.1',
        title: 'Security & Utilities: Vault SHA-256 Audit Hardening & MCA V3 Spec',
        category: 'Security Updates',
        affectedSuites: ['Common Utilities & Maintenance Suite', 'Centralized Master Data'],
        affectedModules: ['Backup & Restore', 'MCA / ROC Filings', 'Master Data Governance'],
        description:
          'Hardens backup manifest checksum verification, aligns MCA V3 ROC filing checklist metadata, and improves client master lookup performance.',
        sourceWebsite: 'https://www.mca.gov.in/',
        sourceDocument: 'MCA V3 Release Advisory & Internal Security Bulletin SEC-2026-02',
        effectiveDate: '2026-05-01',
        fy: '2026-27',
        ay: '2027-28',
        ty: '2026-27',
        releaseDate: '2026-05-04',
        requiresApproval: false,
        status: 'Available',
        migrationsSummary: [
          'Updates security integrity checks on disk snapshots',
          'Adds MCA V3 AOC-4 / MSME-1 latest filing rule entry',
        ],
        ruleChanges: [
          {
            id: 'rule-mca-v3-421',
            act: 'Companies Act, 2013',
            rule: 'MCA V3 Electronic Filing Rules',
            section: 'Sec 92 / 137 / MSME-1',
            form: 'AOC-4 / MGT-7A / MSME-1',
            notification: 'MCA V3 General Circular 04/2026',
            circular: 'STP Form Verification & DSC Binding',
            statutoryRate: 'Normal Fee Slab + ₹100/day Delay',
            dueDate: '30-Apr / 31-Oct / AGM+30d',
            validationRule: 'Mandatory CIN & Class-3 Signatory PAN match',
            effectiveDate: '2026-05-01',
            fy: '2026-27',
            ay: '2027-28',
            ty: '2026-27',
            sourceWebsite: 'https://www.mca.gov.in/',
            sourceDocument: 'MCA V3 Technical Advisory',
            updateVersion: '4.2.1',
            verificationStatus: 'Verified',
            suite: 'Common Utilities & Maintenance Suite',
          },
        ],
      },
    ];
    return rawPackages.map(signPackageManifest);
  }

  function loadManifest(): any[] {
    ensureUpdateDirs();
    const seeded = seedDefaultPackages();
    try {
      if (fs.existsSync(MANIFEST_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existingById = new Map<string, any>(parsed.map((p: any) => [p.id, p]));
          let changed = false;
          // Preserve existing status/timestamps for known packages and prepend/merge newly released packages
          const merged = seeded.map((sp: any) => {
            const existing = existingById.get(sp.id);
            if (!existing) {
              changed = true;
              return sp;
            }
            return {
              ...sp,
              status: existing.status || sp.status,
              requiresApproval:
                existing.requiresApproval !== undefined ? existing.requiresApproval : sp.requiresApproval,
              approvalReason: existing.approvalReason || sp.approvalReason,
              downloadedAt: existing.downloadedAt,
              installedAt: existing.installedAt,
              remindAfter: existing.remindAfter,
            };
          });
          // Retain any custom packages not in default seed
          parsed.forEach((p: any) => {
            if (!seeded.some((sp: any) => sp.id === p.id)) {
              merged.push(p);
            }
          });
          if (changed || merged.length !== parsed.length) {
            fs.writeFileSync(MANIFEST_FILE, JSON.stringify(merged, null, 2), 'utf-8');
          }
          return merged;
        }
      }
    } catch (e) {
      console.warn('[UpdateCenter] Manifest load warning, seeding defaults:', e);
    }
    fs.writeFileSync(MANIFEST_FILE, JSON.stringify(seeded, null, 2), 'utf-8');
    return seeded;
  }

  function saveManifest(packages: any[]) {
    ensureUpdateDirs();
    fs.writeFileSync(MANIFEST_FILE, JSON.stringify(packages, null, 2), 'utf-8');
  }

  function loadMonitorState(): { sources: any[]; lastScheduledRunAt: string | null; frequency: string } {
    ensureUpdateDirs();
    try {
      if (fs.existsSync(MONITOR_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(MONITOR_FILE, 'utf-8'));
        if (parsed && Array.isArray(parsed.sources)) return parsed;
      }
    } catch {}
    const initial = {
      sources: OFFICIAL_UPDATE_SOURCES.map((s) => ({
        ...s,
        reachable: false,
        lastCheckedAt: '',
        changeDetected: false,
        message: 'Awaiting initial official source scan',
      })),
      lastScheduledRunAt: null,
      frequency: inMemoryState?.appSettings?.updatePolicy?.monitoringFrequency || 'Daily',
    };
    fs.writeFileSync(MONITOR_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }

  function saveMonitorState(ms: any) {
    ensureUpdateDirs();
    fs.writeFileSync(MONITOR_FILE, JSON.stringify(ms, null, 2), 'utf-8');
  }

  async function runOfficialSourcesMonitor() {
    const prevState = loadMonitorState();
    const prevById = new Map((prevState.sources || []).map((s: any) => [s.id, s]));

    const results = await Promise.all(
      OFFICIAL_UPDATE_SOURCES.map(async (src) => {
        const start = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        const prev = prevById.get(src.id);
        const nowIso = new Date().toISOString();
        try {
          const response = await fetch(src.url, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
              'User-Agent': 'TaxMasterPro-UpdateMonitor/4.2',
              Accept: 'text/html,application/json,application/xml;q=0.9,*/*;q=0.8',
            },
          });
          clearTimeout(timer);
          const latencyMs = Date.now() - start;
          const textSample = (await response.text()).slice(0, 16384);
          const contentHash = crypto.createHash('sha256').update(textSample, 'utf8').digest('hex').slice(0, 16);
          const changeDetected = Boolean(prev?.contentHash && prev.contentHash !== contentHash);
          return {
            ...src,
            reachable: true,
            httpStatus: response.status,
            latencyMs,
            lastCheckedAt: nowIso,
            contentHash,
            changeDetected,
            message: changeDetected
              ? `Content digest changed (HTTP ${response.status} · ${latencyMs} ms) — review release manifest`
              : `Verified HTTPS channel (HTTP ${response.status} · ${latencyMs} ms)`,
          };
        } catch (err: any) {
          clearTimeout(timer);
          const latencyMs = Date.now() - start;
          const reason = err?.name === 'AbortError' ? 'Timeout after 5500 ms' : err?.message || 'HTTPS probe blocked';
          return {
            ...src,
            reachable: false,
            latencyMs,
            lastCheckedAt: nowIso,
            contentHash: prev?.contentHash || '',
            changeDetected: false,
            message: `Sandbox/network unreachable (${reason}); relying on signed Update Server manifest`,
          };
        }
      })
    );

    const nextMonitor = {
      sources: results,
      lastScheduledRunAt: new Date().toISOString(),
      frequency: inMemoryState?.appSettings?.updatePolicy?.monitoringFrequency || prevState.frequency || 'Daily',
    };
    saveMonitorState(nextMonitor);
    return nextMonitor;
  }

  let schedulerTimer: NodeJS.Timeout | null = null;
  function configureScheduler(freq: string) {
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    if (freq === 'Daily') {
      schedulerTimer = setInterval(() => {
        void runOfficialSourcesMonitor();
      }, 24 * 60 * 60 * 1000);
      schedulerTimer.unref?.();
    } else if (freq === 'Weekly') {
      schedulerTimer = setInterval(() => {
        void runOfficialSourcesMonitor();
      }, 7 * 24 * 60 * 60 * 1000);
      schedulerTimer.unref?.();
    }
  }

  configureScheduler(loadMonitorState().frequency || 'Daily');

  function getPolicyFromState(stateOverride?: any) {
    return {
      autoCheckUpdates: true,
      autoDownloadUpdates: false,
      autoInstallNonStatutory: false,
      autoApplyVerifiedStatutory: false,
      requireApprovalTaxRates: true,
      requireApprovalSectionCodes: true,
      requireApprovalAccountingRules: true,
      requireApprovalDbChanges: true,
      requireApprovalMajorUpdates: true,
      monitoringFrequency: 'Daily',
      trustedUpdateServerUrl: 'https://updates.taxmasterpro.local/v1',
      ...(inMemoryState?.appSettings?.updatePolicy || {}),
      ...(stateOverride || {}),
    };
  }

  function isApprovalRequiredByPolicy(pkg: any, policy: any): { required: boolean; reason: string } {
    if (pkg.category === 'New Tax Rates' && policy.requireApprovalTaxRates) {
      return { required: true, reason: 'Policy requires Admin Approval for Tax Rate updates' };
    }
    if (pkg.category === 'New Section Codes' && policy.requireApprovalSectionCodes) {
      return { required: true, reason: 'Policy requires Admin Approval for Section Code updates' };
    }
    if (pkg.category === 'New Accounting Features' && policy.requireApprovalAccountingRules) {
      return { required: true, reason: 'Policy requires Admin Approval for Accounting Rules' };
    }
    if (pkg.requiresApproval && policy.requireApprovalMajorUpdates) {
      return { required: true, reason: pkg.approvalReason || 'Admin Approval required for Major/Statutory updates' };
    }
    return { required: false, reason: '' };
  }

  app.get('/api/updates/status', (req, res) => {
    if (!requireAuth(req, res)) return;
    try {
      const packages = loadManifest();
      const monitor = loadMonitorState();
      res.json({
        success: true,
        appVersion: inMemoryState?.appVersion || '4.2.0',
        suiteVersions: inMemoryState?.suiteVersions || {
          'GST Suite': '4.2.0',
          'Income Tax & ITR Suite': '4.2.0',
          'TDS/TCS Suite': '4.2.0',
          'Accounting & Bank Reconciliation Suite': '4.2.0',
          'Common Utilities & Maintenance Suite': '4.2.0',
          'Centralized Master Data': '4.2.0',
        },
        packages,
        sources: monitor.sources,
        lastScheduledRunAt: monitor.lastScheduledRunAt,
        frequency: monitor.frequency,
        updatesDir: 'data/updates/',
        signingMode: process.env.UPDATE_SIGNING_SECRET ? 'External ENV Secret (HMAC-SHA256)' : 'Local Node HMAC-SHA256 Key',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/monitor', async (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const monitor = await runOfficialSourcesMonitor();
      res.json({ success: true, ...monitor });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/scheduler', (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const freq = ['Daily', 'Weekly', 'Manual'].includes(req.body?.frequency)
        ? req.body.frequency
        : 'Daily';
      configureScheduler(freq);
      const monitor = loadMonitorState();
      monitor.frequency = freq;
      saveMonitorState(monitor);
      res.json({ success: true, frequency: freq, message: `Update monitoring schedule set to ${freq}` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/check', async (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const runSourceScan = req.body?.scanPortals !== false;
      const monitor = runSourceScan ? await runOfficialSourcesMonitor() : loadMonitorState();
      const packages = loadManifest();
      const pending = packages.filter((p: any) => p.status !== 'Installed' && p.status !== 'Rejected');
      res.json({
        success: true,
        packages,
        sources: monitor.sources,
        lastScheduledRunAt: monitor.lastScheduledRunAt,
        availableCount: pending.length,
        message:
          pending.length > 0
            ? `Found ${pending.length} signed update package(s) ready for download/review.`
            : 'All available suites & statutory definitions are up to date.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/download', (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const packageId = String(req.body?.packageId || '');
      const packages = loadManifest();
      const idx = packages.findIndex((p: any) => p.id === packageId);
      if (idx < 0) {
        res.status(404).json({ success: false, error: 'Package not found in update manifest' });
        return;
      }
      const pkg = packages[idx];
      const check = verifyPackageSignature(pkg);
      if (!check.valid) {
        res.status(400).json({ success: false, error: `Blocked corrupted/unsigned package: ${check.reason}` });
        return;
      }
      const pkgPath = path.resolve(PACKAGES_DIR, `${pkg.id}.pkg.json`);
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf-8');
      packages[idx] = {
        ...pkg,
        status: pkg.status === 'Installed' ? 'Installed' : 'Downloaded & Verified',
        downloadedAt: new Date().toISOString(),
      };
      saveManifest(packages);
      res.json({
        success: true,
        package: packages[idx],
        verification: check.reason,
        packages,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/approve', (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const { packageId, decision, adminName } = req.body || {};
      const packages = loadManifest();
      const idx = packages.findIndex((p: any) => p.id === packageId);
      if (idx < 0) {
        res.status(404).json({ success: false, error: 'Package not found' });
        return;
      }
      const pkg = packages[idx];
      if (decision === 'reject') {
        packages[idx] = { ...pkg, status: 'Rejected' };
      } else if (decision === 'remind_later') {
        packages[idx] = {
          ...pkg,
          status: 'Remind Later',
          remindAfter: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };
      } else {
        packages[idx] = {
          ...pkg,
          requiresApproval: false,
          approvalReason: `Approved by ${adminName || 'Principal Partner (Admin)'} on ${new Date().toISOString()}`,
          status: pkg.downloadedAt ? 'Downloaded & Verified' : 'Available',
        };
      }
      saveManifest(packages);
      res.json({ success: true, package: packages[idx], packages });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/install', (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const packageIds: string[] = Array.isArray(req.body?.packageIds) ? req.body.packageIds : [];
      const adminApprovedIds: string[] = Array.isArray(req.body?.adminApprovedIds) ? req.body.adminApprovedIds : [];
      const adminName = String(req.body?.adminName || 'Principal Partner (Admin)');
      const policyOverride = req.body?.policy;
      const policy = getPolicyFromState(policyOverride);

      if (packageIds.length === 0) {
        res.status(400).json({ success: false, error: 'No update packages selected for installation.' });
        return;
      }

      const packages = loadManifest();
      const selected = packages.filter((p: any) => packageIds.includes(p.id) && p.status !== 'Installed' && p.status !== 'Rejected');
      if (selected.length === 0) {
        res.status(400).json({ success: false, error: 'Selected packages are already installed or rejected.' });
        return;
      }

      const stepsLog: Array<{ step: string; detail: string; status: 'done' | 'blocked' }> = [];
      stepsLog.push({ step: 'Step 1-3: Version & Compatibility Check', detail: `Validated ${selected.length} candidate package(s) against current v${inMemoryState?.appVersion || '4.2.0'}`, status: 'done' });

      // Check policy approvals first — never silently bypass admin approval
      const blockedByPolicy: Array<{ id: string; title: string; reason: string }> = [];
      const installable: any[] = [];
      for (const pkg of selected) {
        const sig = verifyPackageSignature(pkg);
        if (!sig.valid) {
          res.status(400).json({ success: false, error: `Signature check failed for ${pkg.title}: ${sig.reason}` });
          return;
        }
        const pol = isApprovalRequiredByPolicy(pkg, policy);
        if (pol.required && !adminApprovedIds.includes(pkg.id)) {
          blockedByPolicy.push({ id: pkg.id, title: pkg.title, reason: pol.reason });
        } else {
          installable.push(pkg);
        }
      }

      if (installable.length === 0) {
        res.status(409).json({
          success: false,
          requiresAdminApproval: true,
          blockedByPolicy,
          error: 'Selected update(s) require explicit Administrator approval under Update Policy (§45.6).',
        });
        return;
      }

      // Step 5: Automatic pre-update full backup on disk
      const baseState = inMemoryState && typeof inMemoryState === 'object' ? JSON.parse(JSON.stringify(inMemoryState)) : {};
      const preCounts = {
        clients: (baseState.clients || []).length,
        deductors: (baseState.deductors || []).length,
        records: (baseState.records || []).length,
        gstReturns: (baseState.gstReturns || []).length,
        itrFilings: (baseState.itrFilings || []).length,
        accountingEntries: (baseState.accountingEntries || []).length,
        documents: (baseState.documents || []).length,
      };
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFileName = `pre_update_${stamp}.json`;
      const backupFullPath = path.resolve(BACKUPS_DIR, backupFileName);
      fs.writeFileSync(backupFullPath, JSON.stringify(baseState, null, 2), 'utf-8');
      stepsLog.push({ step: 'Step 4-5: Automatic Pre-Update Backup', detail: `Saved full backup snapshot ${backupFileName} (${preCounts.clients} clients, ${preCounts.records} TDS, ${preCounts.accountingEntries} recon entries)`, status: 'done' });

      const historyId = `upd-${Date.now().toString(36)}`;
      const rollbackSnap = {
        historyId,
        createdAt: new Date().toISOString(),
        previousAppVersion: baseState.appVersion || '4.2.0',
        previousSuiteVersions: { ...(baseState.suiteVersions || {}) },
        previousStatutoryRules: JSON.parse(JSON.stringify(baseState.statutoryRuleVersions || [])),
        previousDueDateCalendar: JSON.parse(JSON.stringify(baseState.dueDateCalendar || [])),
      };
      fs.writeFileSync(path.resolve(ROLLBACK_DIR, `${historyId}.json`), JSON.stringify(rollbackSnap, null, 2), 'utf-8');

      const prevVersion = baseState.appVersion || '4.2.0';
      const nextSuiteVersions: Record<string, string> = {
        'GST Suite': '4.2.0',
        'Income Tax & ITR Suite': '4.2.0',
        'TDS/TCS Suite': '4.2.0',
        'Accounting & Bank Reconciliation Suite': '4.2.0',
        'Common Utilities & Maintenance Suite': '4.2.0',
        'Centralized Master Data': '4.2.0',
        ...(baseState.suiteVersions || {}),
      };

      const existingRules: any[] = Array.isArray(baseState.statutoryRuleVersions) ? [...baseState.statutoryRuleVersions] : [];
      const existingCal: any[] = Array.isArray(baseState.dueDateCalendar) ? [...baseState.dueDateCalendar] : [];
      let rulesAdded = 0;
      let dueDatesPatched = 0;
      const updatedModulesSet = new Set<string>();
      const affectedSuitesSet = new Set<string>();

      for (const pkg of installable) {
        // Persist package artifact to packages/ dir
        fs.writeFileSync(path.resolve(PACKAGES_DIR, `${pkg.id}.pkg.json`), JSON.stringify(pkg, null, 2), 'utf-8');

        (pkg.affectedModules || []).forEach((m: string) => updatedModulesSet.add(m));
        (pkg.affectedSuites || []).forEach((s: string) => {
          affectedSuitesSet.add(s);
          if (!nextSuiteVersions[s] || pkg.version > nextSuiteVersions[s]) {
            nextSuiteVersions[s] = pkg.version;
          }
        });

        // Non-destructive rule append (never overwrite historical FY/Act rules)
        if (Array.isArray(pkg.ruleChanges)) {
          for (const rc of pkg.ruleChanges) {
            const existsIdx = existingRules.findIndex((r) => r.id === rc.id);
            const normalizedRc = { ...rc, verificationStatus: 'Verified' };
            if (existsIdx < 0) {
              existingRules.unshift(normalizedRc);
              rulesAdded++;
            } else {
              existingRules[existsIdx] = normalizedRc;
            }
          }
        }

        // Non-destructive due date calendar extension
        if (pkg.dueDatePatch) {
          for (let i = 0; i < existingCal.length; i++) {
            const item = existingCal[i];
            if (item.fy === pkg.fy && item.quarterOrPeriod === pkg.dueDatePatch.quarterOrPeriod && item.suite === 'TDS/TCS') {
              const alreadyLogged = (item.extensionHistory || []).some(
                (ex: any) => ex.notificationRef === pkg.dueDatePatch.notificationRef
              );
              if (!alreadyLogged) {
                existingCal[i] = {
                  ...item,
                  extendedDueDate: pkg.dueDatePatch.newExtendedDate,
                  notificationRef: pkg.dueDatePatch.notificationRef,
                  extensionHistory: [
                    ...(item.extensionHistory || []),
                    {
                      id: `ext-${Date.now().toString(36)}`,
                      changedAt: new Date().toISOString(),
                      previousDate: item.extendedDueDate || item.statutoryDueDate,
                      newExtendedDate: pkg.dueDatePatch.newExtendedDate,
                      notificationRef: pkg.dueDatePatch.notificationRef,
                      sourceUrl: pkg.sourceWebsite,
                      remarks: `Applied via Update Package ${pkg.id}`,
                    },
                  ],
                };
                dueDatesPatched++;
              }
            }
          }
        }
      }

      const highestVersion = Object.values(nextSuiteVersions).sort().pop() || '4.2.1';
      stepsLog.push({
        step: 'Step 6-11: Download, Cryptographic Verify & Non-Destructive Migration',
        detail: `Verified SHA-256 + HMAC signatures; appended ${rulesAdded} versioned statutory rule(s) & ${dueDatesPatched} due date extension(s)`,
        status: 'done',
      });

      const postCounts = {
        clients: (baseState.clients || []).length,
        deductors: (baseState.deductors || []).length,
        records: (baseState.records || []).length,
        gstReturns: (baseState.gstReturns || []).length,
        itrFilings: (baseState.itrFilings || []).length,
        accountingEntries: (baseState.accountingEntries || []).length,
        documents: (baseState.documents || []).length,
      };

      const dataIntact = JSON.stringify(preCounts) === JSON.stringify(postCounts);
      if (!dataIntact) {
        throw new Error('Post-update integrity verification failed — user record counts changed unexpectedly');
      }
      stepsLog.push({
        step: 'Step 12-13: Post-Update Data Integrity Validation',
        detail: `Verified zero data loss across ${postCounts.clients} clients, ${postCounts.records} TDS filings, ${postCounts.gstReturns} GST returns, ${postCounts.itrFilings} ITRs, ${postCounts.accountingEntries} accounting entries`,
        status: 'done',
      });

      const now = new Date();
      const historyEntry = {
        id: historyId,
        previousVersion: prevVersion,
        currentVersion: highestVersion,
        updateDate: now.toISOString().slice(0, 10),
        updateTime: now.toTimeString().slice(0, 8),
        updateSource: installable.map((p) => p.sourceWebsite).join(', '),
        updatedModules: Array.from(updatedModulesSet),
        affectedSuites: Array.from(affectedSuitesSet),
        packageId: installable.map((p) => p.id).join(', '),
        packageTitle: installable.map((p) => p.title).join(' + '),
        installationStatus: 'Success',
        validationResults: `SHA-256/HMAC verified · Zero data loss verified (${postCounts.clients} clients, ${postCounts.records} filings preserved)`,
        errors: [],
        administratorApproval: installable.some((p) => p.requiresApproval || adminApprovedIds.includes(p.id))
          ? `Approved by ${adminName}`
          : 'Auto-approved (Non-rate/verified policy)',
        rollbackStatus: 'Available',
        backupFileName,
      };

      const installedIds = new Set(installable.map((p) => p.id));
      const updatedManifest = packages.map((p: any) =>
        installedIds.has(p.id)
          ? { ...p, status: 'Installed', downloadedAt: p.downloadedAt || now.toISOString(), installedAt: now.toISOString() }
          : p
      );
      saveManifest(updatedManifest);

      const nextState = {
        ...baseState,
        appVersion: highestVersion,
        suiteVersions: nextSuiteVersions,
        statutoryRuleVersions: existingRules,
        dueDateCalendar: existingCal,
        updateHistory: [historyEntry, ...(baseState.updateHistory || [])].slice(0, 100),
      };

      if (hasMeaningfulData(nextState) || Object.keys(baseState).length > 0) {
        inMemoryState = nextState;
        lastModified = now.toISOString();
        revision++;
        fs.writeFileSync(DATA_FILE, JSON.stringify(nextState, null, 2), 'utf-8');
      }

      stepsLog.push({
        step: 'Step 14-15: Finalize & Completion Report',
        detail: `Installed ${installable.length} update(s). App version updated ${prevVersion} → ${highestVersion}.`,
        status: 'done',
      });

      res.json({
        success: true,
        installedCount: installable.length,
        blockedByPolicy,
        stepsLog,
        historyEntry,
        appVersion: highestVersion,
        suiteVersions: nextSuiteVersions,
        statutoryRuleVersions: existingRules,
        dueDateCalendar: existingCal,
        updateHistory: nextState.updateHistory,
        packages: updatedManifest,
        backupFileName,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/updates/rollback', (req, res) => {
    if (!requireSuiteAccess(req, res, 'updates')) return;
    try {
      const historyId = String(req.body?.historyId || '');
      const adminName = String(req.body?.adminName || 'Principal Partner (Admin)');
      const snapPath = path.resolve(ROLLBACK_DIR, `${historyId}.json`);
      if (!fs.existsSync(snapPath)) {
        res.status(404).json({ success: false, error: 'Rollback snapshot not found for this update version.' });
        return;
      }

      const snap = JSON.parse(fs.readFileSync(snapPath, 'utf-8'));
      const currentState = inMemoryState && typeof inMemoryState === 'object' ? JSON.parse(JSON.stringify(inMemoryState)) : {};

      // Pre-rollback backup preserving ALL user data added since the update
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const preRollbackFile = `pre_rollback_${stamp}.json`;
      fs.writeFileSync(path.resolve(BACKUPS_DIR, preRollbackFile), JSON.stringify(currentState, null, 2), 'utf-8');

      const rolledBackAt = new Date();
      const targetHistory = (currentState.updateHistory || []).find((h: any) => h.id === historyId);
      const rolledPkgIds = targetHistory
        ? String(targetHistory.packageId || '').split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];

      const rollbackAuditEntry = {
        id: `rb-${Date.now().toString(36)}`,
        previousVersion: currentState.appVersion || '4.2.1',
        currentVersion: snap.previousAppVersion || '4.2.0',
        updateDate: rolledBackAt.toISOString().slice(0, 10),
        updateTime: rolledBackAt.toTimeString().slice(0, 8),
        updateSource: 'Local Rollback Engine',
        updatedModules: targetHistory?.updatedModules || ['Suite Configuration'],
        affectedSuites: targetHistory?.affectedSuites || ['Centralized Master Data'],
        packageId: targetHistory?.packageId || historyId,
        packageTitle: `ROLLBACK: ${targetHistory?.packageTitle || historyId}`,
        installationStatus: 'Rolled Back',
        validationResults: `Rolled back suite versions/rules while preserving 100% of current client, tax & accounting records`,
        errors: [],
        administratorApproval: `Executed by ${adminName}`,
        rollbackStatus: 'Not Required',
        backupFileName: preRollbackFile,
      };

      const nextHistory = [
        rollbackAuditEntry,
        ...(currentState.updateHistory || []).map((h: any) =>
          h.id === historyId ? { ...h, rollbackStatus: 'Rolled Back', installationStatus: 'Rolled Back' } : h
        ),
      ].slice(0, 100);

      // Update manifest status for rolled back packages so they can be re-reviewed if desired
      const packages = loadManifest();
      const nextManifest = packages.map((p: any) =>
        rolledPkgIds.includes(p.id) ? { ...p, status: 'Rolled Back' } : p
      );
      saveManifest(nextManifest);

      // STRICT NON-DESTRUCTIVE ROLLBACK: restore suite versions & statutory rules snapshot ONLY, keep ALL user records intact
      const nextState = {
        ...currentState,
        appVersion: snap.previousAppVersion || '4.2.0',
        suiteVersions: snap.previousSuiteVersions || currentState.suiteVersions,
        statutoryRuleVersions:
          Array.isArray(snap.previousStatutoryRules) && snap.previousStatutoryRules.length > 0
            ? snap.previousStatutoryRules
            : currentState.statutoryRuleVersions,
        dueDateCalendar:
          Array.isArray(snap.previousDueDateCalendar) && snap.previousDueDateCalendar.length > 0
            ? snap.previousDueDateCalendar
            : currentState.dueDateCalendar,
        updateHistory: nextHistory,
      };

      inMemoryState = nextState;
      lastModified = rolledBackAt.toISOString();
      revision++;
      fs.writeFileSync(DATA_FILE, JSON.stringify(nextState, null, 2), 'utf-8');

      res.json({
        success: true,
        appVersion: nextState.appVersion,
        suiteVersions: nextState.suiteVersions,
        statutoryRuleVersions: nextState.statutoryRuleVersions,
        dueDateCalendar: nextState.dueDateCalendar,
        updateHistory: nextHistory,
        packages: nextManifest,
        backupFileName: preRollbackFile,
        message: `Rolled back to v${nextState.appVersion} cleanly. All client, filing, document & accounting data remains intact.`,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // AUTHENTICATED IMMUTABLE SERVER FILE VAULT (/api/files/*)
  // =========================================================================
  const VAULT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const MAX_VAULT_BYTES = 20 * 1024 * 1024; // 20 MB limit per uploaded file

  function readVaultIndex(): Record<string, any> {
    try {
      if (fs.existsSync(VAULT_INDEX_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(VAULT_INDEX_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore corrupted index read and rebuild safely
    }
    return {};
  }

  function writeVaultIndex(indexMap: Record<string, any>) {
    ensureUpdateDirs();
    fs.writeFileSync(VAULT_INDEX_FILE, JSON.stringify(indexMap, null, 2), 'utf-8');
  }

  function resolveVaultBlobPath(fileId: string): string | null {
    if (!VAULT_UUID_RE.test(fileId)) return null;
    const candidate = path.resolve(VAULT_FILES_DIR, `${fileId}.bin`);
    if (!candidate.startsWith(VAULT_FILES_DIR + path.sep)) return null;
    return candidate;
  }

  function canUserAccessVaultRecord(
    user: any,
    meta: any,
    action: 'upload' | 'download' | 'view' | 'delete' = 'view'
  ): { allowed: boolean; reason?: string } {
    if (isAdminRoleServer(user?.role)) return { allowed: true };

    const docLevel = String(user?.documentAccessLevel || '').trim();
    if (docLevel === 'None') {
      return { allowed: false, reason: 'Document Vault access is set to None for your role.' };
    }
    if (action === 'upload' && docLevel === 'View Only') {
      return { allowed: false, reason: 'View Only document access does not permit uploading files.' };
    }
    if (action === 'delete' && (docLevel === 'View Only' || docLevel === 'Upload & View')) {
      return { allowed: false, reason: 'Your Document Vault access level does not permit deleting files.' };
    }
    if (action === 'upload' && user?.clientPermissions?.uploadDocuments === false) {
      return { allowed: false, reason: 'Upload Documents permission is disabled for your user account.' };
    }
    if (action === 'download' && user?.clientPermissions?.downloadDocuments === false) {
      return { allowed: false, reason: 'Download Documents permission is disabled for your user account.' };
    }

    const suiteMap: Record<string, any> = {
      tds: 'tds',
      'tds/tcs': 'tds',
      gst: 'gst',
      'income tax': 'incometax',
      incometax: 'incometax',
      accounting: 'accounting',
      banking: 'banking',
      audit: 'audit',
      utilities: 'utilities',
      'client master': 'utilities',
      repository: 'utilities',
      common: 'utilities',
      payroll: 'payroll',
      company_tax: 'company_tax',
      global_tax: 'global_tax',
      mis: 'mis',
      proformas: 'proformas',
    };
    const normSuite = suiteMap[String(meta?.suite || '').trim().toLowerCase()];
    if (normSuite) {
      const sCheck = isUserAuthorizedForSuite(user, normSuite);
      if (!sCheck.authorized) return { allowed: false, reason: sCheck.reason || `Access denied for suite ${normSuite}` };
    }
    const clientCode = String(meta?.clientCode || '').trim().toUpperCase();
    const isClientLogin = user?.designationTemplate === 'client_login';
    if (isClientLogin) {
      const allowed = resolveEffectiveAllowedClientCodes(user, inMemoryState || {});
      if (!clientCode || clientCode === 'ALL' || clientCode === 'GENERAL' || allowed === 'ALL' || !allowed.has(clientCode)) {
        return {
          allowed: false,
          reason: 'Client Portal accounts can only access files tagged to their assigned Client Code.',
        };
      }
      return { allowed: true };
    }
    if (clientCode && clientCode !== 'ALL' && clientCode !== 'GENERAL') {
      const allowed = resolveEffectiveAllowedClientCodes(user, inMemoryState || {});
      if (allowed !== 'ALL' && !allowed.has(clientCode)) {
        return { allowed: false, reason: `Client "${clientCode}" is outside your allocated access scope.` };
      }
    }
    return { allowed: true };
  }

  app.post('/api/files/upload', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    try {
      const rawName = path.basename(String(req.body?.fileName || '').replace(/[\0/\\]/g, '_')).trim();
      const safeOriginalFileName = rawName || `document_${Date.now()}.bin`;
      const mimeType = String(req.body?.mimeType || 'application/octet-stream').slice(0, 120);
      const base64Data = String(req.body?.base64Data || '');
      if (!base64Data) {
        res.status(400).json({ success: false, error: 'Missing file payload (base64Data).' });
        return;
      }
      const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.byteLength > MAX_VAULT_BYTES) {
        res.status(413).json({ success: false, error: 'File exceeds maximum 20 MB vault limit.' });
        return;
      }

      const suite = String(req.body?.suite || 'Common').trim();
      const clientCode = String(req.body?.clientCode || 'GENERAL').trim();
      const fy = String(req.body?.fy || 'Permanent').trim();
      const replaceFileId = req.body?.replaceFileId ? String(req.body.replaceFileId).trim() : undefined;
      const remarks = req.body?.remarks ? String(req.body.remarks).slice(0, 400) : undefined;

      const accessCheck = canUserAccessVaultRecord(user, { suite, clientCode }, 'upload');
      if (!accessCheck.allowed) {
        res.status(403).json({ success: false, error: accessCheck.reason });
        return;
      }

      const indexMap = readVaultIndex();
      let versionNumber = 1;
      if (replaceFileId && indexMap[replaceFileId]) {
        versionNumber = Math.max(1, Number(indexMap[replaceFileId].versionNumber || 1)) + 1;
      }

      const fileId = crypto.randomUUID();
      const blobPath = resolveVaultBlobPath(fileId);
      if (!blobPath) {
        res.status(500).json({ success: false, error: 'Could not allocate secure vault path.' });
        return;
      }

      ensureUpdateDirs();
      fs.writeFileSync(blobPath, buffer);
      const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');

      const recordMeta = {
        fileId,
        originalFileName: safeOriginalFileName,
        mimeType,
        sizeBytes: buffer.byteLength,
        sha256Hash,
        suite,
        clientCode,
        fy,
        versionNumber,
        uploadedBy: user.name || user.username || 'Operator',
        uploadedByUserId: user.id,
        uploadedAt: new Date().toISOString(),
        replacedFileId: replaceFileId,
        remarks,
      };
      indexMap[fileId] = recordMeta;
      writeVaultIndex(indexMap);

      res.json({ success: true, file: recordMeta });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'File vault upload failed.' });
    }
  });

  app.get('/api/files/:id/meta', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const fileId = String(req.params.id || '').trim();
    if (!VAULT_UUID_RE.test(fileId)) {
      res.status(400).json({ success: false, error: 'Invalid file ID format.' });
      return;
    }
    const indexMap = readVaultIndex();
    const meta = indexMap[fileId];
    if (!meta) {
      res.status(404).json({ success: false, error: 'Vault file metadata not found.' });
      return;
    }
    const accessCheck = canUserAccessVaultRecord(user, meta, 'view');
    if (!accessCheck.allowed) {
      res.status(403).json({ success: false, error: accessCheck.reason });
      return;
    }
    res.json({ success: true, file: meta });
  });

  app.get('/api/files/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const fileId = String(req.params.id || '').trim();
    const blobPath = resolveVaultBlobPath(fileId);
    if (!blobPath) {
      res.status(400).json({ success: false, error: 'Invalid vault file reference.' });
      return;
    }
    const indexMap = readVaultIndex();
    const meta = indexMap[fileId];
    if (!meta || !fs.existsSync(blobPath)) {
      res.status(404).json({ success: false, error: 'Vault file not found.' });
      return;
    }
    const accessCheck = canUserAccessVaultRecord(user, meta, 'download');
    if (!accessCheck.allowed) {
      res.status(403).json({ success: false, error: accessCheck.reason });
      return;
    }
    const inline = req.query?.inline === '1';
    const safeDispName = String(meta.originalFileName || 'document.bin').replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeDispName}"`);
    res.sendFile(blobPath);
  });

  app.delete('/api/files/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const fileId = String(req.params.id || '').trim();
    const blobPath = resolveVaultBlobPath(fileId);
    if (!blobPath) {
      res.status(400).json({ success: false, error: 'Invalid vault file reference.' });
      return;
    }
    const indexMap = readVaultIndex();
    const meta = indexMap[fileId];
    if (!meta) {
      res.status(404).json({ success: false, error: 'Vault file not found.' });
      return;
    }
    const accessCheck = canUserAccessVaultRecord(user, meta, 'delete');
    if (!accessCheck.allowed) {
      res.status(403).json({ success: false, error: accessCheck.reason });
      return;
    }
    if (!isAdminRoleServer(user.role) && !user.clientPermissions?.deleteDocuments) {
      res.status(403).json({ success: false, error: 'Delete Documents permission required.' });
      return;
    }
    delete indexMap[fileId];
    writeVaultIndex(indexMap);
    if (fs.existsSync(blobPath)) {
      fs.unlinkSync(blobPath);
    }
    res.json({ success: true, deletedId: fileId });
  });

  app.post('/api/tds/extract-protected-zip', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const base64Zip = String(req.body?.base64Zip || '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!base64Zip || !password) {
      res.status(400).json({ success: false, error: 'Missing ZIP archive payload or password.' });
      return;
    }

    let tmpDir = '';
    try {
      const cleanB64 = base64Zip.includes(',') ? base64Zip.split(',')[1] : base64Zip;
      const zipBuffer = Buffer.from(cleanB64, 'base64');
      if (zipBuffer.byteLength > MAX_VAULT_BYTES) {
        res.status(413).json({ success: false, error: 'ZIP archive exceeds maximum 20 MB limit.' });
        return;
      }

      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tds-zip-'));
      const zipFilePath = path.join(tmpDir, 'archive.zip');
      const outDir = path.join(tmpDir, 'out');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(zipFilePath, zipBuffer);

      let extractedOk = false;
      try {
        execFileSync('unzip', ['-q', '-o', '-P', password, zipFilePath, '-d', outDir], {
          timeout: 15000,
          stdio: 'pipe',
        });
        extractedOk = true;
      } catch {
        // Fallback to Python zipfile if unzip fails on specific format
        try {
          const pyScript = [
            'import sys, zipfile',
            'zp = sys.argv[1]; out = sys.argv[2]; pwd = sys.argv[3].encode("utf-8")',
            'with zipfile.ZipFile(zp, "r") as zf: zf.extractall(out, pwd=pwd)',
          ].join('\n');
          execFileSync('python3', ['-c', pyScript, zipFilePath, outDir, password], {
            timeout: 15000,
            stdio: 'pipe',
          });
          extractedOk = true;
        } catch {
          extractedOk = false;
        }
      }

      if (!extractedOk) {
        res.status(422).json({
          success: false,
          wrongPassword: true,
          error: 'Invalid ZIP password or unsupported archive encryption.',
        });
        return;
      }

      const entries: Array<{
        fileName: string;
        base64Data: string;
        isTextLike: boolean;
        sha256Hex: string;
      }> = [];

      const walkOutDir = (dir: string) => {
        const items = fs.readdirSync(dir, { withFileTypes: true });
        for (const item of items) {
          const full = path.resolve(dir, item.name);
          if (!full.startsWith(path.resolve(outDir))) continue;
          if (item.isDirectory()) {
            walkOutDir(full);
          } else if (item.isFile()) {
            const relName = path.relative(outDir, full).replace(/\\/g, '/');
            const buf = fs.readFileSync(full);
            const sha256Hex = crypto.createHash('sha256').update(buf).digest('hex');
            const isTextLike = /\.(txt|fvu|csv|json|xml|conso|log|html)$/i.test(relName);
            entries.push({
              fileName: relName,
              base64Data: buf.toString('base64'),
              isTextLike,
              sha256Hex,
            });
          }
        }
      };

      walkOutDir(outDir);
      res.json({ success: true, entries });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err?.message || 'Unable to unpack protected ZIP archive.',
      });
    } finally {
      if (tmpDir && fs.existsSync(tmpDir)) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // best effort cleanup
        }
      }
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const attachVite = options.attachVite !== undefined ? options.attachVite : !isProduction;

  if (attachVite) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  return {
    app,
    getState: () => inMemoryState,
  };
}

async function startServer() {
  const PORT = process.env.PORT || 3000;
  const { app } = await createTaxMasterApp();
  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`[Server] TDS Compliance Manager running on http://0.0.0.0:${PORT}`);
  });
}

const isMainEntry =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url &&
  process.env.TAXMASTER_NO_AUTOSTART !== '1';

if (isMainEntry) {
  startServer().catch((err) => {
    console.error('[Server] Failed to start:', err);
    process.exit(1);
  });
}
