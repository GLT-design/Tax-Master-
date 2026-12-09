import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  EmailAuditLogEntry,
  EmailDraftRecord,
  EmailFollowUpRecord,
  EmailHealthErrorEntry,
  EmailMailboxConnection,
  EmailOfficePolicy,
  UnifiedEmailMessage,
  UserEmailPermissions,
} from '../src/types/emailOffice';

export interface StoredMailboxSecret {
  mailboxId: string;
  encryptedAccessToken?: string;
  encryptedRefreshToken?: string;
  expiresAt?: number;
}

export function defaultEmailOfficePolicy(): EmailOfficePolicy {
  return {
    approvalBeforeSendDefault: true,
    allowSafeRoutineAutoSend: false,
    safeAutoSendCategories: ['Monthly Compliance Reminder', 'Document Receipt Confirmation'],
    blockedAutoSendKeywords: [
      '148a',
      '143(1)',
      '143(2)',
      '143(3)',
      'sec 73',
      'sec 74',
      'legal opinion',
      'accept demand',
      'waive',
      'appeal',
      'penalty',
      'prosecution',
    ],
    maxAttachmentBytes: 15 * 1024 * 1024,
    allowedExtensions: ['.pdf', '.xlsx', '.xls', '.csv', '.json', '.xml', '.docx', '.doc', '.png', '.jpg', '.jpeg', '.txt'],
    pollingIntervalMinutes: 5,
    updatedAt: new Date().toISOString(),
    updatedBy: 'System Default',
  };
}

export function resolveUserEmailPermissions(user: any): UserEmailPermissions {
  const role = String(user?.roleCategory || user?.role || 'Staff');
  const isAdmin = role === 'Admin' || role === 'Super Admin';
  if (isAdmin) {
    return {
      enabled: true,
      assignedMailboxIds: user?.emailPermissions?.assignedMailboxIds?.length
        ? user.emailPermissions.assignedMailboxIds
        : ['*'],
      allowedClientScopeOnly: false,
      canReadInbox: true,
      canDownloadAttachments: true,
      canCreateDrafts: true,
      canSendEmailWithoutApproval: true,
      canDeleteOrArchive: true,
      dailySendLimit: 500,
    };
  }
  const explicit = user?.emailPermissions;
  return {
    enabled: explicit?.enabled ?? true,
    assignedMailboxIds: Array.isArray(explicit?.assignedMailboxIds) ? explicit.assignedMailboxIds : [],
    allowedClientScopeOnly: explicit?.allowedClientScopeOnly ?? true,
    canReadInbox: explicit?.canReadInbox ?? true,
    canDownloadAttachments: explicit?.canDownloadAttachments ?? true,
    canCreateDrafts: explicit?.canCreateDrafts ?? true,
    canSendEmailWithoutApproval: explicit?.canSendEmailWithoutApproval ?? false,
    canDeleteOrArchive: explicit?.canDeleteOrArchive ?? false,
    dailySendLimit: Number(explicit?.dailySendLimit) > 0 ? Number(explicit.dailySendLimit) : 25,
  };
}

export class EmailOfficeStore {
  public readonly baseDir: string;
  private readonly cipherKey: Buffer;
  private readonly files: {
    mailboxes: string;
    secrets: string;
    messages: string;
    drafts: string;
    followups: string;
    policy: string;
    auditLogs: string;
    healthErrors: string;
    processedEvents: string;
  };

  constructor(dataDir: string) {
    this.baseDir = path.resolve(dataDir, 'ai_workforce', 'email_office');
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
    const secretMaterial =
      process.env.EMAIL_VAULT_SECRET ||
      process.env.SESSION_SECRET ||
      process.env.AUTH_SECRET ||
      `taxmaster-email-office-${path.basename(path.resolve(dataDir))}`;
    this.cipherKey = crypto.createHash('sha256').update(secretMaterial).digest();

    this.files = {
      mailboxes: path.resolve(this.baseDir, 'mailboxes.json'),
      secrets: path.resolve(this.baseDir, 'mailbox_secrets.json'),
      messages: path.resolve(this.baseDir, 'messages.json'),
      drafts: path.resolve(this.baseDir, 'drafts.json'),
      followups: path.resolve(this.baseDir, 'followups.json'),
      policy: path.resolve(this.baseDir, 'policy.json'),
      auditLogs: path.resolve(this.baseDir, 'audit_logs.json'),
      healthErrors: path.resolve(this.baseDir, 'health_errors.json'),
      processedEvents: path.resolve(this.baseDir, 'processed_events.json'),
    };
  }

  private assertSafePath(target: string): void {
    const resolved = path.resolve(target);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error(`Unsafe Email Office storage path rejected: ${resolved}`);
    }
  }

  private readJson<T>(filePath: string, fallback: T): T {
    this.assertSafePath(filePath);
    try {
      if (!fs.existsSync(filePath)) return fallback;
      const raw = fs.readFileSync(filePath, 'utf-8');
      if (!raw.trim()) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private writeJsonAtomic(filePath: string, payload: unknown): void {
    this.assertSafePath(filePath);
    const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    this.assertSafePath(tmp);
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmp, filePath);
  }

  private encryptSecret(plain: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.cipherKey, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('hex')}`;
  }

  private decryptSecret(tokenPayload?: string): string | undefined {
    if (!tokenPayload) return undefined;
    try {
      const [ivHex, tagHex, encHex] = tokenPayload.split('.');
      if (!ivHex || !tagHex || !encHex) return undefined;
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.cipherKey,
        Buffer.from(ivHex, 'hex')
      );
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const dec = Buffer.concat([
        decipher.update(Buffer.from(encHex, 'hex')),
        decipher.final(),
      ]);
      return dec.toString('utf8');
    } catch {
      return undefined;
    }
  }

  // ---- Mailboxes & Encrypted Outlook Secrets ----
  public listMailboxes(): EmailMailboxConnection[] {
    return this.readJson<EmailMailboxConnection[]>(this.files.mailboxes, []);
  }

  public getMailboxById(id: string): EmailMailboxConnection | null {
    return this.listMailboxes().find((m) => m.id === id) || null;
  }

  public upsertMailbox(conn: EmailMailboxConnection): EmailMailboxConnection {
    const list = this.listMailboxes();
    const idx = list.findIndex(
      (m) =>
        m.id === conn.id ||
        (m.provider === conn.provider &&
          m.emailAddress.toLowerCase() === conn.emailAddress.toLowerCase())
    );
    const finalConn: EmailMailboxConnection =
      idx >= 0 ? { ...list[idx], ...conn, id: list[idx].id } : conn;
    if (idx >= 0) {
      list[idx] = finalConn;
    } else {
      list.unshift(finalConn);
    }
    this.writeJsonAtomic(this.files.mailboxes, list);
    return finalConn;
  }

  public deleteMailbox(id: string): boolean {
    const list = this.listMailboxes();
    const next = list.filter((m) => m.id !== id);
    if (next.length === list.length) return false;
    this.writeJsonAtomic(this.files.mailboxes, next);
    const secrets = this.readJson<StoredMailboxSecret[]>(this.files.secrets, []);
    this.writeJsonAtomic(
      this.files.secrets,
      secrets.filter((s) => s.mailboxId !== id)
    );
    return true;
  }

  public saveOutlookTokens(
    mailboxId: string,
    tokens: { accessToken?: string; refreshToken?: string; expiresAt?: number }
  ): void {
    const secrets = this.readJson<StoredMailboxSecret[]>(this.files.secrets, []);
    const idx = secrets.findIndex((s) => s.mailboxId === mailboxId);
    const existing = idx >= 0 ? secrets[idx] : { mailboxId };
    const updated: StoredMailboxSecret = {
      mailboxId,
      encryptedAccessToken: tokens.accessToken
        ? this.encryptSecret(tokens.accessToken)
        : existing.encryptedAccessToken,
      encryptedRefreshToken: tokens.refreshToken
        ? this.encryptSecret(tokens.refreshToken)
        : existing.encryptedRefreshToken,
      expiresAt: tokens.expiresAt ?? existing.expiresAt,
    };
    if (idx >= 0) secrets[idx] = updated;
    else secrets.push(updated);
    this.writeJsonAtomic(this.files.secrets, secrets);
  }

  public getOutlookTokens(mailboxId: string): {
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
  } | null {
    const secrets = this.readJson<StoredMailboxSecret[]>(this.files.secrets, []);
    const found = secrets.find((s) => s.mailboxId === mailboxId);
    if (!found) return null;
    return {
      accessToken: this.decryptSecret(found.encryptedAccessToken),
      refreshToken: this.decryptSecret(found.encryptedRefreshToken),
      expiresAt: found.expiresAt,
    };
  }

  // ---- Messages ----
  public listMessages(filter?: { mailboxId?: string; folder?: string }): UnifiedEmailMessage[] {
    const all = this.readJson<UnifiedEmailMessage[]>(this.files.messages, []);
    return all
      .filter((m) => {
        if (filter?.mailboxId && m.mailboxId !== filter.mailboxId) return false;
        if (filter?.folder && filter.folder !== 'all' && m.folder !== filter.folder) return false;
        return true;
      })
      .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  }

  public getMessageById(id: string): UnifiedEmailMessage | null {
    return this.readJson<UnifiedEmailMessage[]>(this.files.messages, []).find((m) => m.id === id) || null;
  }

  public upsertMessages(incoming: UnifiedEmailMessage[]): { inserted: number; updated: number } {
    const list = this.readJson<UnifiedEmailMessage[]>(this.files.messages, []);
    let inserted = 0;
    let updated = 0;
    for (const msg of incoming) {
      const idx = list.findIndex(
        (x) =>
          x.id === msg.id ||
          (x.mailboxId === msg.mailboxId && x.providerMessageId === msg.providerMessageId)
      );
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...msg, id: list[idx].id };
        updated++;
      } else {
        list.unshift(msg);
        inserted++;
      }
    }
    this.writeJsonAtomic(this.files.messages, list.slice(0, 1500));
    return { inserted, updated };
  }

  public updateMessage(id: string, patch: Partial<UnifiedEmailMessage>): UnifiedEmailMessage | null {
    const list = this.readJson<UnifiedEmailMessage[]>(this.files.messages, []);
    const idx = list.findIndex((m) => m.id === id);
    if (idx < 0) return null;
    list[idx] = { ...list[idx], ...patch };
    this.writeJsonAtomic(this.files.messages, list);
    return list[idx];
  }

  // ---- Drafts ----
  public listDrafts(): EmailDraftRecord[] {
    return this.readJson<EmailDraftRecord[]>(this.files.drafts, []).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public getDraftById(id: string): EmailDraftRecord | null {
    return this.listDrafts().find((d) => d.id === id) || null;
  }

  public upsertDraft(draft: EmailDraftRecord): EmailDraftRecord {
    const list = this.readJson<EmailDraftRecord[]>(this.files.drafts, []);
    const idx = list.findIndex((d) => d.id === draft.id);
    if (idx >= 0) list[idx] = draft;
    else list.unshift(draft);
    this.writeJsonAtomic(this.files.drafts, list.slice(0, 500));
    return draft;
  }

  // ---- Follow-ups ----
  public listFollowUps(): EmailFollowUpRecord[] {
    return this.readJson<EmailFollowUpRecord[]>(this.files.followups, []).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public getFollowUpById(id: string): EmailFollowUpRecord | null {
    return this.listFollowUps().find((f) => f.id === id) || null;
  }

  public upsertFollowUp(fu: EmailFollowUpRecord): EmailFollowUpRecord {
    const list = this.readJson<EmailFollowUpRecord[]>(this.files.followups, []);
    const idx = list.findIndex((f) => f.id === fu.id);
    if (idx >= 0) list[idx] = fu;
    else list.unshift(fu);
    this.writeJsonAtomic(this.files.followups, list.slice(0, 500));
    return fu;
  }

  // ---- Policy ----
  public getPolicy(): EmailOfficePolicy {
    const saved = this.readJson<Partial<EmailOfficePolicy> | null>(this.files.policy, null);
    return { ...defaultEmailOfficePolicy(), ...(saved || {}) };
  }

  public savePolicy(policy: EmailOfficePolicy): EmailOfficePolicy {
    this.writeJsonAtomic(this.files.policy, policy);
    return policy;
  }

  // ---- Audit Logs ----
  public appendAuditLog(entry: Omit<EmailAuditLogEntry, 'id' | 'timestamp'>): EmailAuditLogEntry {
    const full: EmailAuditLogEntry = {
      id: `emaud-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    const list = this.readJson<EmailAuditLogEntry[]>(this.files.auditLogs, []);
    list.unshift(full);
    this.writeJsonAtomic(this.files.auditLogs, list.slice(0, 1000));
    return full;
  }

  public listAuditLogs(limit = 200): EmailAuditLogEntry[] {
    return this.readJson<EmailAuditLogEntry[]>(this.files.auditLogs, []).slice(0, Math.max(1, limit));
  }

  // ---- Health Errors & Webhook Idempotency ----
  public appendHealthError(entry: Omit<EmailHealthErrorEntry, 'id' | 'at'>): EmailHealthErrorEntry {
    const full: EmailHealthErrorEntry = {
      id: `emerr-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      at: new Date().toISOString(),
      ...entry,
    };
    const list = this.readJson<EmailHealthErrorEntry[]>(this.files.healthErrors, []);
    list.unshift(full);
    this.writeJsonAtomic(this.files.healthErrors, list.slice(0, 200));
    return full;
  }

  public listHealthErrors(limit = 50): EmailHealthErrorEntry[] {
    return this.readJson<EmailHealthErrorEntry[]>(this.files.healthErrors, []).slice(0, limit);
  }

  public recordProcessedEventIfNew(eventKey: string): boolean {
    const keys = this.readJson<string[]>(this.files.processedEvents, []);
    if (keys.includes(eventKey)) return false;
    keys.unshift(eventKey);
    this.writeJsonAtomic(this.files.processedEvents, keys.slice(0, 1500));
    return true;
  }
}
