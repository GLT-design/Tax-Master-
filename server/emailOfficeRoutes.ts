import crypto from 'crypto';
import type express from 'express';
import type {
  AppState,
  ComplianceTaskItem,
  EmailDraftCategory,
  EmailDraftRecord,
  EmailFollowUpRecord,
  EmailHealthSnapshot,
  EmailMailboxConnection,
  UserEmailPermissions,
} from '../src/types';
import { isClientCodeAllowedForUser } from '../src/utils/accessGovernanceEngine';
import {
  fetchEmailAttachmentBinary,
  filterMessagesByUserScope,
  generateCaOfficeEmailDraft,
  getValidOutlookAccessToken,
  ingestAttachmentIntoState,
  isDraftSafeForAutoSend,
  matchEmailToClientSafe,
  modifyGmailMessageStatus,
  modifyOutlookMessageStatus,
  resolveVisibleMailboxesForUser,
  sendGmailMessage,
  sendOutlookMessage,
  syncGmailMailboxMessages,
  syncOutlookMailboxMessages,
  verifyGmailConnection,
  verifyOutlookConnection,
} from './emailOfficeEngine';
import {
  EmailOfficeStore,
  defaultEmailOfficePolicy,
  resolveUserEmailPermissions,
} from './emailOfficeStore';

export interface EmailOfficeRouteDeps {
  emailStore: EmailOfficeStore;
  requireAuth: (req: express.Request, res: express.Response) => any | null;
  getState: () => AppState;
  mutateState: (updater: (prev: AppState) => AppState) => void;
  getServerUsers: () => any[];
  isAdminRole: (role?: string) => boolean;
}

export function registerEmailOfficeRoutes(app: express.Express, deps: EmailOfficeRouteDeps) {
  const { emailStore, requireAuth, getState, mutateState, getServerUsers, isAdminRole } = deps;

  const isMsConfigured = () =>
    Boolean(process.env.MICROSOFT_CLIENT_ID?.trim() && process.env.MICROSOFT_CLIENT_SECRET?.trim());

  const readGmailHeaderToken = (req: express.Request): string =>
    String(req.headers['x-gmail-token'] || req.body?.gmailAccessToken || '').trim();

  function resolveFreshUser(authUser: any): any {
    const users = getServerUsers();
    return users.find((u) => u.id === authUser.id) || authUser;
  }

  function assertEmailEnabled(req: express.Request, res: express.Response): { user: any; perms: UserEmailPermissions } | null {
    const rawUser = requireAuth(req, res);
    if (!rawUser) return null;
    const user = resolveFreshUser(rawUser);
    const perms = resolveUserEmailPermissions(user);
    if (!perms.enabled) {
      res.status(403).json({
        success: false,
        code: 'EMAIL_OFFICE_DISABLED',
        error: 'Unified Email & Client Communication Centre access is disabled for your user account.',
      });
      return null;
    }
    return { user, perms };
  }

  function buildHealthSnapshotForUser(user: any, perms: UserEmailPermissions): EmailHealthSnapshot {
    const state = getState();
    const allMailboxes = emailStore.listMailboxes();
    const visibleMailboxes = resolveVisibleMailboxesForUser(user, allMailboxes, perms.assignedMailboxIds);
    const allMessages = emailStore.listMessages();
    const scopedMessages = filterMessagesByUserScope({
      user,
      state,
      messages: allMessages,
      mailboxes: allMailboxes,
      assignedMailboxIds: perms.assignedMailboxIds,
      allowedClientScopeOnly: perms.allowedClientScopeOnly,
    });
    const drafts = emailStore.listDrafts();
    const followUps = emailStore.listFollowUps();

    return {
      mailboxes: visibleMailboxes,
      totalMessagesSynced: scopedMessages.length,
      unreadCount: scopedMessages.filter((m) => !m.isRead).length,
      awaitingManualMatchCount: allMessages.filter((m) => m.clientMatch.status === 'Needs Manual Verification').length,
      attachmentsSavedCount: scopedMessages.reduce(
        (acc, m) => acc + m.attachments.filter((a) => a.ingestionStatus === 'Saved to Repository').length,
        0
      ),
      draftsPendingApprovalCount: drafts.filter((d) => d.status === 'Awaiting CA Approval').length,
      activeFollowUpsCount: followUps.filter((f) => f.status === 'Active').length,
      escalationsCount: followUps.filter((f) => f.status === 'Escalated to CA').length,
      recentErrors: emailStore.listHealthErrors(25),
      pollingModeNote:
        'Gmail & Microsoft 365 run synchronized delta polling with automatic webhook subscription renewal when a public HTTPS callback is configured.',
      microsoftOAuthConfigured: isMsConfigured(),
    };
  }

  /* 1. OVERVIEW & HEALTH DASHBOARD */
  app.get('/api/ai-office/email/overview', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    res.json({
      success: true,
      policy: emailStore.getPolicy(),
      permissions: ctx.perms,
      isAdmin: isAdminRole(ctx.user.role),
      health: buildHealthSnapshotForUser(ctx.user, ctx.perms),
    });
  });

  /* 2. GMAIL OAUTH SESSION CONNECTION VERIFICATION (Token held in client memory only) */
  app.post('/api/ai-office/email/gmail/connect', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const accessToken = readGmailHeaderToken(req);
    const check = await verifyGmailConnection(accessToken);
    if (!check.ok || !check.email) {
      emailStore.appendHealthError({
        provider: 'gmail',
        mailboxEmail: String(req.body?.email || 'unknown'),
        error: check.error || 'Gmail verification failed',
        recoverable: true,
      });
      res.status(400).json({
        success: false,
        error: check.error || 'Unable to verify Gmail connection.',
      });
      return;
    }

    const now = new Date().toISOString();
    const mailboxId = `mbox-gm-${crypto.createHash('sha1').update(check.email).digest('hex').slice(0, 10)}`;
    const existing = emailStore.getMailboxById(mailboxId);
    const saved = emailStore.upsertMailbox({
      id: mailboxId,
      provider: 'gmail',
      emailAddress: check.email,
      displayName: check.displayName || check.email,
      accountType: check.email.endsWith('@gmail.com') ? 'Gmail Personal' : 'Google Workspace',
      status: 'Connected',
      scopes: [
        'https://www.googleapis.com/auth/gmail.modify',
        'https://www.googleapis.com/auth/gmail.compose',
        'https://www.googleapis.com/auth/gmail.send',
      ],
      connectedByUserId: ctx.user.id,
      connectedByUserName: ctx.user.name || ctx.user.username,
      connectedAt: existing?.connectedAt || now,
      lastVerifiedAt: now,
      lastError: undefined,
      historyId: check.historyId || existing?.historyId,
      assignedUserIds: existing?.assignedUserIds?.length ? existing.assignedUserIds : [ctx.user.id],
      webhookStatus: 'Polling Fallback',
    });

    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name || ctx.user.username,
      userRole: ctx.user.role,
      provider: 'gmail',
      mailboxId: saved.id,
      mailboxEmail: saved.emailAddress,
      action: 'CONNECT_GMAIL_MAILBOX',
      outcome: 'Success',
      detail: `Verified & connected Gmail mailbox ${saved.emailAddress} (session-memory token).`,
    });

    res.json({ success: true, mailbox: saved });
  });

  /* 2b. OUTLOOK / MICROSOFT 365 TOKEN CONNECTION VERIFICATION */
  app.post('/api/ai-office/email/outlook/connect', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const accessToken = String(
      req.headers['x-outlook-token'] || req.body?.outlookAccessToken || ''
    ).trim();
    if (!accessToken) {
      res.status(400).json({
        success: false,
        error: 'Microsoft Graph access token is required to connect Outlook / M365.',
      });
      return;
    }

    const check = await verifyOutlookConnection(accessToken);
    if (!check.ok || !check.email) {
      emailStore.appendHealthError({
        provider: 'outlook',
        mailboxEmail: String(req.body?.email || 'unknown'),
        error: check.error || 'Outlook / Microsoft Graph verification failed',
        recoverable: true,
      });
      res.status(400).json({
        success: false,
        error: check.error || 'Unable to verify Outlook / Microsoft 365 connection.',
      });
      return;
    }

    const now = new Date().toISOString();
    const mailboxId = `mbox-ms-${crypto.createHash('sha1').update(check.email).digest('hex').slice(0, 10)}`;
    const existing = emailStore.getMailboxById(mailboxId);
    const saved = emailStore.upsertMailbox({
      id: mailboxId,
      provider: 'outlook',
      emailAddress: check.email,
      displayName: check.displayName || check.email,
      accountType:
        check.email.endsWith('@outlook.com') || check.email.endsWith('@hotmail.com') || check.email.endsWith('@live.com')
          ? 'Outlook Personal'
          : 'Microsoft 365 Business',
      status: 'Connected',
      scopes: ['User.Read', 'Mail.Read', 'Mail.ReadWrite', 'Mail.Send'],
      connectedByUserId: ctx.user.id,
      connectedByUserName: ctx.user.name || ctx.user.username,
      connectedAt: existing?.connectedAt || now,
      lastVerifiedAt: now,
      lastError: undefined,
      assignedUserIds: existing?.assignedUserIds?.length ? existing.assignedUserIds : [ctx.user.id],
      webhookStatus: 'Polling Fallback',
    });

    emailStore.saveOutlookTokens(mailboxId, {
      accessToken,
      expiresAt: Date.now() + 50 * 60 * 1000,
    });

    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name || ctx.user.username,
      userRole: ctx.user.role,
      provider: 'outlook',
      mailboxId: saved.id,
      mailboxEmail: saved.emailAddress,
      action: 'CONNECT_OUTLOOK_MAILBOX',
      outcome: 'Success',
      detail: `Verified & connected Microsoft 365 / Outlook mailbox ${saved.emailAddress}.`,
    });

    res.json({ success: true, mailbox: saved });
  });

  /* 3. VERIFY / DISCONNECT / ASSIGN MAILBOXES */
  app.post('/api/ai-office/email/mailboxes/:id/verify', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const mailbox = emailStore.getMailboxById(req.params.id);
    if (!mailbox) {
      res.status(404).json({ success: false, error: 'Mailbox not found.' });
      return;
    }

    if (mailbox.provider === 'gmail') {
      const gmailToken = readGmailHeaderToken(req);
      if (!gmailToken) {
        const updated = emailStore.upsertMailbox({
          ...mailbox,
          status: 'Needs OAuth',
          lastError: 'Reconnect Gmail in this browser session to obtain a live session token.',
        });
        res.json({ success: false, mailbox: updated, error: updated.lastError });
        return;
      }
      const chk = await verifyGmailConnection(gmailToken);
      const updated = emailStore.upsertMailbox({
        ...mailbox,
        status: chk.ok ? 'Connected' : 'Error',
        lastVerifiedAt: chk.ok ? new Date().toISOString() : mailbox.lastVerifiedAt,
        lastError: chk.ok ? undefined : chk.error,
        historyId: chk.historyId || mailbox.historyId,
      });
      res.json({ success: chk.ok, mailbox: updated, error: chk.error });
      return;
    }

    const tokRes = await getValidOutlookAccessToken(emailStore, mailbox);
    if (!tokRes.ok || !tokRes.accessToken) {
      const updated = emailStore.upsertMailbox({
        ...mailbox,
        status: 'Token Expired',
        lastError: tokRes.error,
      });
      res.json({ success: false, mailbox: updated, error: tokRes.error });
      return;
    }
    const chk = await verifyOutlookConnection(tokRes.accessToken);
    const updated = emailStore.upsertMailbox({
      ...mailbox,
      status: chk.ok ? 'Connected' : 'Error',
      lastVerifiedAt: chk.ok ? new Date().toISOString() : mailbox.lastVerifiedAt,
      lastError: chk.ok ? undefined : chk.error,
    });
    res.json({ success: chk.ok, mailbox: updated, error: chk.error });
  });

  app.post('/api/ai-office/email/mailboxes/:id/assign-users', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can assign employee mailboxes.' });
      return;
    }
    const mailbox = emailStore.getMailboxById(req.params.id);
    if (!mailbox) {
      res.status(404).json({ success: false, error: 'Mailbox not found.' });
      return;
    }
    const assignedUserIds: string[] = Array.isArray(req.body?.assignedUserIds)
      ? req.body.assignedUserIds.map(String)
      : [];
    const updated = emailStore.upsertMailbox({ ...mailbox, assignedUserIds });
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: mailbox.provider,
      mailboxId: mailbox.id,
      mailboxEmail: mailbox.emailAddress,
      action: 'ASSIGN_MAILBOX_USERS',
      outcome: 'Success',
      detail: `Assigned ${assignedUserIds.length} user(s) to ${mailbox.emailAddress}.`,
    });
    res.json({ success: true, mailbox: updated });
  });

  app.post('/api/ai-office/email/mailboxes/:id/disconnect', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Only Administrators can disconnect practice mailboxes.' });
      return;
    }
    const mailbox = emailStore.getMailboxById(req.params.id);
    if (!mailbox) {
      res.status(404).json({ success: false, error: 'Mailbox not found.' });
      return;
    }
    emailStore.deleteMailbox(mailbox.id);
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: mailbox.provider,
      mailboxId: mailbox.id,
      mailboxEmail: mailbox.emailAddress,
      action: 'DISCONNECT_MAILBOX',
      outcome: 'Success',
      detail: `Disconnected mailbox ${mailbox.emailAddress}.`,
    });
    res.json({ success: true });
  });

  /* 4. UNIFIED SYNC (GMAIL + OUTLOOK) */
  app.post('/api/ai-office/email/sync', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!ctx.perms.canReadInbox) {
      res.status(403).json({ success: false, error: 'Inbox read permission is disabled for your account.' });
      return;
    }

    const state = getState();
    const targetMailboxId = req.body?.mailboxId ? String(req.body.mailboxId) : undefined;
    const allMailboxes = emailStore.listMailboxes();
    const visible = resolveVisibleMailboxesForUser(ctx.user, allMailboxes, ctx.perms.assignedMailboxIds).filter(
      (m) => (!targetMailboxId ? true : m.id === targetMailboxId)
    );

    if (visible.length === 0) {
      res.json({ success: true, syncedCount: 0, results: [], message: 'No connected mailboxes to sync.' });
      return;
    }

    const gmailToken = readGmailHeaderToken(req);
    const syncResults: Array<{ mailboxId: string; email: string; ok: boolean; synced: number; error?: string }> = [];
    let totalSynced = 0;

    for (const mbox of visible) {
      if (mbox.provider === 'gmail') {
        if (!gmailToken) {
          const errMsg = 'Gmail session token not present. Click "Reconnect Gmail" to sync.';
          emailStore.upsertMailbox({ ...mbox, status: 'Needs OAuth', lastError: errMsg });
          syncResults.push({ mailboxId: mbox.id, email: mbox.emailAddress, ok: false, synced: 0, error: errMsg });
          continue;
        }
        const sr = await syncGmailMailboxMessages({
          mailbox: mbox,
          accessToken: gmailToken,
          clients: state.clients || [],
        });
        if (!sr.ok) {
          emailStore.upsertMailbox({ ...mbox, status: 'Error', lastError: sr.error });
          emailStore.appendHealthError({
            provider: 'gmail',
            mailboxId: mbox.id,
            mailboxEmail: mbox.emailAddress,
            error: sr.error || 'Gmail sync error',
            recoverable: true,
          });
          syncResults.push({ mailboxId: mbox.id, email: mbox.emailAddress, ok: false, synced: 0, error: sr.error });
          continue;
        }
        emailStore.upsertMessages(sr.messages);
        emailStore.upsertMailbox({
          ...mbox,
          status: 'Connected',
          lastSyncAt: new Date().toISOString(),
          lastError: undefined,
          historyId: sr.historyId || mbox.historyId,
        });
        const allFUs = emailStore.listFollowUps();
        for (const msg of sr.messages) {
          const stopped = evaluateFollowUpSafely(allFUs, msg);
          for (const fu of stopped) emailStore.upsertFollowUp(fu);
        }
        totalSynced += sr.messages.length;
        syncResults.push({ mailboxId: mbox.id, email: mbox.emailAddress, ok: true, synced: sr.messages.length });
      } else {
        const tok = await getValidOutlookAccessToken(emailStore, mbox);
        if (!tok.ok || !tok.accessToken) {
          emailStore.upsertMailbox({ ...mbox, status: 'Token Expired', lastError: tok.error });
          emailStore.appendHealthError({
            provider: 'outlook',
            mailboxId: mbox.id,
            mailboxEmail: mbox.emailAddress,
            error: tok.error || 'Outlook token expired',
            recoverable: true,
          });
          syncResults.push({ mailboxId: mbox.id, email: mbox.emailAddress, ok: false, synced: 0, error: tok.error });
          continue;
        }
        const sr = await syncOutlookMailboxMessages({
          mailbox: mbox,
          accessToken: tok.accessToken,
          clients: state.clients || [],
        });
        if (!sr.ok) {
          emailStore.upsertMailbox({ ...mbox, status: 'Error', lastError: sr.error });
          emailStore.appendHealthError({
            provider: 'outlook',
            mailboxId: mbox.id,
            mailboxEmail: mbox.emailAddress,
            error: sr.error || 'Outlook sync error',
            recoverable: true,
          });
          syncResults.push({ mailboxId: mbox.id, email: mbox.emailAddress, ok: false, synced: 0, error: sr.error });
          continue;
        }
        emailStore.upsertMessages(sr.messages);
        emailStore.upsertMailbox({
          ...mbox,
          status: 'Connected',
          lastSyncAt: new Date().toISOString(),
          lastError: undefined,
          deltaLink: sr.deltaLink || mbox.deltaLink,
        });
        const allFUs = emailStore.listFollowUps();
        for (const msg of sr.messages) {
          const stopped = evaluateFollowUpSafely(allFUs, msg);
          for (const fu of stopped) emailStore.upsertFollowUp(fu);
        }
        totalSynced += sr.messages.length;
        syncResults.push({ mailboxId: mbox.id, email: mbox.emailAddress, ok: true, synced: sr.messages.length });
      }
    }

    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      action: 'SYNC_UNIFIED_INBOX',
      outcome: 'Success',
      detail: `Synced ${totalSynced} email(s) across ${visible.length} mailbox(es).`,
    });

    res.json({ success: true, syncedCount: totalSynced, results: syncResults });
  });

  function evaluateFollowUpSafely(allFUs: EmailFollowUpRecord[], msg: any): EmailFollowUpRecord[] {
    if (msg.folder !== 'inbox') return [];
    const clientCode = msg.clientMatch?.status === 'Verified Match' ? msg.clientMatch.matchedClientCode : undefined;
    const fromLower = String(msg.fromEmail || '').toLowerCase();
    const out: EmailFollowUpRecord[] = [];
    const now = new Date().toISOString();
    for (const fu of allFUs) {
      if (fu.status !== 'Active' && fu.status !== 'Escalated to CA') continue;
      if ((fromLower && fu.toEmail.toLowerCase() === fromLower) || (clientCode && fu.clientCode === clientCode)) {
        out.push({
          ...fu,
          status: msg.attachments?.length > 0 ? 'Stopped - Documents Completed' : 'Stopped - Reply Received',
          stopReason: `Auto-stopped when ${msg.fromEmail} replied ("${msg.subject}").`,
          history: [
            { at: now, event: `Auto-stopped on inbound message from ${msg.fromEmail}`, actor: 'Follow-Up Agent' },
            ...fu.history,
          ],
          updatedAt: now,
        });
      }
    }
    return out;
  }

  /* 5. LIST SCOPED MESSAGES */
  app.get('/api/ai-office/email/messages', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!ctx.perms.canReadInbox) {
      res.status(403).json({ success: false, error: 'You do not have permission to view emails.' });
      return;
    }

    const state = getState();
    const allMailboxes = emailStore.listMailboxes();
    const raw = emailStore.listMessages({
      mailboxId: req.query.mailboxId ? String(req.query.mailboxId) : undefined,
      folder: req.query.folder ? String(req.query.folder) : undefined,
    });
    let scoped = filterMessagesByUserScope({
      user: ctx.user,
      state,
      messages: raw,
      mailboxes: allMailboxes,
      assignedMailboxIds: ctx.perms.assignedMailboxIds,
      allowedClientScopeOnly: ctx.perms.allowedClientScopeOnly,
    });

    const providerFilter = req.query.provider ? String(req.query.provider) : '';
    const clientFilter = req.query.clientCode ? String(req.query.clientCode).trim().toUpperCase() : '';
    const deptFilter = req.query.department ? String(req.query.department) : '';
    const urgencyFilter = req.query.urgency ? String(req.query.urgency) : '';
    const q = req.query.q ? String(req.query.q).trim().toLowerCase() : '';

    if (providerFilter && providerFilter !== 'all') {
      scoped = scoped.filter((m) => m.provider === providerFilter);
    }
    if (clientFilter && clientFilter !== 'ALL') {
      scoped = scoped.filter((m) => m.clientMatch.matchedClientCode?.toUpperCase() === clientFilter);
    }
    if (deptFilter && deptFilter !== 'all') {
      scoped = scoped.filter((m) => m.departmentLabels.includes(deptFilter));
    }
    if (urgencyFilter && urgencyFilter !== 'all') {
      scoped = scoped.filter((m) => m.urgency === urgencyFilter);
    }
    if (q) {
      scoped = scoped.filter((m) => {
        const hay = `${m.subject} ${m.fromName} ${m.fromEmail} ${m.bodyText} ${m.clientMatch.matchedClientName || ''} ${m.extractedRefs.pans.join(' ')} ${m.extractedRefs.gstins.join(' ')} ${m.extractedRefs.dinOrRefNos.join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }

    res.json({ success: true, messages: scoped });
  });

  /* 6. MESSAGE STATUS MUTATION (READ / ARCHIVE / STAR / TRASH) */
  app.post('/api/ai-office/email/messages/:id/action', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const msg = emailStore.getMessageById(req.params.id);
    if (!msg) {
      res.status(404).json({ success: false, error: 'Email message not found.' });
      return;
    }
    const action = String(req.body?.action || '') as 'mark_read' | 'mark_unread' | 'archive' | 'star' | 'trash';
    if (!['mark_read', 'mark_unread', 'archive', 'star', 'trash'].includes(action)) {
      res.status(400).json({ success: false, error: 'Invalid email action.' });
      return;
    }
    if ((action === 'archive' || action === 'trash') && !ctx.perms.canDeleteOrArchive && !isAdminRole(ctx.user.role)) {
      emailStore.appendAuditLog({
        userId: ctx.user.id,
        userName: ctx.user.name,
        userRole: ctx.user.role,
        provider: msg.provider,
        mailboxId: msg.mailboxId,
        action: `EMAIL_${action.toUpperCase()}`,
        targetId: msg.id,
        outcome: 'Denied',
        detail: 'Blocked delete/archive action by Admin email policy.',
      });
      res.status(403).json({ success: false, error: 'Deleting or archiving client emails is restricted for your role.' });
      return;
    }

    const mbox = emailStore.getMailboxById(msg.mailboxId);
    if (mbox) {
      if (mbox.provider === 'gmail') {
        const token = readGmailHeaderToken(req);
        if (token) {
          await modifyGmailMessageStatus({ accessToken: token, providerMessageId: msg.providerMessageId, action });
        }
      } else {
        const tok = await getValidOutlookAccessToken(emailStore, mbox);
        if (tok.ok && tok.accessToken) {
          await modifyOutlookMessageStatus({
            accessToken: tok.accessToken,
            providerMessageId: msg.providerMessageId,
            action,
          });
        }
      }
    }

    const patch: Partial<typeof msg> = {};
    if (action === 'mark_read') patch.isRead = true;
    if (action === 'mark_unread') patch.isRead = false;
    if (action === 'star') patch.isStarred = !msg.isStarred;
    if (action === 'archive' || action === 'trash') patch.folder = 'archived';

    const updated = emailStore.updateMessage(msg.id, patch);
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: msg.provider,
      mailboxId: msg.mailboxId,
      clientCode: msg.clientMatch.matchedClientCode,
      action: `EMAIL_${action.toUpperCase()}`,
      targetId: msg.id,
      outcome: 'Success',
      detail: `Performed ${action} on "${msg.subject}".`,
    });

    res.json({ success: true, message: updated });
  });

  /* 7. MANUAL CLIENT VERIFICATION (For Uncertain Matches) */
  app.post('/api/ai-office/email/messages/:id/assign-client', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const msg = emailStore.getMessageById(req.params.id);
    if (!msg) {
      res.status(404).json({ success: false, error: 'Email message not found.' });
      return;
    }
    const clientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    const state = getState();
    if (!isClientCodeAllowedForUser(ctx.user, state, clientCode)) {
      res.status(403).json({ success: false, error: `Client ${clientCode} is outside your authorized scope.` });
      return;
    }
    const client = (state.clients || []).find((c) => c.code.toUpperCase() === clientCode);
    if (!client) {
      res.status(404).json({ success: false, error: 'Client not found in Client Master.' });
      return;
    }
    const updated = emailStore.updateMessage(msg.id, {
      clientMatch: {
        status: 'Verified Match',
        matchedClientCode: client.code,
        matchedClientName: client.name,
        confidence: 1,
        matchedBy: ['Context'],
        reason: `Manually verified & mapped by ${ctx.user.name}.`,
      },
    });
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: msg.provider,
      mailboxId: msg.mailboxId,
      clientCode: client.code,
      action: 'MANUAL_CLIENT_VERIFY',
      targetId: msg.id,
      outcome: 'Success',
      detail: `Verified client ${client.code} for email "${msg.subject}".`,
    });
    res.json({ success: true, message: updated });
  });

  /* 8. ATTACHMENT COLLECTION -> CENTRAL DOCUMENT REPOSITORY */
  app.post('/api/ai-office/email/messages/:id/ingest-attachment', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!ctx.perms.canDownloadAttachments && !isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Attachment download & repository filing is restricted.' });
      return;
    }
    const msg = emailStore.getMessageById(req.params.id);
    if (!msg) {
      res.status(404).json({ success: false, error: 'Email message not found.' });
      return;
    }
    const attachmentId = String(req.body?.attachmentId || '');
    const attachment = msg.attachments.find((a) => a.id === attachmentId || a.providerAttachmentId === attachmentId);
    if (!attachment) {
      res.status(404).json({ success: false, error: 'Attachment not found on email.' });
      return;
    }
    const targetClientCode = String(req.body?.clientCode || msg.clientMatch.matchedClientCode || '').trim().toUpperCase();
    if (!targetClientCode) {
      res.status(400).json({
        success: false,
        code: 'NEEDS_MANUAL_CLIENT_VERIFY',
        error: 'Client verification required before saving confidential attachments to Client Master Repository.',
      });
      return;
    }
    const state = getState();
    if (!isClientCodeAllowedForUser(ctx.user, state, targetClientCode)) {
      res.status(403).json({ success: false, error: `Access denied for client ${targetClientCode}.` });
      return;
    }

    let fileBytes: Buffer | undefined;
    if (req.body?.inlineBase64) {
      fileBytes = Buffer.from(String(req.body.inlineBase64), 'base64');
    } else if (attachment.providerAttachmentId) {
      const mbox = emailStore.getMailboxById(msg.mailboxId);
      if (mbox?.provider === 'gmail') {
        const tok = readGmailHeaderToken(req);
        if (!tok) {
          res.status(400).json({ success: false, error: 'Gmail session token needed to download attachment.' });
          return;
        }
        const dl = await fetchEmailAttachmentBinary({
          provider: 'gmail',
          accessToken: tok,
          providerMessageId: msg.providerMessageId,
          providerAttachmentId: attachment.providerAttachmentId,
        });
        if (!dl.ok || !dl.bytes) {
          res.status(502).json({ success: false, error: dl.error || 'Failed downloading Gmail attachment.' });
          return;
        }
        fileBytes = dl.bytes;
      } else if (mbox?.provider === 'outlook') {
        const tok = await getValidOutlookAccessToken(emailStore, mbox);
        if (!tok.ok || !tok.accessToken) {
          res.status(401).json({ success: false, error: tok.error || 'Outlook token expired.' });
          return;
        }
        const dl = await fetchEmailAttachmentBinary({
          provider: 'outlook',
          accessToken: tok.accessToken,
          providerMessageId: msg.providerMessageId,
          providerAttachmentId: attachment.providerAttachmentId,
        });
        if (!dl.ok || !dl.bytes) {
          res.status(502).json({ success: false, error: dl.error || 'Failed downloading Outlook attachment.' });
          return;
        }
        fileBytes = dl.bytes;
      }
    }

    if (!fileBytes) {
      res.status(400).json({ success: false, error: 'Attachment binary content unavailable.' });
      return;
    }

    const policy = emailStore.getPolicy();
    const fy = String(req.body?.fy || state.ui?.fy || '2026-27');
    const ingestRes = ingestAttachmentIntoState({
      state,
      message: msg,
      attachment,
      fileBytes,
      clientCode: targetClientCode,
      fy,
      actorName: ctx.user.name || ctx.user.username,
      policyMaxBytes: policy.maxAttachmentBytes,
      allowedExtensions: policy.allowedExtensions,
    });

    if (ingestRes.nextState) {
      mutateState(() => ingestRes.nextState!);
    }

    const nextAttachments = msg.attachments.map((a) =>
      a.id === attachment.id
        ? {
            ...a,
            sha256: ingestRes.sha256 || a.sha256,
            scanStatus:
              ingestRes.status === 'Duplicate Skipped'
                ? ('Duplicate Skipped' as const)
                : ingestRes.ok
                ? ('Verified Safe' as const)
                : ('Blocked Unsupported' as const),
            ingestionStatus: ingestRes.status,
            ingestedDocId: ingestRes.docId,
            ingestedSubfolder: ingestRes.subfolder,
            ingestionNote: ingestRes.note,
          }
        : a
    );
    const updatedMsg = emailStore.updateMessage(msg.id, { attachments: nextAttachments });

    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: msg.provider,
      mailboxId: msg.mailboxId,
      clientCode: targetClientCode,
      action: 'INGEST_EMAIL_ATTACHMENT',
      targetId: ingestRes.docId || attachment.id,
      outcome: ingestRes.ok ? 'Success' : 'Failed',
      detail: `${attachment.fileName}: ${ingestRes.note}`,
    });

    res.json({
      success: ingestRes.ok,
      status: ingestRes.status,
      docId: ingestRes.docId,
      subfolder: ingestRes.subfolder,
      note: ingestRes.note,
      message: updatedMsg,
    });
  });

  /* 9. CONVERT EMAIL TO COMPLIANCE TASK */
  app.post('/api/ai-office/email/messages/:id/create-task', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const msg = emailStore.getMessageById(req.params.id);
    if (!msg) {
      res.status(404).json({ success: false, error: 'Email message not found.' });
      return;
    }
    const state = getState();
    const clientCode = msg.clientMatch.matchedClientCode || String(req.body?.clientCode || 'GENERAL');
    const dueDate =
      msg.extractedRefs.dates[0] && /^\d{4}-\d{2}-\d{2}$/.test(msg.extractedRefs.dates[0])
        ? msg.extractedRefs.dates[0]
        : new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const taskId = `etask-${Date.now().toString(36)}`;
    const suiteGuess: ComplianceTaskItem['suite'] = msg.departmentLabels.includes('GST')
      ? 'GST'
      : msg.departmentLabels.includes('TDS/TCS')
      ? 'TDS/TCS'
      : msg.departmentLabels.includes('Accounting')
      ? 'Accounting'
      : 'Income Tax';

    const task: ComplianceTaskItem = {
      id: taskId,
      code: clientCode,
      suite: suiteGuess,
      fy: state.ui?.fy || '2026-27',
      title: `[Email] ${msg.subject}`,
      assignedTo: String(req.body?.assignedTo || ctx.user.name),
      dueDate,
      priority: msg.urgency === 'Critical' || msg.urgency === 'High' ? 'High' : 'Medium',
      status: 'Open',
      checklistDone: false,
      remarks: `Category: ${msg.classification} · Source: ${msg.provider.toUpperCase()} (${msg.fromEmail}) · Refs: ${msg.extractedRefs.dinOrRefNos.join(', ') || 'None'}`,
    };

    mutateState((prev) => ({
      ...prev,
      complianceTasks: [task, ...(prev.complianceTasks || [])],
    }));

    const updatedMsg = emailStore.updateMessage(msg.id, { linkedTaskId: taskId });
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: msg.provider,
      clientCode,
      action: 'CREATE_TASK_FROM_EMAIL',
      targetId: taskId,
      outcome: 'Success',
      detail: `Created task "${task.title}" due ${dueDate}.`,
    });

    res.json({ success: true, task, message: updatedMsg });
  });

  /* 10. AI EMAIL DRAFTS, CA APPROVAL WORKFLOW & SENDING */
  app.get('/api/ai-office/email/drafts', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const state = getState();
    const visibleMailboxIds = new Set(
      resolveVisibleMailboxesForUser(ctx.user, emailStore.listMailboxes(), ctx.perms.assignedMailboxIds).map((m) => m.id)
    );
    const allDrafts = emailStore.listDrafts().filter((d) => {
      if (!isAdminRole(ctx.user.role) && !visibleMailboxIds.has(d.mailboxId)) return false;
      if (d.clientCode && ctx.perms.allowedClientScopeOnly && !isClientCodeAllowedForUser(ctx.user, state, d.clientCode)) {
        return false;
      }
      return true;
    });
    res.json({ success: true, drafts: allDrafts });
  });

  app.post('/api/ai-office/email/drafts/generate', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!ctx.perms.canCreateDrafts && !isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Creating email drafts is disabled for your account.' });
      return;
    }

    const state = getState();
    const category = String(req.body?.category || 'Client Clarification Reply') as EmailDraftCategory;
    const mailboxId = String(req.body?.mailboxId || emailStore.listMailboxes()[0]?.id || '');
    const mailbox = emailStore.getMailboxById(mailboxId);
    const clientCode = req.body?.clientCode ? String(req.body.clientCode).trim().toUpperCase() : undefined;
    if (clientCode && !isClientCodeAllowedForUser(ctx.user, state, clientCode)) {
      res.status(403).json({ success: false, error: `Client ${clientCode} is outside your scope.` });
      return;
    }
    const client = clientCode ? (state.clients || []).find((c) => c.code.toUpperCase() === clientCode) : null;
    const replyToMsg = req.body?.replyToMessageId ? emailStore.getMessageById(String(req.body.replyToMessageId)) : null;

    const generated = await generateCaOfficeEmailDraft({
      category,
      client,
      fy: String(req.body?.fy || state.ui?.fy || '2026-27'),
      firmName: state.firm?.name || 'TaxMaster Pro Practice Hub',
      senderName: ctx.user.name || 'Chartered Accountant Desk',
      contextNotes: req.body?.contextNotes ? String(req.body.contextNotes) : undefined,
      replyToMessage: replyToMsg,
    });

    const toList: string[] = Array.isArray(req.body?.to) && req.body.to.length > 0
      ? req.body.to.map(String)
      : replyToMsg?.fromEmail
      ? [replyToMsg.fromEmail]
      : client?.email
      ? [client.email]
      : [];

    const policy = emailStore.getPolicy();
    const requiresCaApproval = policy.approvalBeforeSendDefault || !ctx.perms.canSendEmailWithoutApproval;
    const now = new Date().toISOString();

    const draft: EmailDraftRecord = {
      id: `edraft-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      mailboxId: mailbox?.id || mailboxId || 'unassigned',
      provider: mailbox?.provider || replyToMsg?.provider || 'gmail',
      clientCode: client?.code || clientCode,
      clientName: client?.name,
      threadId: replyToMsg?.threadId,
      replyToMessageId: replyToMsg?.id,
      category,
      to: toList,
      cc: Array.isArray(req.body?.cc) ? req.body.cc.map(String) : [],
      subject: generated.subject,
      bodyText: generated.bodyText,
      attachmentDocIds: [],
      signatureText: state.appSettings?.emailReminderSignature || state.firm?.name,
      requiresCaApproval,
      status: requiresCaApproval ? 'Awaiting CA Approval' : 'Approved Ready',
      createdByUserId: ctx.user.id,
      createdByUserName: ctx.user.name,
      createdAt: now,
      updatedAt: now,
    };

    emailStore.upsertDraft(draft);
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: draft.provider,
      mailboxId: draft.mailboxId,
      clientCode: draft.clientCode,
      action: 'GENERATE_EMAIL_DRAFT',
      targetId: draft.id,
      outcome: 'Success',
      detail: `Generated "${category}" draft (${generated.usedGemini ? 'Gemini AI' : 'CA Template'}).`,
    });

    res.json({ success: true, draft, usedGemini: generated.usedGemini });
  });

  app.post('/api/ai-office/email/drafts', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!ctx.perms.canCreateDrafts && !isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Creating or editing drafts is disabled.' });
      return;
    }
    const existing = req.body?.id ? emailStore.getDraftById(String(req.body.id)) : null;
    const policy = emailStore.getPolicy();
    const requiresCaApproval = policy.approvalBeforeSendDefault || !ctx.perms.canSendEmailWithoutApproval;
    const now = new Date().toISOString();
    const mailboxId = String(req.body?.mailboxId || existing?.mailboxId || emailStore.listMailboxes()[0]?.id || 'unassigned');
    const mailbox = emailStore.getMailboxById(mailboxId);

    const draft: EmailDraftRecord = {
      id: existing?.id || `edraft-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      mailboxId,
      provider: mailbox?.provider || (req.body?.provider === 'outlook' ? 'outlook' : 'gmail'),
      clientCode: req.body?.clientCode ?? existing?.clientCode,
      clientName: req.body?.clientName ?? existing?.clientName,
      threadId: req.body?.threadId ?? existing?.threadId,
      replyToMessageId: req.body?.replyToMessageId ?? existing?.replyToMessageId,
      category: (req.body?.category || existing?.category || 'Client Clarification Reply') as EmailDraftCategory,
      to: Array.isArray(req.body?.to) ? req.body.to.map(String) : existing?.to || [],
      cc: Array.isArray(req.body?.cc) ? req.body.cc.map(String) : existing?.cc || [],
      subject: String(req.body?.subject ?? existing?.subject ?? ''),
      bodyText: String(req.body?.bodyText ?? existing?.bodyText ?? ''),
      attachmentDocIds: Array.isArray(req.body?.attachmentDocIds) ? req.body.attachmentDocIds : existing?.attachmentDocIds || [],
      requiresCaApproval,
      status: requiresCaApproval ? 'Awaiting CA Approval' : 'Approved Ready',
      createdByUserId: existing?.createdByUserId || ctx.user.id,
      createdByUserName: existing?.createdByUserName || ctx.user.name,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    emailStore.upsertDraft(draft);
    res.json({ success: true, draft });
  });

  app.post('/api/ai-office/email/drafts/:id/approve', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!isAdminRole(ctx.user.role) && !ctx.perms.canSendEmailWithoutApproval) {
      res.status(403).json({ success: false, error: 'Partner / Administrator clearance required to approve outgoing emails.' });
      return;
    }
    const draft = emailStore.getDraftById(req.params.id);
    if (!draft) {
      res.status(404).json({ success: false, error: 'Draft not found.' });
      return;
    }
    const decision = req.body?.decision === 'Reject' ? 'Rejected' : 'Approved Ready';
    const updated = emailStore.upsertDraft({
      ...draft,
      status: decision,
      approvedByUserId: decision === 'Approved Ready' ? ctx.user.id : undefined,
      approvedByUserName: decision === 'Approved Ready' ? ctx.user.name : undefined,
      approvedAt: decision === 'Approved Ready' ? new Date().toISOString() : undefined,
      rejectionReason: decision === 'Rejected' ? String(req.body?.reason || 'Returned for edits') : undefined,
      updatedAt: new Date().toISOString(),
    });
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: draft.provider,
      mailboxId: draft.mailboxId,
      clientCode: draft.clientCode,
      action: decision === 'Approved Ready' ? 'APPROVE_EMAIL_DRAFT' : 'REJECT_EMAIL_DRAFT',
      targetId: draft.id,
      outcome: 'Success',
      detail: `${decision}: "${draft.subject}"`,
    });
    res.json({ success: true, draft: updated });
  });

  app.post('/api/ai-office/email/drafts/:id/send', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const draft = emailStore.getDraftById(req.params.id);
    if (!draft) {
      res.status(404).json({ success: false, error: 'Draft not found.' });
      return;
    }
    if (!req.body?.userConfirmedSend) {
      res.status(400).json({
        success: false,
        code: 'CONFIRMATION_REQUIRED',
        error: 'Explicit user confirmation is required before sending an external email.',
      });
      return;
    }
    const policy = emailStore.getPolicy();
    const isAdmin = isAdminRole(ctx.user.role);
    const hasApproval = draft.status === 'Approved Ready' || isAdmin || ctx.perms.canSendEmailWithoutApproval;

    if (!hasApproval) {
      const autoCheck = policy.allowSafeRoutineAutoSend
        ? isDraftSafeForAutoSend(draft, policy.safeAutoSendCategories, policy.blockedAutoSendKeywords)
        : { safe: false, reason: 'CA Partner approval is required prior to sending.' };
      if (!autoCheck.safe) {
        emailStore.appendAuditLog({
          userId: ctx.user.id,
          userName: ctx.user.name,
          userRole: ctx.user.role,
          provider: draft.provider,
          mailboxId: draft.mailboxId,
          clientCode: draft.clientCode,
          action: 'SEND_EMAIL_BLOCKED',
          targetId: draft.id,
          outcome: 'Awaiting Approval',
          detail: autoCheck.reason || 'Blocked awaiting CA approval.',
        });
        res.status(403).json({
          success: false,
          code: 'CA_APPROVAL_REQUIRED',
          error: autoCheck.reason || 'Outgoing email requires CA approval before send.',
        });
        return;
      }
    }

    if (draft.to.length === 0) {
      res.status(400).json({ success: false, error: 'Add at least one recipient email address.' });
      return;
    }

    const mailbox = emailStore.getMailboxById(draft.mailboxId);
    if (!mailbox) {
      res.status(404).json({ success: false, error: 'Assigned sending mailbox is no longer connected.' });
      return;
    }

    if (mailbox.provider === 'gmail') {
      const token = readGmailHeaderToken(req);
      if (!token) {
        res.status(400).json({ success: false, error: 'Reconnect Gmail in this session before sending.' });
        return;
      }
      const sendRes = await sendGmailMessage({
        accessToken: token,
        fromEmail: mailbox.emailAddress,
        to: draft.to,
        cc: draft.cc,
        subject: draft.subject,
        bodyText: draft.bodyText,
        threadId: draft.threadId,
      });
      if (!sendRes.ok) {
        emailStore.upsertDraft({ ...draft, sendError: sendRes.error, updatedAt: new Date().toISOString() });
        res.status(502).json({ success: false, error: sendRes.error });
        return;
      }
      const sentDraft = emailStore.upsertDraft({
        ...draft,
        status: 'Sent',
        sentAt: new Date().toISOString(),
        providerSentId: sendRes.providerMessageId,
        sendError: undefined,
        updatedAt: new Date().toISOString(),
      });
      emailStore.appendAuditLog({
        userId: ctx.user.id,
        userName: ctx.user.name,
        userRole: ctx.user.role,
        provider: 'gmail',
        mailboxId: mailbox.id,
        mailboxEmail: mailbox.emailAddress,
        clientCode: draft.clientCode,
        action: 'SEND_GMAIL_MESSAGE',
        targetId: sentDraft.id,
        outcome: 'Success',
        detail: `Sent Gmail email to ${draft.to.join(', ')}: "${draft.subject}"`,
      });
      res.json({ success: true, draft: sentDraft });
      return;
    }

    const tok = await getValidOutlookAccessToken(emailStore, mailbox);
    if (!tok.ok || !tok.accessToken) {
      res.status(401).json({ success: false, error: tok.error || 'Outlook token expired.' });
      return;
    }
    const sendRes = await sendOutlookMessage({
      accessToken: tok.accessToken,
      to: draft.to,
      cc: draft.cc,
      subject: draft.subject,
      bodyText: draft.bodyText,
    });
    if (!sendRes.ok) {
      emailStore.upsertDraft({ ...draft, sendError: sendRes.error, updatedAt: new Date().toISOString() });
      res.status(502).json({ success: false, error: sendRes.error });
      return;
    }
    const sentDraft = emailStore.upsertDraft({
      ...draft,
      status: 'Sent',
      sentAt: new Date().toISOString(),
      sendError: undefined,
      updatedAt: new Date().toISOString(),
    });
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      provider: 'outlook',
      mailboxId: mailbox.id,
      mailboxEmail: mailbox.emailAddress,
      clientCode: draft.clientCode,
      action: 'SEND_OUTLOOK_MESSAGE',
      targetId: sentDraft.id,
      outcome: 'Success',
      detail: `Sent Outlook email to ${draft.to.join(', ')}: "${draft.subject}"`,
    });
    res.json({ success: true, draft: sentDraft });
  });

  /* 11. AUTOMATED CLIENT FOLLOW-UPS & ESCALATIONS */
  app.get('/api/ai-office/email/followups', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const state = getState();
    const list = emailStore.listFollowUps().filter((fu) =>
      ctx.perms.allowedClientScopeOnly ? isClientCodeAllowedForUser(ctx.user, state, fu.clientCode) : true
    );
    res.json({ success: true, followups: list });
  });

  app.post('/api/ai-office/email/followups', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const state = getState();
    const clientCode = String(req.body?.clientCode || '').trim().toUpperCase();
    if (!isClientCodeAllowedForUser(ctx.user, state, clientCode)) {
      res.status(403).json({ success: false, error: `Client ${clientCode} is outside your scope.` });
      return;
    }
    const client = (state.clients || []).find((c) => c.code.toUpperCase() === clientCode);
    const now = new Date().toISOString();
    const interval = Math.max(1, Number(req.body?.reminderIntervalDays || 3));
    const fu: EmailFollowUpRecord = {
      id: `efu-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      clientCode,
      clientName: client?.name || String(req.body?.clientName || clientCode),
      fy: String(req.body?.fy || state.ui?.fy || '2026-27'),
      category: String(req.body?.category || 'Missing Document Request'),
      subject: String(req.body?.subject || `Pending Documents Follow-up (${clientCode})`),
      toEmail: String(req.body?.toEmail || client?.email || '').trim().toLowerCase(),
      mailboxId: String(req.body?.mailboxId || emailStore.listMailboxes()[0]?.id || 'unassigned'),
      dueDate: String(req.body?.dueDate || new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10)),
      reminderIntervalDays: interval,
      reminderCount: 0,
      maxReminders: Math.max(1, Number(req.body?.maxReminders || 3)),
      nextReminderAt: new Date(Date.now() + interval * 86400_000).toISOString(),
      status: 'Active',
      linkedDraftIds: [],
      history: [{ at: now, event: 'Follow-up schedule initialized', actor: ctx.user.name }],
      createdAt: now,
      updatedAt: now,
    };
    emailStore.upsertFollowUp(fu);
    res.json({ success: true, followup: fu });
  });

  app.patch('/api/ai-office/email/followups/:id', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const fu = emailStore.getFollowUpById(req.params.id);
    if (!fu) {
      res.status(404).json({ success: false, error: 'Follow-up workflow not found.' });
      return;
    }
    const nextStatus = req.body?.status || fu.status;
    const now = new Date().toISOString();
    const updated = emailStore.upsertFollowUp({
      ...fu,
      status: nextStatus,
      stopReason: req.body?.stopReason ?? fu.stopReason,
      history: [
        { at: now, event: `Status changed to ${nextStatus}`, actor: ctx.user.name },
        ...fu.history,
      ],
      updatedAt: now,
    });
    res.json({ success: true, followup: updated });
  });

  app.post('/api/ai-office/email/followups/process-due', async (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const state = getState();
    const policy = emailStore.getPolicy();
    const followups = emailStore.listFollowUps();
    let escalated = 0;
    let draftsQueued = 0;

    for (const fu of followups) {
      if (fu.status !== 'Active') continue;
      if (fu.reminderCount >= fu.maxReminders) {
        emailStore.upsertFollowUp({
          ...fu,
          status: 'Escalated to CA',
          history: [
            { at: nowIso, event: `Escalated to Senior CA after ${fu.reminderCount} reminder(s) without response.`, actor: 'Follow-Up Agent' },
            ...fu.history,
          ],
          updatedAt: nowIso,
        });
        escalated++;
        continue;
      }

      const client = (state.clients || []).find((c) => c.code === fu.clientCode);
      const draftBody = await generateCaOfficeEmailDraft({
        category: 'Missing Document Request',
        client,
        fy: fu.fy,
        firmName: state.firm?.name || 'TaxMaster Pro',
        senderName: ctx.user.name,
        contextNotes: `Follow-up #${fu.reminderCount + 1} regarding: ${fu.subject} (Target Date: ${fu.dueDate}).`,
      });
      const mailbox = emailStore.getMailboxById(fu.mailboxId);
      const draftId = `edraft-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
      emailStore.upsertDraft({
        id: draftId,
        mailboxId: fu.mailboxId,
        provider: mailbox?.provider || 'gmail',
        clientCode: fu.clientCode,
        clientName: fu.clientName,
        category: 'Missing Document Request',
        to: fu.toEmail ? [fu.toEmail] : [],
        cc: [],
        subject: `Reminder #${fu.reminderCount + 1}: ${draftBody.subject}`,
        bodyText: draftBody.bodyText,
        attachmentDocIds: [],
        requiresCaApproval: policy.approvalBeforeSendDefault,
        status: policy.approvalBeforeSendDefault ? 'Awaiting CA Approval' : 'Approved Ready',
        createdByUserId: ctx.user.id,
        createdByUserName: 'Follow-Up Agent',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      emailStore.upsertFollowUp({
        ...fu,
        reminderCount: fu.reminderCount + 1,
        lastReminderSentAt: nowIso,
        nextReminderAt: new Date(nowMs + fu.reminderIntervalDays * 86400_000).toISOString(),
        linkedDraftIds: [draftId, ...fu.linkedDraftIds],
        history: [
          { at: nowIso, event: `Queued reminder draft #${fu.reminderCount + 1} (${draftId}).`, actor: 'Follow-Up Agent' },
          ...fu.history,
        ],
        updatedAt: nowIso,
      });
      draftsQueued++;
    }

    res.json({ success: true, draftsQueued, escalated });
  });

  /* 12. ADMIN CONTROLS, USER PERMISSIONS & IMMUTABLE AUDIT LOGS */
  app.get('/api/ai-office/email/audit-logs', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required for email audit logs.' });
      return;
    }
    res.json({ success: true, logs: emailStore.listAuditLogs(Number(req.query.limit || 200)) });
  });

  app.post('/api/ai-office/email/admin/policy', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required to modify email policy.' });
      return;
    }
    const next = {
      ...defaultEmailOfficePolicy(),
      ...emailStore.getPolicy(),
      ...(req.body?.policy && typeof req.body.policy === 'object' ? req.body.policy : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: ctx.user.name || 'Admin',
    };
    emailStore.savePolicy(next);
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      action: 'UPDATE_EMAIL_POLICY',
      outcome: 'Success',
      detail: `Updated Email Policy (approvalBeforeSend=${next.approvalBeforeSendDefault}, autoSend=${next.allowSafeRoutineAutoSend}).`,
    });
    res.json({ success: true, policy: next });
  });

  app.post('/api/ai-office/email/admin/users/:userId/permissions', (req, res) => {
    const ctx = assertEmailEnabled(req, res);
    if (!ctx) return;
    if (!isAdminRole(ctx.user.role)) {
      res.status(403).json({ success: false, error: 'Administrator privileges required.' });
      return;
    }
    const targetId = String(req.params.userId || '');
    const users = getServerUsers();
    const target = users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ success: false, error: 'Operator not found.' });
      return;
    }
    const merged: UserEmailPermissions = {
      ...resolveUserEmailPermissions(target),
      ...(req.body?.emailPermissions || {}),
    };
    mutateState((prev) => ({
      ...prev,
      appUsers: (prev.appUsers || []).map((u) =>
        u.id === targetId ? { ...u, emailPermissions: merged } : u
      ),
    }));
    emailStore.appendAuditLog({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      action: 'UPDATE_USER_EMAIL_PERMS',
      targetId,
      outcome: 'Success',
      detail: `Updated email permissions for ${target.name} (mailboxes=${merged.assignedMailboxIds.length}, directSend=${merged.canSendEmailWithoutApproval}).`,
    });
    res.json({ success: true, userId: targetId, emailPermissions: merged });
  });

  /* 13. MICROSOFT GRAPH WEBHOOK RECEIVER (Idempotent + Validation Token Handshake) */
  app.post('/api/ai-office/email/webhooks/outlook', (req, res) => {
    if (req.query.validationToken) {
      res.setHeader('Content-Type', 'text/plain');
      res.status(200).send(String(req.query.validationToken));
      return;
    }
    const notifications: any[] = Array.isArray(req.body?.value) ? req.body.value : [];
    let accepted = 0;
    let duplicatesSkipped = 0;
    for (const evt of notifications) {
      const eventKey = `ms-${evt.subscriptionId || ''}-${evt.resource || ''}-${evt.changeType || ''}-${evt.lifecycleEvent || ''}`;
      if (!emailStore.recordProcessedEventIfNew(eventKey)) {
        duplicatesSkipped++;
        continue;
      }
      accepted++;
    }
    res.status(202).json({ success: true, accepted, duplicatesSkipped });
  });
}
