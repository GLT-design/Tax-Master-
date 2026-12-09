import type express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  createEmptySuiteAccess,
  isUserAccountLoginAllowed,
} from '../src/utils/accessGovernanceEngine';
import type { EmailOfficeStore } from './emailOfficeStore';

export interface ErpIntegrationDeps {
  dataDir: string;
  emailStore?: EmailOfficeStore;
  requireAuth: (req: express.Request, res: express.Response) => any | null;
  requireSuiteAccess: (
    req: express.Request,
    res: express.Response,
    suiteId: 'gst' | 'incometax' | 'tds' | 'accounting' | 'banking' | 'utilities' | 'updates' | 'payroll'
  ) => any | null;
  getServerUsers: () => any[];
  sanitizeUser: (u: any) => any;
  getAuthorizedSuitesForUser: (u: any) => string[];
  createSessionToken: (user: any, req?: express.Request) => { token: string; exp: number; sessionId: string };
  setSessionCookie: (req: express.Request, res: express.Response, token: string) => void;
  getState: () => any;
  mutateState: (updater: (prev: any) => any) => void;
}

interface ErpServerVault {
  microsoft?: {
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
    userEmail?: string;
    displayName?: string;
    tenantId?: string;
    accountType?: 'Personal' | 'Microsoft 365 Business' | 'Entra ID';
    scopes?: string[];
  };
  zoho?: {
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
    apiDomain?: string;
    accountsUrl?: string;
    organizationId?: string;
  };
  tallyAgent?: {
    pairingTokenHash?: string;
    agentId?: string;
    companyName?: string;
    lastHeartbeatAt?: string;
    agentVersion?: string;
    queuedExports: Array<{
      id: string;
      clientCode: string;
      fy: string;
      xmlPayload: string;
      createdAt: string;
      createdBy: string;
    }>;
  };
  sap?: Record<
    string,
    {
      product: 'SAP Business One' | 'SAP S/4HANA';
      endpointUrl: string;
      companyDbOrClient: string;
      systemId: string;
      username: string;
      secret: string;
      allowTunnel?: boolean;
      updatedAt: string;
    }
  >;
  processedWebhookKeys?: string[];
}

function isSafeHttpsEndpoint(rawUrl: string, allowLocalHttpAgent = false): { ok: boolean; reason?: string; normalized?: string } {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && !(allowLocalHttpAgent && u.protocol === 'http:')) {
      return { ok: false, reason: 'Endpoint must use HTTPS protocol.' };
    }
    const host = u.hostname.toLowerCase();
    // Block cloud metadata & loopback/link-local unless explicit agent
    if (
      host === '169.254.169.254' ||
      host.startsWith('169.254.') ||
      host === 'metadata.google.internal' ||
      (!allowLocalHttpAgent && (host === 'localhost' || host === '127.0.0.1' || host === '::1'))
    ) {
      return { ok: false, reason: 'Blocked unsafe internal or metadata hostname.' };
    }
    return { ok: true, normalized: u.toString().replace(/\/+$/, '') };
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
}

export function registerErpIntegrationRoutes(app: express.Express, deps: ErpIntegrationDeps) {
  const VAULT_FILE = path.resolve(deps.dataDir, 'erp_vault.json');

  function loadVault(): ErpServerVault {
    try {
      if (fs.existsSync(VAULT_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted vault and start clean
    }
    return { tallyAgent: { queuedExports: [] }, sap: {}, processedWebhookKeys: [] };
  }

  function saveVault(vault: ErpServerVault) {
    if (!fs.existsSync(deps.dataDir)) {
      fs.mkdirSync(deps.dataDir, { recursive: true });
    }
    fs.writeFileSync(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf-8');
  }

  function getBaseUrl(req: express.Request): string {
    if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
      return process.env.APP_URL.replace(/\/+$/, '');
    }
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
    return `${proto}://${host}`.replace(/\/+$/, '');
  }

  function appendConnectorLog(entry: {
    connectorType: string;
    action: string;
    clientCode?: string;
    fy?: string;
    recordsCount: number;
    status: 'Success' | 'Warning' | 'Failed';
    message: string;
    actor: string;
  }) {
    deps.mutateState((prev) => {
      const logs = Array.isArray(prev?.connectorActivityLogs) ? prev.connectorActivityLogs : [];
      return {
        ...prev,
        connectorActivityLogs: [
          {
            id: `clog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            ...entry,
          },
          ...logs,
        ].slice(0, 200),
      };
    });
  }

  /* =========================================================================
   * 1. MICROSOFT ACCOUNT LOGIN EXCHANGE (FIREBASE POPUP -> SERVER SESSION)
   *    Strict RBAC safety: never auto-elevate unknown Microsoft users to Admin
   * ========================================================================= */
  app.post('/api/auth/firebase-microsoft', async (req, res) => {

    const email = String(req.body?.email || '').trim().toLowerCase();
    const displayName = String(req.body?.displayName || '').trim();
    const firebaseUid = String(req.body?.uid || '').trim();
    const emailVerified = Boolean(req.body?.emailVerified);
    const tenantId = String(req.body?.tenantId || '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !firebaseUid || !emailVerified) {
      res.status(400).json({
        success: false,
        error: 'Verified Microsoft email and UID are required for workspace sign-in.',
      });
      return;
    }

    const users = deps.getServerUsers();
    let matched = users.find((u) => String(u.email || '').toLowerCase() === email);

    if (matched) {
      const loginGate = isUserAccountLoginAllowed(matched);
      if (!loginGate.allowed) {
        res.status(403).json({
          success: false,
          error: loginGate.reason || 'Matched operator account is not active. Contact Practice Administrator.',
        });
        return;
      }
    } else {
      const oauthSalt = crypto.randomBytes(16).toString('hex');
      const oauthRandomSecret = crypto.randomBytes(32).toString('hex');
      const oauthHash = `scrypt$${oauthSalt}$${crypto.scryptSync(oauthRandomSecret, oauthSalt, 64).toString('hex')}`;
      const newId = `usr-ms-${crypto.createHash('sha256').update(firebaseUid).digest('hex').slice(0, 10)}`;
      const newUser = {
        id: newId,
        name: displayName || email.split('@')[0],
        username: email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, ''),
        email,
        password: oauthHash,
        role: 'Articles' as const,
        roleCategory: 'Articles' as const,
        accountStatus: 'Pending Setup' as const,
        active: false,
        canLogin: false,
        authVersion: 1,
        permissionDuration: 'Permanent' as const,
        lockTimeoutMinutes: 20,
        authProvider: 'Microsoft' as const,
        suiteAccess: createEmptySuiteAccess(),
        allowedClientCodes: [] as string[],
        clientAllocation: {
          mode: 'selected' as const,
          clientCodes: [] as string[],
          clientGroupIds: [] as string[],
          departments: [] as string[],
          includeNewClientsInScope: false,
        },
        dashboardConfigId: `dcfg-${newId}`,
        dashboardConfigVersion: 1,
        lastLoginAt: '',
        createdAt: new Date().toISOString(),
      };
      deps.mutateState((prev) => ({
        ...prev,
        appUsers: [...(Array.isArray(prev?.appUsers) ? prev.appUsers : []), newUser],
      }));
      res.status(403).json({
        success: false,
        code: 'PENDING_ADMIN_SETUP',
        error: 'Operator profile registered in Pending Setup with zero suites. Ask Administrator to allocate suites, clients, and activate access.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const { token, exp, sessionId } = deps.createSessionToken(matched, req);
    deps.mutateState((prev) => {
      const m365 = prev?.microsoft365State || {
        accountConnected: true,
        grantedScopes: ['User.Read', 'Files.ReadWrite'],
        oneDriveRootFolder: '/TaxMasterPro',
        files: [],
        outlookLogs: [],
      };
      return {
        ...prev,
        microsoft365State: {
          ...m365,
          accountConnected: true,
          accountType: tenantId ? 'Entra ID' : 'Microsoft 365 Business',
          userEmail: email,
          displayName: displayName || matched.name,
          tenantId: tenantId || m365.tenantId,
        },
        authLoginEvents: [
          {
            id: `evt-${Date.now().toString(36)}`,
            userId: matched.id,
            username: matched.username,
            userName: matched.name,
            role: matched.roleCategory || matched.role,
            eventType: 'Login',
            timestamp: nowIso,
            ipAddress: String(req.ip || 'microsoft-oauth'),
            userAgent: 'Microsoft 365 Popup Auth',
            sessionId,
          },
          ...(Array.isArray(prev?.authLoginEvents) ? prev.authLoginEvents : []),
        ].slice(0, 500),
      };
    });

    deps.setSessionCookie(req, res, token);
    res.json({
      success: true,
      sessionToken: token,
      sessionId,
      expiresAt: exp,
      user: deps.sanitizeUser(matched),
      authorizedSuites: deps.getAuthorizedSuitesForUser(matched),
    });
  });

  /* =========================================================================
   * 2. MICROSOFT 365 / GRAPH OAUTH 2.0, ONEDRIVE, SHAREPOINT & OUTLOOK
   * ========================================================================= */
  const OAUTH_STATES = new Map<string, { provider: 'microsoft' | 'zoho'; createdAt: number; userId: string }>();

  app.get('/api/oauth/microsoft/url', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    const baseUrl = getBaseUrl(req);
    const redirectUri = `${baseUrl}/auth/microsoft/callback`;
    const sharedRedirectUri =
      'https://ais-pre-zrdyfngsntvqz4hi5lq35v-990743995940.asia-southeast1.run.app/auth/microsoft/callback';
    const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
    const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
    const tenantId = process.env.MICROSOFT_TENANT_ID?.trim() || 'common';
    if (!clientId || !clientSecret) {
      res.json({
        success: false,
        configured: false,
        redirectUri,
        sharedRedirectUri,
        requiredEnvVars: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID'],
        error:
          'Microsoft Graph OAuth credentials (MICROSOFT_CLIENT_ID & MICROSOFT_CLIENT_SECRET) are not configured on the server yet.',
      });
      return;
    }
    const state = crypto.randomBytes(18).toString('hex');
    OAUTH_STATES.set(state, { provider: 'microsoft', createdAt: Date.now(), userId: user.id });
    const scopes = encodeURIComponent(
      'offline_access User.Read Files.ReadWrite Sites.ReadWrite.All Mail.Read Mail.ReadWrite Mail.Send'
    );
    const url = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize?client_id=${encodeURIComponent(
      clientId
    )}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&response_mode=query&scope=${scopes}&state=${state}&prompt=select_account`;
    res.json({ success: true, configured: true, url, redirectUri, sharedRedirectUri });
  });

  app.get(['/auth/microsoft/callback', '/auth/microsoft/callback/'], async (req, res) => {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const errDesc = String(req.query.error_description || req.query.error || '');

    const renderPopupClose = (payload: Record<string, any>) => {
      const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!doctype html><html><body><script>
        try { if (window.opener) { window.opener.postMessage(${safeJson}, '*'); } } catch(e) {}
        window.close();
      </script><p>Microsoft authentication completed. You may close this window.</p></body></html>`);
    };

    if (errDesc) {
      renderPopupClose({ type: 'TAXMASTER_OAUTH_RESULT', provider: 'microsoft', success: false, error: errDesc });
      return;
    }

    const stMeta = OAUTH_STATES.get(state);
    if (!stMeta || stMeta.provider !== 'microsoft' || Date.now() - stMeta.createdAt > 15 * 60 * 1000) {
      renderPopupClose({ type: 'TAXMASTER_OAUTH_RESULT', provider: 'microsoft', success: false, error: 'Invalid or expired OAuth state.' });
      return;
    }
    OAUTH_STATES.delete(state);

    const clientId = process.env.MICROSOFT_CLIENT_ID || '';
    const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';
    const tenantId = process.env.MICROSOFT_TENANT_ID || 'common';
    const redirectUri = `${getBaseUrl(req)}/auth/microsoft/callback`;

    if (!code || !clientId || !clientSecret) {
      renderPopupClose({ type: 'TAXMASTER_OAUTH_RESULT', provider: 'microsoft', success: false, error: 'Missing Microsoft OAuth code or server secret.' });
      return;
    }

    try {
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });
      const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      const tokenJson: any = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        renderPopupClose({
          type: 'TAXMASTER_OAUTH_RESULT',
          provider: 'microsoft',
          success: false,
          error: tokenJson.error_description || 'Microsoft token exchange failed.',
        });
        return;
      }

      // Fetch /me profile from Microsoft Graph
      const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const meJson: any = meRes.ok ? await meRes.json() : {};

      const vault = loadVault();
      vault.microsoft = {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
        userEmail: meJson.mail || meJson.userPrincipalName || '',
        displayName: meJson.displayName || 'Microsoft 365 User',
        tenantId,
        accountType: tenantId === 'consumers' ? 'Personal' : 'Microsoft 365 Business',
        scopes: String(tokenJson.scope || '').split(' ').filter(Boolean),
      };
      saveVault(vault);

      deps.mutateState((prev) => ({
        ...prev,
        microsoft365State: {
          ...(prev?.microsoft365State || { oneDriveRootFolder: '/TaxMasterPro', files: [], outlookLogs: [] }),
          accountConnected: true,
          accountType: vault.microsoft?.accountType,
          userEmail: vault.microsoft?.userEmail,
          displayName: vault.microsoft?.displayName,
          tenantId,
          grantedScopes: vault.microsoft?.scopes || [],
        },
      }));
      appendConnectorLog({
        connectorType: 'microsoft_account',
        action: 'Connect',
        recordsCount: 1,
        status: 'Success',
        message: `Connected Microsoft Graph (${vault.microsoft.userEmail || vault.microsoft.displayName})`,
        actor: 'OAuth Popup',
      });

      if (deps.emailStore && meRes.ok && vault.microsoft.userEmail) {
        const msEmail = String(vault.microsoft.userEmail).toLowerCase();
        const mailboxId = `mbox-ms-${crypto.createHash('sha1').update(msEmail).digest('hex').slice(0, 10)}`;
        const nowIso = new Date().toISOString();
        const existingMbox = deps.emailStore.getMailboxById(mailboxId);
        deps.emailStore.upsertMailbox({
          id: mailboxId,
          provider: 'outlook',
          emailAddress: msEmail,
          displayName: vault.microsoft.displayName || msEmail,
          tenantId,
          accountType:
            vault.microsoft.accountType === 'Personal'
              ? 'Outlook Personal'
              : vault.microsoft.accountType || 'Microsoft 365 Business',
          status: 'Connected',
          scopes: vault.microsoft.scopes || ['Mail.Read', 'Mail.ReadWrite', 'Mail.Send'],
          connectedByUserId: stMeta.userId,
          connectedByUserName: vault.microsoft.displayName || 'Microsoft 365 Operator',
          connectedAt: existingMbox?.connectedAt || nowIso,
          lastVerifiedAt: nowIso,
          lastError: undefined,
          assignedUserIds: existingMbox?.assignedUserIds?.length
            ? existingMbox.assignedUserIds
            : [stMeta.userId],
          webhookStatus: 'Polling Fallback',
        });
        deps.emailStore.saveOutlookTokens(mailboxId, {
          accessToken: vault.microsoft.accessToken,
          refreshToken: vault.microsoft.refreshToken,
          expiresAt: vault.microsoft.expiresAt,
        });
        deps.emailStore.appendAuditLog({
          userId: stMeta.userId,
          userName: vault.microsoft.displayName || msEmail,
          userRole: 'Operator',
          provider: 'outlook',
          mailboxId,
          mailboxEmail: msEmail,
          action: 'CONNECT_OUTLOOK_MAILBOX',
          outcome: 'Success',
          detail: `Verified & connected Microsoft 365 / Outlook mailbox ${msEmail}.`,
        });
      }

      renderPopupClose({
        type: 'TAXMASTER_OAUTH_RESULT',
        provider: 'microsoft',
        success: true,
        userEmail: vault.microsoft.userEmail,
        displayName: vault.microsoft.displayName,
      });
    } catch (err: any) {
      renderPopupClose({
        type: 'TAXMASTER_OAUTH_RESULT',
        provider: 'microsoft',
        success: false,
        error: err?.message || 'Microsoft OAuth callback error.',
      });
    }
  });

  app.post('/api/integrations/microsoft/test', async (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    const vault = loadVault();
    if (!vault.microsoft?.accessToken) {
      const m365 = deps.getState()?.microsoft365State;
      res.json({
        success: Boolean(m365?.accountConnected),
        graphTokenActive: false,
        accountEmail: m365?.userEmail || null,
        message: m365?.accountConnected
          ? 'Microsoft Account connected via Firebase Auth; configure MICROSOFT_CLIENT_ID/SECRET for full Graph OneDrive/SharePoint API calls.'
          : 'Microsoft Account not connected.',
      });
      return;
    }
    try {
      const driveRes = await fetch('https://graph.microsoft.com/v1.0/me/drive', {
        headers: { Authorization: `Bearer ${vault.microsoft.accessToken}` },
      });
      if (!driveRes.ok) {
        res.status(502).json({ success: false, error: `Microsoft Graph returned HTTP ${driveRes.status}` });
        return;
      }
      const driveJson: any = await driveRes.json();
      appendConnectorLog({
        connectorType: 'onedrive',
        action: 'Test',
        recordsCount: 1,
        status: 'Success',
        message: `Verified Microsoft Graph OneDrive (${driveJson.driveType || 'business'})`,
        actor: user.name,
      });
      res.json({
        success: true,
        graphTokenActive: true,
        driveType: driveJson.driveType,
        quotaRemaining: driveJson.quota?.remaining,
        accountEmail: vault.microsoft.userEmail,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Microsoft Graph test failed.' });
    }
  });

  app.post('/api/integrations/microsoft/onedrive/sync-file', async (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    const clientCode = String(req.body?.clientCode || 'COMMON').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fy = String(req.body?.fy || '2026-27').replace(/[^a-zA-Z0-9_-]/g, '_');
    const suiteId = String(req.body?.suiteId || 'accounting').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = String(req.body?.fileName || 'export.json').replace(/[/\\]/g, '_');
    const contentText = String(req.body?.contentText || '');
    const source = req.body?.source === 'SharePoint' ? 'SharePoint' : 'OneDrive';

    if (!fileName || !contentText) {
      res.status(400).json({ success: false, error: 'fileName and contentText are required.' });
      return;
    }

    const folderPath = `/TaxMasterPro/${clientCode}/${fy}/${suiteId}`;
    const hash = crypto.createHash('sha256').update(contentText, 'utf8').digest('hex');
    const vault = loadVault();
    let webUrl: string | undefined;
    let actuallyUploaded = false;

    if (vault.microsoft?.accessToken && source === 'OneDrive') {
      const graphPath = `/me/drive/root:${folderPath}/${encodeURIComponent(fileName)}:/content`;
      const uploadRes = await fetch(`https://graph.microsoft.com/v1.0${graphPath}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${vault.microsoft.accessToken}`,
          'Content-Type': 'application/octet-stream',
        },
        body: contentText,
      });
      if (!uploadRes.ok) {
        const errBody = await uploadRes.text();
        res.status(502).json({
          success: false,
          error: `OneDrive Graph upload failed (HTTP ${uploadRes.status}): ${errBody.slice(0, 200)}`,
        });
        return;
      }
      const uploaded: any = await uploadRes.json();
      webUrl = uploaded.webUrl;
      actuallyUploaded = true;
    }

    const item = {
      id: `m365-${Date.now().toString(36)}`,
      source,
      name: fileName,
      folderPath,
      clientCode,
      fy,
      suiteId,
      sizeBytes: Buffer.byteLength(contentText, 'utf8'),
      webUrl,
      etagOrHash: hash,
      lastModifiedAt: new Date().toISOString(),
      approvalStatus: 'Approved',
      syncStatus: actuallyUploaded ? 'Synced' : 'Pending',
    };

    deps.mutateState((prev) => {
      const m365 = prev?.microsoft365State || {
        accountConnected: Boolean(vault.microsoft?.accessToken),
        grantedScopes: vault.microsoft?.scopes || [],
        oneDriveRootFolder: '/TaxMasterPro',
        files: [],
        outlookLogs: [],
      };
      const deduped = (m365.files || []).filter(
        (f: any) => !(f.folderPath === folderPath && f.name === fileName && f.etagOrHash === hash)
      );
      return {
        ...prev,
        microsoft365State: {
          ...m365,
          files: [item, ...deduped].slice(0, 300),
        },
      };
    });

    appendConnectorLog({
      connectorType: source === 'SharePoint' ? 'sharepoint' : 'onedrive',
      action: 'Push Export',
      clientCode,
      fy,
      recordsCount: 1,
      status: actuallyUploaded ? 'Success' : 'Warning',
      message: actuallyUploaded
        ? `Uploaded ${fileName} to ${source} (${folderPath})`
        : `Staged ${fileName} in local ${source} index (${folderPath}) — connect Microsoft Graph OAuth for live cloud upload.`,
      actor: user.name,
    });

    res.json({ success: true, item, graphUploaded: actuallyUploaded });
  });

  app.post('/api/integrations/microsoft/disconnect', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    const vault = loadVault();
    delete vault.microsoft;
    saveVault(vault);
    deps.mutateState((prev) => ({
      ...prev,
      microsoft365State: {
        ...(prev?.microsoft365State || { oneDriveRootFolder: '/TaxMasterPro', files: [], outlookLogs: [] }),
        accountConnected: false,
        userEmail: undefined,
        displayName: undefined,
        grantedScopes: [],
      },
    }));
    appendConnectorLog({
      connectorType: 'microsoft_account',
      action: 'Disconnect',
      recordsCount: 0,
      status: 'Success',
      message: 'Disconnected Microsoft 365 OAuth session & revoked server tokens.',
      actor: user.name,
    });
    res.json({ success: true });
  });

  /* =========================================================================
   * 3. ZOHO BOOKS OFFICIAL API v3 OAUTH 2.0 & WEBHOOKS
   * ========================================================================= */
  app.get('/api/oauth/zoho/url', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const baseUrl = getBaseUrl(req);
    const redirectUri = `${baseUrl}/auth/zoho/callback`;
    const clientId = process.env.ZOHO_CLIENT_ID;
    const accountsUrl = (process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in').replace(/\/+$/, '');
    if (!clientId) {
      res.json({
        success: false,
        configured: false,
        redirectUri,
        webhookUrl: `${baseUrl}/api/integrations/zoho/webhook`,
        requiredEnvVars: ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET', 'ZOHO_ACCOUNTS_URL', 'ZOHO_WEBHOOK_SECRET'],
        error: 'Zoho Books OAuth credentials (ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET) are not configured on the server.',
      });
      return;
    }
    const state = crypto.randomBytes(18).toString('hex');
    OAUTH_STATES.set(state, { provider: 'zoho', createdAt: Date.now(), userId: user.id });
    const scopes = encodeURIComponent('ZohoBooks.fullaccess.all');
    const url = `${accountsUrl}/oauth/v2/auth?scope=${scopes}&client_id=${encodeURIComponent(
      clientId
    )}&state=${state}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&access_type=offline&prompt=consent`;
    res.json({ success: true, configured: true, url, redirectUri, webhookUrl: `${baseUrl}/api/integrations/zoho/webhook` });
  });

  app.get('/auth/zoho/callback', async (req, res) => {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const accountsUrl = (String(req.query['accounts-server'] || process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in')).replace(/\/+$/, '');

    const renderPopupClose = (payload: Record<string, any>) => {
      const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!doctype html><html><body><script>
        try { if (window.opener) { window.opener.postMessage(${safeJson}, window.location.origin); } } catch(e) {}
        window.close();
      </script><p>Zoho Books authorization completed. You may close this window.</p></body></html>`);
    };

    const stMeta = OAUTH_STATES.get(state);
    if (!stMeta || stMeta.provider !== 'zoho' || Date.now() - stMeta.createdAt > 15 * 60 * 1000) {
      renderPopupClose({ type: 'TAXMASTER_OAUTH_RESULT', provider: 'zoho', success: false, error: 'Invalid or expired Zoho OAuth state.' });
      return;
    }
    OAUTH_STATES.delete(state);

    const clientId = process.env.ZOHO_CLIENT_ID || '';
    const clientSecret = process.env.ZOHO_CLIENT_SECRET || '';
    const redirectUri = `${getBaseUrl(req)}/auth/zoho/callback`;
    if (!code || !clientId || !clientSecret) {
      renderPopupClose({ type: 'TAXMASTER_OAUTH_RESULT', provider: 'zoho', success: false, error: 'Missing Zoho OAuth credentials.' });
      return;
    }

    try {
      const body = new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });
      const tokenRes = await fetch(`${accountsUrl}/oauth/v2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      const tokenJson: any = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        renderPopupClose({
          type: 'TAXMASTER_OAUTH_RESULT',
          provider: 'zoho',
          success: false,
          error: tokenJson.error || 'Zoho Books token exchange failed.',
        });
        return;
      }

      const apiDomain = (tokenJson.api_domain || 'https://www.zohoapis.in').replace(/\/+$/, '');
      const orgRes = await fetch(`${apiDomain}/books/v3/organizations`, {
        headers: { Authorization: `Zoho-oauthtoken ${tokenJson.access_token}` },
      });
      const orgJson: any = orgRes.ok ? await orgRes.json() : {};
      const firstOrg = Array.isArray(orgJson.organizations) ? orgJson.organizations[0] : null;

      const vault = loadVault();
      vault.zoho = {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
        apiDomain,
        accountsUrl,
        organizationId: firstOrg?.organization_id,
      };
      saveVault(vault);

      appendConnectorLog({
        connectorType: 'zoho_books',
        action: 'Connect',
        recordsCount: Array.isArray(orgJson.organizations) ? orgJson.organizations.length : 1,
        status: 'Success',
        message: `Connected Zoho Books API v3 (${firstOrg?.name || 'Organization Ready'})`,
        actor: 'OAuth Popup',
      });

      renderPopupClose({
        type: 'TAXMASTER_OAUTH_RESULT',
        provider: 'zoho',
        success: true,
        organizations: orgJson.organizations || [],
      });
    } catch (err: any) {
      renderPopupClose({
        type: 'TAXMASTER_OAUTH_RESULT',
        provider: 'zoho',
        success: false,
        error: err?.message || 'Zoho OAuth error.',
      });
    }
  });

  app.post('/api/integrations/zoho/sync', async (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const vault = loadVault();
    const orgId = String(req.body?.organizationId || vault.zoho?.organizationId || '');
    if (!vault.zoho?.accessToken || !orgId) {
      res.status(400).json({
        success: false,
        error: 'Zoho Books API v3 OAuth token not connected. Authorize Zoho Books or upload Zoho JSON/CSV directly.',
      });
      return;
    }
    try {
      const apiDomain = vault.zoho.apiDomain || 'https://www.zohoapis.in';
      const [coaRes, jnlRes] = await Promise.all([
        fetch(`${apiDomain}/books/v3/chartofaccounts?organization_id=${encodeURIComponent(orgId)}`, {
          headers: { Authorization: `Zoho-oauthtoken ${vault.zoho.accessToken}` },
        }),
        fetch(`${apiDomain}/books/v3/journals?organization_id=${encodeURIComponent(orgId)}`, {
          headers: { Authorization: `Zoho-oauthtoken ${vault.zoho.accessToken}` },
        }),
      ]);
      const coaJson: any = await coaRes.json();
      const jnlJson: any = await jnlRes.json();
      if (!coaRes.ok) {
        res.status(502).json({ success: false, error: coaJson.message || `Zoho API HTTP ${coaRes.status}` });
        return;
      }
      const accounts = Array.isArray(coaJson.chartofaccounts) ? coaJson.chartofaccounts : [];
      const journals = Array.isArray(jnlJson.journals) ? jnlJson.journals : [];
      appendConnectorLog({
        connectorType: 'zoho_books',
        action: 'Pull Sync',
        recordsCount: accounts.length + journals.length,
        status: 'Success',
        message: `Pulled ${accounts.length} ledgers & ${journals.length} journals from Zoho Org ${orgId}`,
        actor: user.name,
      });
      res.json({ success: true, chartofaccounts: accounts, journals, organizationId: orgId });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Zoho Books sync failed.' });
    }
  });

  app.post('/api/integrations/zoho/webhook', (req, res) => {
    const secret = process.env.ZOHO_WEBHOOK_SECRET || '';
    const sigHeader = String(req.headers['x-zoho-webhook-signature'] || req.headers['x-webhook-secret'] || '');
    if (!secret) {
      res.status(503).json({ success: false, error: 'ZOHO_WEBHOOK_SECRET not configured on server.' });
      return;
    }
    const expectedHmac = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body || {}), 'utf8')
      .digest('hex');
    const matchesRaw = sigHeader.length === secret.length && crypto.timingSafeEqual(Buffer.from(sigHeader), Buffer.from(secret));
    const matchesHmac =
      sigHeader.length === expectedHmac.length &&
      crypto.timingSafeEqual(Buffer.from(sigHeader), Buffer.from(expectedHmac));
    if (!matchesRaw && !matchesHmac) {
      res.status(401).json({ success: false, error: 'Invalid Zoho webhook signature.' });
      return;
    }
    const idempKey = String(req.body?.event_id || req.headers['x-idempotency-key'] || crypto.createHash('sha256').update(JSON.stringify(req.body || {})).digest('hex'));
    const vault = loadVault();
    const seen = new Set(vault.processedWebhookKeys || []);
    if (seen.has(idempKey)) {
      res.json({ success: true, duplicateIgnored: true });
      return;
    }
    vault.processedWebhookKeys = [idempKey, ...(vault.processedWebhookKeys || [])].slice(0, 500);
    saveVault(vault);
    appendConnectorLog({
      connectorType: 'zoho_books',
      action: 'Webhook',
      recordsCount: 1,
      status: 'Success',
      message: `Processed signed Zoho Books webhook (${req.body?.event_type || 'update'})`,
      actor: 'Zoho Webhook',
    });
    res.json({ success: true, idempotencyKey: idempKey });
  });

  /* =========================================================================
   * 4. TALLYPRIME OUTBOUND DESKTOP CONNECTOR AGENT (NO EXPOSED LOCAL PORT 9000)
   * ========================================================================= */
  app.post('/api/integrations/tally/pair-token', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const rawToken = `tm_tally_${crypto.randomBytes(20).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
    const vault = loadVault();
    vault.tallyAgent = {
      ...(vault.tallyAgent || { queuedExports: [] }),
      pairingTokenHash: tokenHash,
      agentId: `tally-agent-${Date.now().toString(36)}`,
    };
    saveVault(vault);

    deps.mutateState((prev) => ({
      ...prev,
      tallyAgentStatus: {
        ...(prev?.tallyAgentStatus || { tallyPort: 9000, queuedExportCount: 0, importedDatasets: [] }),
        paired: false,
        agentId: vault.tallyAgent?.agentId,
        pairingTokenHint: `${rawToken.slice(0, 14)}...`,
        tallyPort: 9000,
      },
    }));

    appendConnectorLog({
      connectorType: 'tallyprime',
      action: 'Connect',
      recordsCount: 0,
      status: 'Success',
      message: 'Generated new outbound TallyPrime Desktop Connector Agent pairing token.',
      actor: user.name,
    });

    res.json({
      success: true,
      pairingToken: rawToken,
      agentId: vault.tallyAgent.agentId,
      serverUrl: getBaseUrl(req),
    });
  });

  app.get('/api/integrations/tally/status', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const vault = loadVault();
    const st = deps.getState() || {};
    const status = st.tallyAgentStatus || {
      paired: Boolean(vault.tallyAgent?.lastHeartbeatAt),
      agentId: vault.tallyAgent?.agentId,
      tallyCompanyName: vault.tallyAgent?.companyName,
      lastHeartbeatAt: vault.tallyAgent?.lastHeartbeatAt,
      agentVersion: vault.tallyAgent?.agentVersion || '1.0.0',
      tallyPort: 9000,
      queuedExportCount: vault.tallyAgent?.queuedExports?.length || 0,
      importedDatasets: [],
    };
    res.json({
      success: true,
      tallyAgentStatus: {
        ...status,
        queuedExportCount: vault.tallyAgent?.queuedExports?.length || 0,
        lastHeartbeatAt: vault.tallyAgent?.lastHeartbeatAt || status.lastHeartbeatAt,
        tallyCompanyName: vault.tallyAgent?.companyName || status.tallyCompanyName,
      },
    });
  });

  app.get('/api/integrations/tally/agent-script', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const serverUrl = getBaseUrl(req);
    const script = `#!/usr/bin/env node
/**
 * TaxMaster Pro - TallyPrime Outbound Desktop Connector Agent (v1.1)
 * Runs locally on the operator workstation alongside TallyPrime (http://localhost:9000).
 * Makes outbound-only HTTPS calls to TaxMaster Pro; never opens inbound ports.
 *
 * macOS / Linux:
 *   TAXMASTER_PAIR_TOKEN="tm_tally_..." TAXMASTER_SERVER_URL="${serverUrl}" node taxmaster-tally-agent.mjs
 * Windows PowerShell:
 *   $env:TAXMASTER_PAIR_TOKEN="tm_tally_..."; $env:TAXMASTER_SERVER_URL="${serverUrl}"; node taxmaster-tally-agent.mjs
 */
const TALLY_URL = process.env.TALLY_XML_URL || 'http://localhost:9000';
const SERVER_URL = (process.env.TAXMASTER_SERVER_URL || '${serverUrl}').replace(/\\/+$/, '');
const PAIR_TOKEN = process.env.TAXMASTER_PAIR_TOKEN || '';

if (!PAIR_TOKEN) {
  console.error('[CONFIG ERROR] Set TAXMASTER_PAIR_TOKEN before starting the connector agent.');
  process.exit(1);
}

const COMPANY_INFO_XML = \`<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>CompanyInfo</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="CompanyInfo"><TYPE>Company</TYPE><FETCH>NAME,STARTINGFROM</FETCH></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>\`;

async function queryTally(xmlBody) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const r = await fetch(TALLY_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: xmlBody
    });
    if (!r.ok) throw new Error('Tally HTTP ' + r.status);
    return await r.text();
  } finally {
    clearTimeout(timer);
  }
}

async function pollOnce() {
  try {
    const companyXml = await queryTally(COMPANY_INFO_XML);
    const m = companyXml.match(/<NAME[^>]*>([^<]+)<\\/NAME>/i);
    const companyName = m ? m[1].trim() : 'TallyPrime Company';
    const hb = await fetch(SERVER_URL + '/api/integrations/tally/agent-heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tally-Agent-Token': PAIR_TOKEN },
      body: JSON.stringify({ companyName, agentVersion: '1.1.0' })
    });
    if (!hb.ok) {
      const errTxt = await hb.text();
      throw new Error('TaxMaster Heartbeat HTTP ' + hb.status + ': ' + errTxt.slice(0, 160));
    }
    const hbJson = await hb.json();
    if (Array.isArray(hbJson.queuedExports) && hbJson.queuedExports.length > 0) {
      for (const job of hbJson.queuedExports) {
        const importAck = await queryTally(job.xmlPayload);
        console.log('[POSTED]', job.id, '->', importAck.includes('<CREATED>') ? 'Tally acknowledged voucher batch' : 'Sent to TallyPrime');
      }
    }
    console.log('[OK]', new Date().toISOString(), 'Synced with TaxMaster Pro for:', companyName);
  } catch (err) {
    console.error('[ERR]', new Date().toISOString(), err && err.message ? err.message : err);
  }
}

console.log('Starting TaxMaster Pro TallyPrime Desktop Agent v1.1');
console.log('Local Tally Endpoint :', TALLY_URL);
console.log('Cloud Server Endpoint:', SERVER_URL);
pollOnce();
setInterval(pollOnce, 30000);
`;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="taxmaster-tally-agent.mjs"');
    res.send(script);
  });

  app.post('/api/integrations/tally/agent-heartbeat', (req, res) => {
    const rawToken = String(req.headers['x-tally-agent-token'] || '');
    const vault = loadVault();
    if (!rawToken || !vault.tallyAgent?.pairingTokenHash) {
      res.status(401).json({ success: false, error: 'Missing or unconfigured Tally Agent pairing token.' });
      return;
    }
    const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
    if (tokenHash !== vault.tallyAgent.pairingTokenHash) {
      res.status(401).json({ success: false, error: 'Invalid Tally Agent pairing token.' });
      return;
    }
    const companyName = String(req.body?.companyName || 'TallyPrime Desktop');
    const agentVersion = String(req.body?.agentVersion || '1.0.0');
    const nowIso = new Date().toISOString();
    const pendingJobs = vault.tallyAgent.queuedExports || [];
    vault.tallyAgent.companyName = companyName;
    vault.tallyAgent.lastHeartbeatAt = nowIso;
    vault.tallyAgent.agentVersion = agentVersion;
    vault.tallyAgent.queuedExports = [];
    saveVault(vault);

    deps.mutateState((prev) => ({
      ...prev,
      tallyAgentStatus: {
        ...(prev?.tallyAgentStatus || { tallyPort: 9000, importedDatasets: [] }),
        paired: true,
        agentId: vault.tallyAgent?.agentId,
        tallyCompanyName: companyName,
        lastHeartbeatAt: nowIso,
        agentVersion,
        queuedExportCount: 0,
      },
    }));

    res.json({ success: true, queuedExports: pendingJobs });
  });

  app.post('/api/integrations/tally/queue-export', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const clientCode = String(req.body?.clientCode || '');
    const fy = String(req.body?.fy || '');
    const xmlPayload = String(req.body?.xmlPayload || '');
    if (!xmlPayload.includes('<ENVELOPE')) {
      res.status(400).json({ success: false, error: 'Valid Tally XML <ENVELOPE> payload is required.' });
      return;
    }
    const vault = loadVault();
    vault.tallyAgent = vault.tallyAgent || { queuedExports: [] };
    const job = {
      id: `tjob-${Date.now().toString(36)}`,
      clientCode,
      fy,
      xmlPayload,
      createdAt: new Date().toISOString(),
      createdBy: user.name,
    };
    vault.tallyAgent.queuedExports = [...(vault.tallyAgent.queuedExports || []), job];
    saveVault(vault);

    deps.mutateState((prev) => ({
      ...prev,
      tallyAgentStatus: {
        ...(prev?.tallyAgentStatus || { paired: false, tallyPort: 9000, importedDatasets: [] }),
        queuedExportCount: vault.tallyAgent?.queuedExports.length || 0,
      },
    }));
    appendConnectorLog({
      connectorType: 'tallyprime',
      action: 'Push Export',
      clientCode,
      fy,
      recordsCount: 1,
      status: 'Success',
      message: `Queued approved Tally XML voucher export ${job.id} for Desktop Connector Agent.`,
      actor: user.name,
    });
    res.json({ success: true, jobId: job.id, queuedCount: vault.tallyAgent.queuedExports.length });
  });

  /* =========================================================================
   * 5. SAP BUSINESS ONE (SERVICE LAYER ODATA v4) & SAP S/4HANA CONNECTORS
   *    Credentials saved strictly in server vault; never echoed to client
   * ========================================================================= */
  app.post('/api/integrations/sap/save-config', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const product = req.body?.product === 'SAP S/4HANA' ? 'SAP S/4HANA' : 'SAP Business One';
    const endpointCheck = isSafeHttpsEndpoint(String(req.body?.endpointUrl || ''), Boolean(req.body?.allowTunnel));
    if (!endpointCheck.ok || !endpointCheck.normalized) {
      res.status(400).json({ success: false, error: endpointCheck.reason || 'Invalid SAP HTTPS endpoint.' });
      return;
    }
    const companyDbOrClient = String(req.body?.companyDbOrClient || '').trim();
    const systemId = String(req.body?.systemId || '').trim();
    const username = String(req.body?.username || '').trim();
    const secret = String(req.body?.secret || '');
    const clientCode = String(req.body?.clientCode || '').trim();
    const editionLabel = String(
      req.body?.editionLabel || (product === 'SAP Business One' ? 'Service Layer OData v4' : 'S/4HANA Cloud/On-Prem Released OData')
    );

    if (!companyDbOrClient || !username) {
      res.status(400).json({ success: false, error: 'Company DB / Client and Username are required.' });
      return;
    }

    const metaId = `sap-${product === 'SAP S/4HANA' ? 's4' : 'b1'}-${(clientCode || 'default').toLowerCase()}`;
    const vault = loadVault();
    vault.sap = vault.sap || {};
    const existingSecret = vault.sap[metaId]?.secret || '';
    if (!secret && !existingSecret) {
      res.status(400).json({ success: false, error: 'SAP password / token secret is required on first setup.' });
      return;
    }

    vault.sap[metaId] = {
      product,
      endpointUrl: endpointCheck.normalized,
      companyDbOrClient,
      systemId: systemId || (product === 'SAP S/4HANA' ? 'S4H' : 'SB1'),
      username,
      secret: secret || existingSecret,
      allowTunnel: Boolean(req.body?.allowTunnel),
      updatedAt: new Date().toISOString(),
    };
    saveVault(vault);

    const releasedApiChecklist =
      product === 'SAP Business One'
        ? ['b1s/v2/Login', 'b1s/v2/ChartOfAccounts', 'b1s/v2/JournalEntries', 'b1s/v2/BusinessPartners', 'b1s/v2/Items']
        : [
            'API_GLACCOUNTINCHARTOFACCOUNTS_SRV',
            'API_JOURNALENTRY_SRV / OData v4',
            'API_OPLACCTGDOCITEMCUBE_SRV',
            'API_BUSINESS_PARTNER',
          ];

    const sanitizedMeta = {
      id: metaId,
      product,
      serviceLayerOrOdataUrl: endpointCheck.normalized,
      companyDbOrClient,
      systemId: vault.sap[metaId].systemId,
      editionLabel,
      authMode: product === 'SAP Business One' ? 'Service Layer Session' : 'Basic HTTPS Vault',
      hasVaultCredentials: true,
      releasedApiChecklist,
      clientCode,
      lastTestedAt: new Date().toISOString(),
      status: 'Disconnected' as const,
    };

    deps.mutateState((prev) => {
      const existingList = Array.isArray(prev?.sapConnectionMetas) ? prev.sapConnectionMetas : [];
      const idx = existingList.findIndex((x: any) => x.id === metaId);
      const nextList = idx >= 0 ? existingList.map((x: any) => (x.id === metaId ? { ...x, ...sanitizedMeta } : x)) : [sanitizedMeta, ...existingList];
      return { ...prev, sapConnectionMetas: nextList };
    });

    appendConnectorLog({
      connectorType: product === 'SAP S/4HANA' ? 'sap_s4hana' : 'sap_b1',
      action: 'Connect',
      clientCode,
      recordsCount: 0,
      status: 'Success',
      message: `Saved ${product} configuration in server vault (${endpointCheck.normalized}).`,
      actor: user.name,
    });

    res.json({ success: true, meta: sanitizedMeta });
  });

  app.post('/api/integrations/sap/test', async (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'accounting');
    if (!user) return;
    const metaId = String(req.body?.metaId || '');
    const vault = loadVault();
    const cfg = vault.sap?.[metaId];
    if (!cfg) {
      res.status(404).json({ success: false, error: 'SAP server configuration not found in vault.' });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let ok = false;
      let detail = '';

      if (cfg.product === 'SAP Business One') {
        const loginRes = await fetch(`${cfg.endpointUrl}/b1s/v2/Login`, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            CompanyDB: cfg.companyDbOrClient,
            UserName: cfg.username,
            Password: cfg.secret,
          }),
        });
        ok = loginRes.ok;
        detail = ok ? 'SAP B1 Service Layer v2 session authenticated.' : `SAP B1 returned HTTP ${loginRes.status}`;
      } else {
        const authHdr = 'Basic ' + Buffer.from(`${cfg.username}:${cfg.secret}`).toString('base64');
        const probeRes = await fetch(`${cfg.endpointUrl}/$metadata`, {
          signal: controller.signal,
          headers: { Authorization: authHdr, 'sap-client': cfg.companyDbOrClient },
        });
        ok = probeRes.ok;
        detail = ok ? 'SAP S/4HANA OData metadata reachable & authorized.' : `SAP S/4HANA returned HTTP ${probeRes.status}`;
      }
      clearTimeout(timer);

      deps.mutateState((prev) => ({
        ...prev,
        sapConnectionMetas: (prev?.sapConnectionMetas || []).map((m: any) =>
          m.id === metaId
            ? { ...m, lastTestedAt: new Date().toISOString(), status: ok ? 'Connected' : 'Error' }
            : m
        ),
      }));

      appendConnectorLog({
        connectorType: cfg.product === 'SAP S/4HANA' ? 'sap_s4hana' : 'sap_b1',
        action: 'Test',
        recordsCount: 0,
        status: ok ? 'Success' : 'Failed',
        message: detail,
        actor: user.name,
      });

      if (!ok) {
        res.status(502).json({ success: false, error: detail });
        return;
      }
      res.json({ success: true, message: detail });
    } catch (err: any) {
      const msg = err?.name === 'AbortError' ? 'SAP endpoint timed out (8s).' : err?.message || 'SAP connection test failed.';
      deps.mutateState((prev) => ({
        ...prev,
        sapConnectionMetas: (prev?.sapConnectionMetas || []).map((m: any) =>
          m.id === metaId ? { ...m, lastTestedAt: new Date().toISOString(), status: 'Error' } : m
        ),
      }));
      appendConnectorLog({
        connectorType: cfg.product === 'SAP S/4HANA' ? 'sap_s4hana' : 'sap_b1',
        action: 'Error',
        recordsCount: 0,
        status: 'Failed',
        message: msg,
        actor: user.name,
      });
      res.status(502).json({ success: false, error: msg });
    }
  });

  /* =========================================================================
   * 6. CLOUD SYNC QUEUE / CONFLICT RESOLUTION TELEMETRY
   * ========================================================================= */
  app.get('/api/cloud-sync/summary', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    const st = deps.getState() || {};
    const queue = Array.isArray(st.cloudSyncQueue) ? st.cloudSyncQueue : [];
    const conflicts = Array.isArray(st.cloudSyncConflicts) ? st.cloudSyncConflicts : [];
    res.json({
      success: true,
      pendingQueueCount: queue.filter((q: any) => q.syncStatus === 'Pending').length,
      failedQueueCount: queue.filter((q: any) => q.syncStatus === 'Failed').length,
      openConflictsCount: conflicts.filter((c: any) => c.status === 'Open').length,
      appCheckConfigured: Boolean(process.env.FIREBASE_APP_CHECK_SITE_KEY),
    });
  });
}
