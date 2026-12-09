import crypto from 'crypto';
import type {
  AppState,
  AppUser,
  ClientMaster,
  ComplianceDocument,
  EmailClassificationCategory,
  EmailClientMatchResult,
  EmailDraftCategory,
  EmailDraftRecord,
  EmailFollowUpRecord,
  EmailMailboxConnection,
  UnifiedEmailAttachment,
  UnifiedEmailMessage,
} from '../src/types';
import { EMAIL_DEPARTMENTS } from '../src/types/emailOffice';
import { resolveEffectiveAllowedClientCodes } from '../src/utils/accessGovernanceEngine';
import { syncSuiteDocToCentralRepo } from '../src/utils/documentRepositoryEngine';
import { sanitizeTextForAi } from './aiDlpGuard';
import { EmailOfficeStore } from './emailOfficeStore';

export type FetchLike = typeof fetch;

const PAN_RE = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g;
const GSTIN_RE = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
const TAN_RE = /\b[A-Z]{4}[0-9]{5}[A-Z]\b/g;
const DIN_REF_RE = /\b(?:ITBA\/[A-Z0-9\/-]+|DIN[:\s-]*[A-Z0-9\/-]{6,}|ZD[0-9]{10,}|GSTR-[1239][AB]?|FORM\s*(?:26AS|3CD|16A?|24Q|26Q|AOC-4|MGT-7))\b/gi;
const INR_AMOUNT_RE = /(?:₹|INR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
const DATE_RE = /\b(?:\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g;
const FY_RE = /\b(?:FY|AY|TY)\s*20[12][0-9][-–]?(?:20)?[23][0-9]\b/gi;

export async function fetchWithRetry(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit,
  maxAttempts = 2
): Promise<Response> {
  let lastErr: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchFn(url, init);
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        const retryHeader = Number(res.headers.get('retry-after') || '0');
        const waitMs = Math.min(2000, Math.max(250, retryHeader * 1000 || attempt * 400));
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 300));
        continue;
      }
    }
  }
  throw lastErr || new Error('Network request failed');
}

function decodeBase64Url(input: string): string {
  if (!input) return '';
  const norm = input.replace(/-/g, '+').replace(/_/g, '/');
  try {
    return Buffer.from(norm, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function stripHtmlTags(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function parseEmailAddressHeader(rawHeader: string): { name: string; email: string } {
  const s = String(rawHeader || '').trim();
  const match = s.match(/^(?:"?([^"<]*)"?\s*)?<([^>]+@[^>]+)>$/);
  if (match) {
    return { name: (match[1] || match[2]).trim(), email: match[2].trim().toLowerCase() };
  }
  const simple = s.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return { name: s.replace(simple?.[0] || '', '').trim() || simple?.[0] || 'Sender', email: (simple?.[0] || '').toLowerCase() };
}

function parseAddressListHeader(rawHeader: string): string[] {
  return String(rawHeader || '')
    .split(',')
    .map((p) => parseEmailAddressHeader(p).email)
    .filter(Boolean);
}

export function extractEmailIntelligence(params: {
  subject: string;
  bodyText: string;
  fromEmail: string;
  attachmentNames: string[];
}): {
  classification: EmailClassificationCategory;
  urgency: 'Critical' | 'High' | 'Normal' | 'Low';
  departmentLabels: string[];
  extractedRefs: UnifiedEmailMessage['extractedRefs'];
} {
  const combined = `${params.subject}\n${params.bodyText}\n${params.attachmentNames.join(' ')}`;
  const upper = combined.toUpperCase();
  const lower = combined.toLowerCase();

  const pans = Array.from(new Set(upper.match(PAN_RE) || []));
  const gstins = Array.from(new Set(upper.match(GSTIN_RE) || []));
  const tans = Array.from(new Set(upper.match(TAN_RE) || []));
  const dinOrRefNos = Array.from(new Set(combined.match(DIN_REF_RE) || [])).slice(0, 8);
  const dates = Array.from(new Set(combined.match(DATE_RE) || [])).slice(0, 8);
  const fyMatch = combined.match(FY_RE)?.[0];

  const amountsInr: number[] = [];
  for (const m of combined.matchAll(INR_AMOUNT_RE)) {
    const val = Number(String(m[1]).replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0) amountsInr.push(val);
  }

  let classification: EmailClassificationCategory = 'Uncertain / General';
  let urgency: 'Critical' | 'High' | 'Normal' | 'Low' = 'Normal';

  if (/\b(?:notice|148a|143\(2\)|show\s*cause|sec\s*73|sec\s*74|summons|asmt-10|drc-01|scrutiny)\b/i.test(lower)) {
    classification = 'Tax Notice';
    urgency = 'Critical';
  } else if (/\b(?:demand|intimation|143\(1\)|default|200a|201|late fee|penalty)\b/i.test(lower)) {
    classification = 'Demand / Intimation';
    urgency = 'High';
  } else if (/\b(?:refund|sanctioned|credited|bank account validation)\b/i.test(lower)) {
    classification = 'Refund Update';
    urgency = 'Normal';
  } else if (/\b(?:acknowledgement|itr-v|arn|filed successfully|e-verified|challan|bsrcode)\b/i.test(lower)) {
    classification = 'Filing Acknowledgement';
    urgency = 'Low';
  } else if (
    params.attachmentNames.length > 0 &&
    /\b(?:attached|enclosed|statement|trial balance|26as|ais|gstr|bank|invoice|bills|tally|doc)\b/i.test(lower)
  ) {
    classification = 'Client Document Submission';
    urgency = 'Normal';
  } else if (/\b(?:due date|last date|deadline|reminder|urgent|immediate)\b/i.test(lower)) {
    classification = 'Compliance Deadline';
    urgency = 'High';
  } else if (/\b(?:query|clarify|confirm|approve|review|mismatch|question)\b/i.test(lower)) {
    classification = 'Verification / Query';
    urgency = 'Normal';
  }

  const departmentLabels: string[] = [];
  if (/\b(?:itr|income tax|26as|ais|tis|143\(|148|capital gain|advance tax|44ab)\b/i.test(lower)) {
    departmentLabels.push('Income Tax');
  }
  if (/\b(?:gst|gstr|gstin|itc|e-way|e-invoice|drc|asmt|cmp-08)\b/i.test(lower) || gstins.length > 0) {
    departmentLabels.push('GST');
  }
  if (/\b(?:tds|tcs|24q|26q|27q|27eq|form 16|fvu|traces|tan)\b/i.test(lower) || tans.length > 0) {
    departmentLabels.push('TDS/TCS');
  }
  if (/\b(?:audit|3cd|caro|workpaper|udin|statutory audit|internal audit)\b/i.test(lower)) {
    departmentLabels.push('Audit & Assurance');
  }
  if (/\b(?:trial balance|ledger|voucher|balance sheet|profit & loss|tally|zoho|bank statement|brs)\b/i.test(lower)) {
    departmentLabels.push('Accounting');
  }
  if (/\b(?:roc|mca|aoc-4|mgt-7|dir-3|board resolution|cin)\b/i.test(lower)) {
    departmentLabels.push('ROC / Corporate');
  }
  if (/\b(?:payroll|salary|epf|esic|gratuity)\b/i.test(lower)) {
    departmentLabels.push('Payroll & HR');
  }
  if (/\b(?:fee|invoice|retainer|payment advice|bill)\b/i.test(lower)) {
    departmentLabels.push('Practice Admin & Billing');
  }
  if (departmentLabels.length === 0) {
    departmentLabels.push(EMAIL_DEPARTMENTS[0]);
  }

  return {
    classification,
    urgency,
    departmentLabels: Array.from(new Set(departmentLabels)),
    extractedRefs: {
      pans,
      gstins,
      tans,
      amountsInr: Array.from(new Set(amountsInr)).slice(0, 8),
      dates,
      dinOrRefNos,
      fyDetected: fyMatch ? fyMatch.toUpperCase().replace(/\s+/g, ' ') : undefined,
    },
  };
}

/**
 * Matches email safely to an authorized Client Master record.
 * Never auto-assigns confidential correspondence to a guessed client if multiple candidates exist
 * or evidence is only a weak partial name match.
 */
export function matchEmailToClientSafe(
  msg: Pick<UnifiedEmailMessage, 'fromEmail' | 'subject' | 'bodyText' | 'extractedRefs'>,
  clients: ClientMaster[]
): EmailClientMatchResult {
  const fromLower = String(msg.fromEmail || '').trim().toLowerCase();
  const textUpper = `${msg.subject}\n${msg.bodyText}`.toUpperCase();

  const scoreMap = new Map<string, { client: ClientMaster; by: Set<'Email' | 'PAN' | 'GSTIN' | 'TAN' | 'Context'>; score: number }>();

  const bump = (c: ClientMaster, method: 'Email' | 'PAN' | 'GSTIN' | 'TAN' | 'Context', weight: number) => {
    const existing = scoreMap.get(c.code) || { client: c, by: new Set(), score: 0 };
    existing.by.add(method);
    existing.score += weight;
    scoreMap.set(c.code, existing);
  };

  for (const c of clients) {
    if (c.archived) continue;
    const cEmail = String(c.email || '').trim().toLowerCase();
    if (cEmail && fromLower && cEmail === fromLower) {
      bump(c, 'Email', 80);
    }
    const cPan = String(c.pan || '').trim().toUpperCase();
    if (cPan && msg.extractedRefs.pans.includes(cPan)) {
      bump(c, 'PAN', 100);
    }
    const cGstin = String(c.gstin || '').trim().toUpperCase();
    if (cGstin && msg.extractedRefs.gstins.includes(cGstin)) {
      bump(c, 'GSTIN', 100);
    }
    const cTan = String(c.tan || '').trim().toUpperCase();
    if (cTan && msg.extractedRefs.tans.includes(cTan)) {
      bump(c, 'TAN', 95);
    }
    const cleanName = String(c.name || '').trim().toUpperCase();
    if (cleanName.length >= 6 && textUpper.includes(cleanName)) {
      bump(c, 'Context', 35);
    }
  }

  const ranked = Array.from(scoreMap.values()).sort((a, b) => b.score - a.score);
  if (ranked.length === 0) {
    return {
      status: 'Unmatched',
      confidence: 0,
      matchedBy: [],
      reason: 'No matching PAN, GSTIN, TAN, or registered client email found.',
    };
  }

  const top = ranked[0];
  const hasConflict = ranked.length > 1 && ranked[1].score >= 80;
  if (hasConflict) {
    return {
      status: 'Needs Manual Verification',
      confidence: 0.45,
      matchedBy: Array.from(top.by),
      candidateCodes: ranked.slice(0, 4).map((r) => r.client.code),
      reason: `Ambiguous identifiers matched multiple clients (${ranked.slice(0, 3).map((r) => r.client.code).join(', ')}). Manual verification required before filing.`,
    };
  }

  // Require strong verified evidence (PAN/GSTIN/TAN/Email >= 80). Weak context-only match stays Needs Manual Verification.
  if (top.score >= 80) {
    return {
      status: 'Verified Match',
      matchedClientCode: top.client.code,
      matchedClientName: top.client.name,
      confidence: Math.min(0.99, top.score / 120 + 0.25),
      matchedBy: Array.from(top.by),
      reason: `Verified via ${Array.from(top.by).join(' + ')}.`,
    };
  }

  return {
    status: 'Needs Manual Verification',
    matchedClientCode: top.client.code,
    matchedClientName: top.client.name,
    confidence: 0.5,
    matchedBy: Array.from(top.by),
    candidateCodes: [top.client.code],
    reason: 'Weak name match only; verify client manually before saving confidential documents.',
  };
}

export function classifyAttachmentToSubfolder(fileName: string, emailClassification: EmailClassificationCategory): {
  subfolder: string;
  suite: ComplianceDocument['suite'];
  docCategory: ComplianceDocument['category'];
} {
  const lower = fileName.toLowerCase().replace(/[_\-.]+/g, ' ');
  if (/\b(?:pan|aadhaar|aadhar|kyc|passport|incorporation)\b/.test(lower)) {
    return { subfolder: 'PAN & Aadhaar', suite: 'Common', docCategory: 'Other Supporting Doc' };
  }
  if (/\b(?:gst|gstr\s*\d*[ab]?|gstr2b|gstr3b|gstr1|2b|3b|e\s*invoice|eway)\b/.test(lower)) {
    return { subfolder: 'GST Registration & Returns', suite: 'GST', docCategory: 'GST JSON / Return' };
  }
  if (/\b(?:itr|26as|ais|tis|143|computation|advance tax)\b/.test(lower)) {
    return { subfolder: 'Income Tax Returns', suite: 'Income Tax', docCategory: 'ITR JSON / Ack' };
  }
  if (/\b(?:tds|tcs|24q|26q|27q|27eq|form\s*16|challan\s*281|fvu)\b/.test(lower)) {
    return { subfolder: 'TDS & TCS', suite: 'TDS/TCS', docCategory: 'Form 16 / 16A Batch' };
  }
  if (/\b(?:aoc\s*4|mgt\s*7|roc|mca|board|resolution)\b/.test(lower)) {
    return { subfolder: 'ROC & MCA Compliance', suite: 'Common', docCategory: 'Other Supporting Doc' };
  }
  if (/\b(?:audit|3cd|balance sheet|trial balance|financial|pnl|p&l)\b/.test(lower)) {
    return { subfolder: 'Audit & Financial Statements', suite: 'Accounting', docCategory: 'Audit Report' };
  }
  if (/\b(?:bank|statement|passbook|brs|hdfc|icici|sbi|axis|kotak)\b/.test(lower)) {
    return { subfolder: 'Bank Statements', suite: 'Banking', docCategory: 'Bank Statement' };
  }
  if (/\b(?:invoice|bill|voucher|debit note|credit note)\b/.test(lower)) {
    return { subfolder: 'Invoices & Bills', suite: 'Accounting', docCategory: 'Other Supporting Doc' };
  }
  if (/\b(?:payroll|salary|epf|esi)\b/.test(lower)) {
    return { subfolder: 'Payroll & Employee Records', suite: 'Accounting', docCategory: 'Other Supporting Doc' };
  }
  if (emailClassification === 'Tax Notice' || emailClassification === 'Demand / Intimation' || /\b(?:notice|order|intimation|reply)\b/.test(lower)) {
    return { subfolder: 'Notices & Correspondence', suite: 'Income Tax', docCategory: 'Notice & Order' };
  }
  return { subfolder: 'Other Supporting Documents', suite: 'Common', docCategory: 'Other Supporting Doc' };
}

/* ============================================================================
 * REAL GMAIL REST API ADAPTER (In-Memory Access Token Passed Per Request)
 * ========================================================================== */

export async function verifyGmailConnection(
  accessToken: string,
  fetchFn: FetchLike = fetch
): Promise<{ ok: boolean; email?: string; displayName?: string; historyId?: string; error?: string }> {
  if (!accessToken) {
    return { ok: false, error: 'Missing Gmail OAuth access token in session memory.' };
  }
  try {
    const profileRes = await fetchWithRetry(
      fetchFn,
      'https://gmail.googleapis.com/gmail/v1/users/me/profile',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!profileRes.ok) {
      const txt = await profileRes.text().catch(() => '');
      return { ok: false, error: `Gmail profile verification failed (HTTP ${profileRes.status}): ${txt.slice(0, 160)}` };
    }
    const profileJson: any = await profileRes.json();

    let displayName = '';
    try {
      const userRes = await fetchFn('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (userRes.ok) {
        const uJson: any = await userRes.json();
        displayName = String(uJson.name || '').trim();
      }
    } catch {
      // optional
    }

    return {
      ok: true,
      email: String(profileJson.emailAddress || '').toLowerCase(),
      displayName: displayName || String(profileJson.emailAddress || 'Gmail Mailbox'),
      historyId: profileJson.historyId ? String(profileJson.historyId) : undefined,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gmail connection verification error' };
  }
}

function extractGmailParts(payload: any): {
  bodyText: string;
  attachments: UnifiedEmailAttachment[];
} {
  let plain = '';
  let html = '';
  const attachments: UnifiedEmailAttachment[] = [];

  const walk = (part: any) => {
    if (!part) return;
    const mime = String(part.mimeType || '').toLowerCase();
    const filename = String(part.filename || '').trim();
    if (filename && part.body?.attachmentId) {
      attachments.push({
        id: `att-${part.body.attachmentId.slice(0, 16)}`,
        providerAttachmentId: String(part.body.attachmentId),
        fileName: filename,
        mimeType: mime || 'application/octet-stream',
        sizeBytes: Number(part.body.size || 0),
        scanStatus: 'Pending',
        ingestionStatus: 'Pending',
      });
    } else if (mime === 'text/plain' && part.body?.data && !plain) {
      plain = decodeBase64Url(part.body.data);
    } else if (mime === 'text/html' && part.body?.data && !html) {
      html = stripHtmlTags(decodeBase64Url(part.body.data));
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);
  return { bodyText: (plain || html || '').trim(), attachments };
}

export async function syncGmailMailboxMessages(params: {
  mailbox: EmailMailboxConnection;
  accessToken: string;
  clients: ClientMaster[];
  maxResults?: number;
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; messages: UnifiedEmailMessage[]; historyId?: string; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(
      30,
      Math.max(5, params.maxResults || 20)
    )}`;
    const listRes = await fetchWithRetry(fetchFn, listUrl, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!listRes.ok) {
      const errTxt = await listRes.text().catch(() => '');
      return { ok: false, messages: [], error: `Gmail list failed (HTTP ${listRes.status}): ${errTxt.slice(0, 160)}` };
    }
    const listJson: any = await listRes.json();
    const stubs: Array<{ id: string; threadId?: string }> = Array.isArray(listJson.messages)
      ? listJson.messages
      : [];

    const results: UnifiedEmailMessage[] = [];
    let latestHistoryId = params.mailbox.historyId;

    for (const stub of stubs) {
      const msgRes = await fetchWithRetry(
        fetchFn,
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(stub.id)}?format=full`,
        { headers: { Authorization: `Bearer ${params.accessToken}` } }
      );
      if (!msgRes.ok) continue;
      const raw: any = await msgRes.json();
      if (raw.historyId) latestHistoryId = String(raw.historyId);

      const headers: Array<{ name: string; value: string }> = raw.payload?.headers || [];
      const h = (name: string) =>
        headers.find((x) => x.name.toLowerCase() === name.toLowerCase())?.value || '';

      const fromParsed = parseEmailAddressHeader(h('From'));
      const toList = parseAddressListHeader(h('To'));
      const ccList = parseAddressListHeader(h('Cc'));
      const subject = h('Subject') || '(No Subject)';
      const dateRaw = h('Date');
      const receivedAt = dateRaw && !Number.isNaN(Date.parse(dateRaw))
        ? new Date(dateRaw).toISOString()
        : raw.internalDate
        ? new Date(Number(raw.internalDate)).toISOString()
        : new Date().toISOString();

      const labelIds: string[] = Array.isArray(raw.labelIds) ? raw.labelIds : [];
      const folder: UnifiedEmailMessage['folder'] = labelIds.includes('SPAM')
        ? 'spam'
        : labelIds.includes('DRAFT')
        ? 'drafts'
        : labelIds.includes('SENT')
        ? 'sent'
        : labelIds.includes('IMPORTANT') && !labelIds.includes('INBOX')
        ? 'important'
        : !labelIds.includes('INBOX')
        ? 'archived'
        : 'inbox';

      const { bodyText, attachments } = extractGmailParts(raw.payload);
      const intel = extractEmailIntelligence({
        subject,
        bodyText: bodyText || raw.snippet || '',
        fromEmail: fromParsed.email,
        attachmentNames: attachments.map((a) => a.fileName),
      });

      const baseMsg: UnifiedEmailMessage = {
        id: `gm-${params.mailbox.id}-${raw.id}`,
        mailboxId: params.mailbox.id,
        provider: 'gmail',
        providerMessageId: String(raw.id),
        threadId: String(raw.threadId || raw.id),
        folder,
        subject,
        fromName: fromParsed.name,
        fromEmail: fromParsed.email,
        to: toList,
        cc: ccList,
        receivedAt,
        snippet: String(raw.snippet || bodyText.slice(0, 160)),
        bodyText: bodyText || String(raw.snippet || ''),
        isRead: !labelIds.includes('UNREAD'),
        isStarred: labelIds.includes('STARRED'),
        departmentLabels: intel.departmentLabels,
        classification: intel.classification,
        urgency: intel.urgency,
        clientMatch: { status: 'Unmatched', confidence: 0, matchedBy: [], reason: '' },
        extractedRefs: intel.extractedRefs,
        attachments,
        syncedAt: new Date().toISOString(),
      };
      baseMsg.clientMatch = matchEmailToClientSafe(baseMsg, params.clients);
      results.push(baseMsg);
    }

    return { ok: true, messages: results, historyId: latestHistoryId };
  } catch (err: any) {
    return { ok: false, messages: [], error: err?.message || 'Gmail sync failed' };
  }
}

export async function sendGmailMessage(params: {
  accessToken: string;
  fromEmail: string;
  to: string[];
  cc?: string[];
  subject: string;
  bodyText: string;
  threadId?: string;
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; providerMessageId?: string; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    const lines = [
      `From: ${params.fromEmail}`,
      `To: ${params.to.join(', ')}`,
      params.cc && params.cc.length > 0 ? `Cc: ${params.cc.join(', ')}` : '',
      `Subject: ${params.subject.replace(/[\r\n]+/g, ' ')}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      params.bodyText,
    ]
      .filter((l, idx) => idx === 6 || Boolean(l))
      .join('\r\n');

    const raw = encodeBase64Url(lines);
    const res = await fetchWithRetry(
      fetchFn,
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          raw,
          ...(params.threadId ? { threadId: params.threadId } : {}),
        }),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: `Gmail send failed (HTTP ${res.status}): ${txt.slice(0, 180)}` };
    }
    const json: any = await res.json();
    return { ok: true, providerMessageId: String(json.id || '') };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gmail send error' };
  }
}

export async function modifyGmailMessageStatus(params: {
  accessToken: string;
  providerMessageId: string;
  action: 'mark_read' | 'mark_unread' | 'archive' | 'star' | 'trash';
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    if (params.action === 'trash') {
      const res = await fetchWithRetry(
        fetchFn,
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(params.providerMessageId)}/trash`,
        { method: 'POST', headers: { Authorization: `Bearer ${params.accessToken}` } }
      );
      if (!res.ok) return { ok: false, error: `Gmail trash failed (HTTP ${res.status})` };
      return { ok: true };
    }
    const addLabelIds: string[] = [];
    const removeLabelIds: string[] = [];
    if (params.action === 'mark_read') removeLabelIds.push('UNREAD');
    if (params.action === 'mark_unread') addLabelIds.push('UNREAD');
    if (params.action === 'archive') removeLabelIds.push('INBOX');
    if (params.action === 'star') addLabelIds.push('STARRED');

    const res = await fetchWithRetry(
      fetchFn,
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(params.providerMessageId)}/modify`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ addLabelIds, removeLabelIds }),
      }
    );
    if (!res.ok) return { ok: false, error: `Gmail modify failed (HTTP ${res.status})` };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Gmail modify error' };
  }
}

/* ============================================================================
 * REAL MICROSOFT GRAPH API ADAPTER (Encrypted Vault Token + Refresh Flow)
 * ========================================================================== */

export async function getValidOutlookAccessToken(
  store: EmailOfficeStore,
  mailbox: EmailMailboxConnection,
  fetchFn: FetchLike = fetch
): Promise<{ ok: boolean; accessToken?: string; error?: string }> {
  const tokens = store.getOutlookTokens(mailbox.id);
  if (!tokens?.accessToken) {
    return { ok: false, error: 'Outlook OAuth token missing. Reconnect Microsoft 365 account.' };
  }
  // Refresh automatically if within 120 seconds of expiry
  if (tokens.expiresAt && Date.now() > tokens.expiresAt - 120_000) {
    if (!tokens.refreshToken || !process.env.MICROSOFT_CLIENT_ID || !process.env.MICROSOFT_CLIENT_SECRET) {
      return { ok: false, error: 'Outlook access token expired and refresh credentials unavailable.' };
    }
    const tenantId = mailbox.tenantId || process.env.MICROSOFT_TENANT_ID || 'common';
    const body = new URLSearchParams({
      client_id: process.env.MICROSOFT_CLIENT_ID,
      client_secret: process.env.MICROSOFT_CLIENT_SECRET,
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });
    const res = await fetchWithRetry(
      fetchFn,
      `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      }
    );
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      return { ok: false, error: json.error_description || `Token refresh failed (HTTP ${res.status})` };
    }
    store.saveOutlookTokens(mailbox.id, {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || tokens.refreshToken,
      expiresAt: Date.now() + Number(json.expires_in || 3600) * 1000,
    });
    return { ok: true, accessToken: json.access_token };
  }
  return { ok: true, accessToken: tokens.accessToken };
}

export async function verifyOutlookConnection(
  accessToken: string,
  fetchFn: FetchLike = fetch
): Promise<{ ok: boolean; email?: string; displayName?: string; error?: string }> {
  try {
    const res = await fetchWithRetry(fetchFn, 'https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: `Microsoft Graph verification failed (HTTP ${res.status}): ${txt.slice(0, 160)}` };
    }
    const me: any = await res.json();
    const email = String(me.mail || me.userPrincipalName || '').toLowerCase();
    return {
      ok: Boolean(email),
      email,
      displayName: String(me.displayName || email || 'Microsoft 365 Mailbox'),
      ...(email ? {} : { error: 'Microsoft Graph /me returned no email address.' }),
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Microsoft Graph verification failed' };
  }
}

export async function syncOutlookMailboxMessages(params: {
  mailbox: EmailMailboxConnection;
  accessToken: string;
  clients: ClientMaster[];
  top?: number;
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; messages: UnifiedEmailMessage[]; deltaLink?: string; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    const url = `https://graph.microsoft.com/v1.0/me/messages?$top=${Math.min(30, Math.max(5, params.top || 20))}&$orderby=receivedDateTime desc&$expand=attachments($select=id,name,contentType,size,isInline)`;
    const res = await fetchWithRetry(fetchFn, url, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, messages: [], error: `Outlook sync failed (HTTP ${res.status}): ${txt.slice(0, 160)}` };
    }
    const data: any = await res.json();
    const items: any[] = Array.isArray(data.value) ? data.value : [];
    const results: UnifiedEmailMessage[] = [];

    for (const raw of items) {
      const fromAddr = raw.from?.emailAddress || {};
      const subject = String(raw.subject || '(No Subject)');
      const bodyRaw =
        raw.body?.contentType?.toLowerCase() === 'html'
          ? stripHtmlTags(raw.body?.content || '')
          : String(raw.body?.content || raw.bodyPreview || '');

      const attachments: UnifiedEmailAttachment[] = Array.isArray(raw.attachments)
        ? raw.attachments
            .filter((a: any) => !a.isInline)
            .map((a: any) => ({
              id: `oatt-${String(a.id).slice(0, 16)}`,
              providerAttachmentId: String(a.id),
              fileName: String(a.name || 'attachment'),
              mimeType: String(a.contentType || 'application/octet-stream'),
              sizeBytes: Number(a.size || 0),
              scanStatus: 'Pending' as const,
              ingestionStatus: 'Pending' as const,
            }))
        : [];

      const intel = extractEmailIntelligence({
        subject,
        bodyText: bodyRaw,
        fromEmail: String(fromAddr.address || '').toLowerCase(),
        attachmentNames: attachments.map((a) => a.fileName),
      });

      const msg: UnifiedEmailMessage = {
        id: `ol-${params.mailbox.id}-${raw.id}`,
        mailboxId: params.mailbox.id,
        provider: 'outlook',
        providerMessageId: String(raw.id),
        threadId: String(raw.conversationId || raw.id),
        folder: raw.isDraft ? 'drafts' : 'inbox',
        subject,
        fromName: String(fromAddr.name || fromAddr.address || 'Sender'),
        fromEmail: String(fromAddr.address || '').toLowerCase(),
        to: (raw.toRecipients || []).map((r: any) => String(r.emailAddress?.address || '').toLowerCase()).filter(Boolean),
        cc: (raw.ccRecipients || []).map((r: any) => String(r.emailAddress?.address || '').toLowerCase()).filter(Boolean),
        receivedAt: String(raw.receivedDateTime || new Date().toISOString()),
        sentAt: raw.sentDateTime ? String(raw.sentDateTime) : undefined,
        snippet: String(raw.bodyPreview || bodyRaw.slice(0, 160)),
        bodyText: bodyRaw || String(raw.bodyPreview || ''),
        isRead: Boolean(raw.isRead),
        isStarred: raw.flag?.flagStatus === 'flagged',
        departmentLabels: intel.departmentLabels,
        classification: intel.classification,
        urgency: intel.urgency,
        clientMatch: { status: 'Unmatched', confidence: 0, matchedBy: [], reason: '' },
        extractedRefs: intel.extractedRefs,
        attachments,
        syncedAt: new Date().toISOString(),
      };
      msg.clientMatch = matchEmailToClientSafe(msg, params.clients);
      results.push(msg);
    }

    return { ok: true, messages: results, deltaLink: data['@odata.deltaLink'] };
  } catch (err: any) {
    return { ok: false, messages: [], error: err?.message || 'Outlook Graph sync failed' };
  }
}

export async function sendOutlookMessage(params: {
  accessToken: string;
  to: string[];
  cc?: string[];
  subject: string;
  bodyText: string;
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    const res = await fetchWithRetry(fetchFn, 'https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          subject: params.subject,
          body: { contentType: 'Text', content: params.bodyText },
          toRecipients: params.to.map((addr) => ({ emailAddress: { address: addr } })),
          ...(params.cc && params.cc.length > 0
            ? { ccRecipients: params.cc.map((addr) => ({ emailAddress: { address: addr } })) }
            : {}),
        },
        saveToSentItems: true,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: `Outlook sendMail failed (HTTP ${res.status}): ${txt.slice(0, 180)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Outlook send failed' };
  }
}

export async function modifyOutlookMessageStatus(params: {
  accessToken: string;
  providerMessageId: string;
  action: 'mark_read' | 'mark_unread' | 'archive' | 'star' | 'trash';
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    const encodedId = encodeURIComponent(params.providerMessageId);
    if (params.action === 'mark_read' || params.action === 'mark_unread') {
      const res = await fetchWithRetry(fetchFn, `https://graph.microsoft.com/v1.0/me/messages/${encodedId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isRead: params.action === 'mark_read' }),
      });
      if (!res.ok) return { ok: false, error: `Outlook update read status failed (HTTP ${res.status})` };
      return { ok: true };
    }
    if (params.action === 'archive' || params.action === 'trash') {
      const destinationId = params.action === 'archive' ? 'archive' : 'deleteditems';
      const res = await fetchWithRetry(fetchFn, `https://graph.microsoft.com/v1.0/me/messages/${encodedId}/move`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ destinationId }),
      });
      if (!res.ok) return { ok: false, error: `Outlook move failed (HTTP ${res.status})` };
      return { ok: true };
    }
    if (params.action === 'star') {
      const res = await fetchWithRetry(fetchFn, `https://graph.microsoft.com/v1.0/me/messages/${encodedId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ flag: { flagStatus: 'flagged' } }),
      });
      if (!res.ok) return { ok: false, error: `Outlook flag failed (HTTP ${res.status})` };
      return { ok: true };
    }
    return { ok: false, error: 'Unsupported Outlook action' };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Outlook modify failed' };
  }
}

/* ============================================================================
 * ATTACHMENT COLLECTION -> CENTRAL DOCUMENT REPOSITORY (VERSIONED & DEDUPED)
 * ========================================================================== */

export function ingestAttachmentIntoState(params: {
  state: AppState;
  message: UnifiedEmailMessage;
  attachment: UnifiedEmailAttachment;
  fileBytes: Buffer;
  clientCode: string;
  fy: string;
  actorName: string;
  policyMaxBytes?: number;
  allowedExtensions?: string[];
}): {
  ok: boolean;
  status: UnifiedEmailAttachment['ingestionStatus'];
  docId?: string;
  subfolder?: string;
  sha256?: string;
  note: string;
  nextState?: AppState;
} {
  const maxBytes = params.policyMaxBytes || 15 * 1024 * 1024;
  const extMatch = params.attachment.fileName.toLowerCase().match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';
  const allowed = params.allowedExtensions || [
    '.pdf',
    '.xlsx',
    '.xls',
    '.csv',
    '.json',
    '.xml',
    '.docx',
    '.doc',
    '.png',
    '.jpg',
    '.jpeg',
    '.txt',
  ];

  if (ext && !allowed.includes(ext)) {
    return {
      ok: false,
      status: 'Needs Classification',
      note: `Blocked unsupported/risky file extension (${ext}).`,
    };
  }
  if (params.fileBytes.length > maxBytes) {
    return {
      ok: false,
      status: 'Error',
      note: `Attachment exceeds policy limit (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    };
  }

  const sha256 = crypto.createHash('sha256').update(params.fileBytes).digest('hex');
  const existingCentral = params.state.centralDocuments || [];
  const dup = existingCentral.find(
    (d) => d.sha256Hash === sha256 && d.clientCode.toUpperCase() === params.clientCode.toUpperCase()
  );
  if (dup) {
    return {
      ok: true,
      status: 'Duplicate Skipped',
      docId: dup.id,
      subfolder: dup.subfolderName,
      sha256,
      note: `Duplicate skipped (SHA-256 matched existing document ${dup.fileName}).`,
    };
  }

  const route = classifyAttachmentToSubfolder(params.attachment.fileName, params.message.classification);
  const existingDocs = params.state.documents || [];
  const priorVersions = existingDocs.filter(
    (d) =>
      d.code.toUpperCase() === params.clientCode.toUpperCase() &&
      d.fy === params.fy &&
      (d.fileName || '').toLowerCase() === params.attachment.fileName.toLowerCase()
  );
  const nextVersion = priorVersions.length > 0 ? Math.max(...priorVersions.map((d) => d.version || 1)) + 1 : 1;

  const docId = `eddoc-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const docRecord: ComplianceDocument = {
    id: docId,
    code: params.clientCode,
    suite: route.suite,
    fy: params.fy,
    q: 'Annual',
    form: route.docCategory,
    category: route.docCategory,
    title: `${params.attachment.fileName} (via ${params.message.provider.toUpperCase()} Email)`,
    refNo: sha256.slice(0, 12).toUpperCase(),
    docDate: nowIso.slice(0, 10),
    fileName: params.attachment.fileName,
    fileSize: `${Math.max(1, Math.round(params.fileBytes.length / 1024))} KB`,
    version: nextVersion,
    status: 'Pending Review',
    remarks: `Auto-collected by ${params.actorName} from ${params.message.fromEmail} · Subject: ${params.message.subject}`,
    updatedAt: nowIso,
  };

  const inlinePreviewDataUrl =
    params.fileBytes.length <= 2 * 1024 * 1024
      ? `data:${params.attachment.mimeType || 'application/octet-stream'};base64,${params.fileBytes.toString('base64')}`
      : undefined;

  let nextState: AppState = {
    ...params.state,
    documents: [docRecord, ...existingDocs],
  };
  nextState = syncSuiteDocToCentralRepo(nextState, docRecord, `${params.actorName} (Email Agent)`);
  // Stamp SHA-256 onto synced central document for future deduplication
  nextState = {
    ...nextState,
    centralDocuments: (nextState.centralDocuments || []).map((cd) =>
      cd.id === docId || (cd.fileName === docRecord.fileName && cd.clientCode === params.clientCode && cd.versionNumber === nextVersion)
        ? {
            ...cd,
            sha256Hash: sha256,
            subfolderName: route.subfolder,
            ...(inlinePreviewDataUrl ? { localPreviewDataUrl: inlinePreviewDataUrl } : {}),
          }
        : cd
    ),
  };

  return {
    ok: true,
    status: 'Saved to Repository',
    docId,
    subfolder: route.subfolder,
    sha256,
    note: `Saved v${nextVersion} to ${route.subfolder} (SHA-256 verified).`,
    nextState,
  };
}

/* ============================================================================
 * AI EMAIL DRAFTING (12 CA-OFFICE CATEGORIES) & SAFETY GUARD
 * ========================================================================== */

export function isDraftSafeForAutoSend(
  draft: Pick<EmailDraftRecord, 'category' | 'subject' | 'bodyText'>,
  allowedCategories: EmailDraftCategory[],
  blockedKeywords: string[]
): { safe: boolean; reason?: string } {
  if (!allowedCategories.includes(draft.category)) {
    return { safe: false, reason: `Category "${draft.category}" always requires manual CA review/approval.` };
  }
  const combined = `${draft.subject}\n${draft.bodyText}`.toLowerCase();
  const hit = blockedKeywords.find((kw) => combined.includes(kw.toLowerCase()));
  if (hit) {
    return {
      safe: false,
      reason: `Auto-send blocked because message references sensitive legal/notice/demand term ("${hit}").`,
    };
  }
  return { safe: true };
}

export async function generateCaOfficeEmailDraft(params: {
  category: EmailDraftCategory;
  client?: ClientMaster | null;
  fy: string;
  firmName: string;
  senderName: string;
  contextNotes?: string;
  replyToMessage?: UnifiedEmailMessage | null;
}): Promise<{ subject: string; bodyText: string; usedGemini: boolean }> {
  const clientName = params.client?.name || 'Valued Client';
  const clientCode = params.client?.code || '';
  const fyLabel = params.fy || '2026-27';

  const fallbackTemplates: Record<EmailDraftCategory, { subject: string; body: string }> = {
    'Missing Document Request': {
      subject: `[Action Required] Pending Statutory Documents for FY ${fyLabel} — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nAs part of our ongoing statutory compliance for FY ${fyLabel}${clientCode ? ` (Client Ref: ${clientCode})` : ''}, the following documents are still pending for reconciliation and filing:\n\n1. Updated Bank Statements (full FY / recent quarter)\n2. Sales & Purchase Register / GSTR-2B reconciliation extracts\n3. TDS Deduction & Challan details / Form 16A copies\n${params.contextNotes ? `\nSpecific Note: ${params.contextNotes}\n` : ''}\nKindly share PDF/Excel copies at your earliest convenience so we can complete verification ahead of due dates.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Monthly Compliance Reminder': {
      subject: `Monthly Statutory Compliance Reminder (GST / TDS) — FY ${fyLabel} — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nThis is a gentle monthly reminder to share your GST sales/purchase invoices and TDS payment particulars by the 7th/10th of the month to ensure timely challan remittance and return filing without interest or late fee.\n${params.contextNotes ? `\nAdditional Remarks: ${params.contextNotes}\n` : ''}\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'GST Query / Reconciliation Follow-up': {
      subject: `GST ITC & GSTR-2B Reconciliation Clarifications — FY ${fyLabel} — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nDuring GSTR-2B vs Purchase Register reconciliation for FY ${fyLabel}, we observed supplier mismatches / missing invoices requiring confirmation before claiming Input Tax Credit.\n${params.contextNotes ? `\nDetails Observed:\n${params.contextNotes}\n` : ''}\nPlease confirm supplier GSTIN/invoice status at the earliest.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'ITR Filing Update / Clarification': {
      subject: `Income Tax Return & AIS/26AS Review — FY ${fyLabel} — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nWe have reviewed your AIS, TIS, and Form 26AS particulars for FY ${fyLabel} under the applicable Income Tax regime.\n${params.contextNotes ? `\nClarifications Required:\n${params.contextNotes}\n` : ''}\nKindly review and confirm so we can finalize the tax computation for partner approval.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'TDS Mismatch / Default Follow-up': {
      subject: `TDS Deductee / Challan Verification Required — FY ${fyLabel} — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nPlease review the pending TDS deductee PAN verification / challan mapping items for FY ${fyLabel} to prevent Section 206AA higher deduction or Form 26AS mismatch.\n${params.contextNotes ? `\nSpecific Items:\n${params.contextNotes}\n` : ''}\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Tax Notice Acknowledgement / Clarification': {
      subject: `Update on Statutory Notice & Draft Response Preparation — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nWe acknowledge receipt of the statutory communication and have logged its reference and response deadline in our Tax Litigation Desk.\n${params.contextNotes ? `\nSummary & Required Evidence:\n${params.contextNotes}\n` : ''}\nPlease note: Final submission will be made only after Partner review and written client authorization.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Document Receipt Confirmation': {
      subject: `Documents Received & Indexed in Practice Repository — ${clientName} (FY ${fyLabel})`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nWe confirm receipt of the documents shared for FY ${fyLabel}. They have been verified and filed in your structured compliance folder.\n${params.contextNotes ? `\nIndexed Summary: ${params.contextNotes}\n` : ''}\nWe will update you once verification is complete.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Fee / Invoice Reminder': {
      subject: `Professional Fee Statement & Payment Reminder — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nPlease find this as a polite follow-up regarding our pending professional fee invoice.\n${params.contextNotes ? `\nInvoice Particulars: ${params.contextNotes}\n` : ''}\nKindly let us know once remittance is scheduled.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Audit Working Paper Request': {
      subject: `Audit Working Papers & Trial Balance Schedule Request — FY ${fyLabel} — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nFor our audit and Form 3CD / Schedule III verification for FY ${fyLabel}, kindly provide fixed asset additions, closing stock valuation, MSME supplier ageing (Sec 43B(h)), and related-party confirmations.\n${params.contextNotes ? `\nSpecific Schedules:\n${params.contextNotes}\n` : ''}\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Signature / Approval Request': {
      subject: `Sign-off & Verification Request Before Filing — ${clientName} (FY ${fyLabel})`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nThe draft working and summary statement for FY ${fyLabel} are ready for your review and written confirmation prior to statutory filing.\n${params.contextNotes ? `\nSummary for Sign-Off:\n${params.contextNotes}\n` : ''}\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Appointment / Hearing Scheduling': {
      subject: `Scheduling Review Call / Statutory Hearing Discussion — ${clientName}`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nWe would like to schedule a brief review call regarding upcoming statutory deliverables / hearing timelines.\n${params.contextNotes ? `\nProposed Agenda & Slots:\n${params.contextNotes}\n` : ''}\nPlease confirm your preferred time.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
    'Client Clarification Reply': {
      subject: params.replyToMessage ? `Re: ${params.replyToMessage.subject}` : `Clarification Update — ${clientName} (FY ${fyLabel})`,
      body: `Dear ${params.client?.contactPerson || clientName},\n\nThank you for your email. Based on our examination of your records for FY ${fyLabel}:\n\n${params.contextNotes || '[Insert verified professional response here]'}\n\nPlease feel free to reply if any further clarification is required.\n\nWarm regards,\n${params.senderName}\n${params.firmName}`,
    },
  };

  const tpl = fallbackTemplates[params.category] || fallbackTemplates['Client Clarification Reply'];

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { subject: tpl.subject, bodyText: tpl.body, usedGemini: false };
  }

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const redactedNotes = sanitizeTextForAi(params.contextNotes || '').sanitizedText;
    const redactedOrig = params.replyToMessage
      ? sanitizeTextForAi(params.replyToMessage.bodyText.slice(0, 1200)).sanitizedText
      : '';

    const prompt = [
      `Draft a concise, formal Indian Chartered Accountant practice email in category "${params.category}".`,
      `Firm: ${params.firmName} | Sender: ${params.senderName} | FY: ${fyLabel}.`,
      `Client Label: ${clientName} (${clientCode || 'Ref'}).`,
      redactedOrig ? `Incoming message snippet (redacted PII): ${redactedOrig}` : '',
      redactedNotes ? `Additional instructions: ${redactedNotes}` : '',
      `Never admit tax demands or provide final legal opinion without Partner sign-off.`,
      `Return strictly plain text: first line "SUBJECT: <subject>", then blank line, then email body.`,
    ]
      .filter(Boolean)
      .join('\n');

    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
    });
    const text = (resp.text || '').trim();
    const subjectMatch = text.match(/^SUBJECT:\s*(.+)$/im);
    if (subjectMatch) {
      const subject = subjectMatch[1].trim();
      const bodyText = text.replace(/^SUBJECT:\s*.+$/im, '').trim();
      if (bodyText.length > 20) {
        return { subject, bodyText, usedGemini: true };
      }
    }
    return { subject: tpl.subject, bodyText: tpl.body, usedGemini: false };
  } catch {
    return { subject: tpl.subject, bodyText: tpl.body, usedGemini: false };
  }
}

export function evaluateFollowUpOnNewMessage(
  followUps: EmailFollowUpRecord[],
  msg: UnifiedEmailMessage
): EmailFollowUpRecord[] {
  const clientCode = msg.clientMatch.status === 'Verified Match' ? msg.clientMatch.matchedClientCode : undefined;
  const fromLower = msg.fromEmail.toLowerCase();
  const updated: EmailFollowUpRecord[] = [];
  const now = new Date().toISOString();

  for (const fu of followUps) {
    if (fu.status !== 'Active' && fu.status !== 'Escalated to CA') continue;
    const sameEmail = fromLower && fu.toEmail.toLowerCase() === fromLower;
    const sameClient = clientCode && fu.clientCode.toUpperCase() === clientCode.toUpperCase();
    if (sameEmail || sameClient) {
      updated.push({
        ...fu,
        status: msg.attachments.length > 0 ? 'Stopped - Documents Completed' : 'Stopped - Reply Received',
        stopReason: `Auto-stopped upon receiving client email "${msg.subject}" (${msg.attachments.length} attachment(s)).`,
        history: [
          {
            at: now,
            event: `Auto-stopped (${msg.attachments.length > 0 ? 'attachments received' : 'reply received'} from ${msg.fromEmail})`,
            actor: 'Email Follow-Up Agent',
          },
          ...fu.history,
        ],
        updatedAt: now,
      });
    }
  }
  return updated;
}

export async function fetchEmailAttachmentBinary(params: {
  provider: 'gmail' | 'outlook';
  accessToken: string;
  providerMessageId: string;
  providerAttachmentId: string;
  fetchFn?: FetchLike;
}): Promise<{ ok: boolean; bytes?: Buffer; error?: string }> {
  const fetchFn = params.fetchFn || fetch;
  try {
    if (params.provider === 'gmail') {
      const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
        params.providerMessageId
      )}/attachments/${encodeURIComponent(params.providerAttachmentId)}`;
      const res = await fetchWithRetry(fetchFn, url, {
        headers: { Authorization: `Bearer ${params.accessToken}` },
      });
      if (!res.ok) return { ok: false, error: `Gmail attachment fetch failed (HTTP ${res.status})` };
      const json: any = await res.json();
      const rawData = String(json.data || '').replace(/-/g, '+').replace(/_/g, '/');
      if (!rawData) return { ok: false, error: 'Gmail attachment returned empty payload.' };
      return { ok: true, bytes: Buffer.from(rawData, 'base64') };
    }
    const url = `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(
      params.providerMessageId
    )}/attachments/${encodeURIComponent(params.providerAttachmentId)}`;
    const res = await fetchWithRetry(fetchFn, url, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!res.ok) return { ok: false, error: `Outlook attachment fetch failed (HTTP ${res.status})` };
    const json: any = await res.json();
    if (!json.contentBytes) return { ok: false, error: 'Outlook attachment contains no contentBytes.' };
    return { ok: true, bytes: Buffer.from(String(json.contentBytes), 'base64') };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed fetching email attachment bytes' };
  }
}

export function resolveVisibleMailboxesForUser(
  user: AppUser | any,
  mailboxes: EmailMailboxConnection[],
  assignedMailboxIds: string[]
): EmailMailboxConnection[] {
  const role = String(user?.roleCategory || user?.role || '');
  if (role === 'Admin' || role === 'Super Admin' || assignedMailboxIds.includes('*')) {
    return mailboxes;
  }
  const allowed = new Set(assignedMailboxIds);
  return mailboxes.filter(
    (m) =>
      allowed.has(m.id) ||
      (Array.isArray(m.assignedUserIds) && m.assignedUserIds.includes(user.id))
  );
}

export function filterMessagesByUserScope(params: {
  user: any;
  state: AppState;
  messages: UnifiedEmailMessage[];
  mailboxes: EmailMailboxConnection[];
  assignedMailboxIds: string[];
  allowedClientScopeOnly: boolean;
}): UnifiedEmailMessage[] {
  const role = String(params.user?.roleCategory || params.user?.role || '');
  const isAdmin = role === 'Admin' || role === 'Super Admin';
  const visibleSet = new Set(
    resolveVisibleMailboxesForUser(params.user, params.mailboxes, params.assignedMailboxIds).map((m) => m.id)
  );
  const mailboxAllowed = (mboxId: string) =>
    isAdmin || params.assignedMailboxIds.includes('*') || visibleSet.has(mboxId);

  const clientScope = resolveEffectiveAllowedClientCodes(params.user, params.state);

  return params.messages.filter((m) => {
    if (!mailboxAllowed(m.mailboxId)) return false;
    if (!isAdmin && params.allowedClientScopeOnly && clientScope !== 'ALL') {
      if (m.clientMatch.status === 'Verified Match' && m.clientMatch.matchedClientCode) {
        return clientScope.has(m.clientMatch.matchedClientCode.toUpperCase());
      }
      return false;
    }
    return true;
  });
}
