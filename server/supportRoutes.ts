import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type SupportPlatform =
  | 'Microsoft Teams'
  | 'AnyDesk'
  | 'UltraViewer'
  | 'Voice Discussion'
  | 'Video Discussion'
  | 'Screen Sharing';

export type SupportRequestStatus =
  | 'REQUEST SUBMITTED'
  | 'PENDING REVIEW'
  | 'SESSION SCHEDULED'
  | 'IN PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type SupportPriority = 'Low' | 'Normal' | 'High' | 'Urgent';

export interface StoredSupportRequest {
  id: string;
  requestNumber: string;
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
  status: SupportRequestStatus;
  source: 'Internal Workspace' | 'Welcome Portal' | 'Public Client URL';
  remoteIdHint?: string;
  consentAcknowledged: boolean;
  assignedTo?: string;
  meetingUrl?: string;
  internalNotes?: string;
  trackerPin: string;
  dedupeHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSupportConfig {
  teamsMeetingUrl: string;
  supportHours: string;
  updatedAt?: string;
  updatedBy?: string;
}

interface SupportStoreData {
  config: StoredSupportConfig;
  requests: StoredSupportRequest[];
}

const VALID_PLATFORMS = new Set<SupportPlatform>([
  'Microsoft Teams',
  'AnyDesk',
  'UltraViewer',
  'Voice Discussion',
  'Video Discussion',
  'Screen Sharing',
]);

const VALID_STATUSES = new Set<SupportRequestStatus>([
  'REQUEST SUBMITTED',
  'PENDING REVIEW',
  'SESSION SCHEDULED',
  'IN PROGRESS',
  'COMPLETED',
  'CANCELLED',
]);

const VALID_PRIORITIES = new Set<SupportPriority>(['Low', 'Normal', 'High', 'Urgent']);

function sanitizeText(raw: unknown, maxLen = 400): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isSafeHttpsUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || /^127\.|^0\.0\.0\.0|^10\.|^192\.168\./.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function maskRemoteId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `***-${clean.slice(-4)}`;
}

function maskPersonOrCompany(raw: string): string {
  const s = raw.trim();
  if (!s) return '***';
  const words = s.split(/\s+/);
  return words
    .map((w) => {
      if (w.length <= 2) return `${w[0]}*`;
      return `${w.slice(0, 2)}${'*'.repeat(Math.min(4, w.length - 2))}${w.length > 5 ? w.slice(-1) : ''}`;
    })
    .join(' ');
}

function normalizeMobileDigits(raw: string): string {
  const d = raw.replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email);
}

export function registerSupportRoutes(
  app: express.Express,
  deps: {
    dataDir: string;
    requireAuth: (req: express.Request, res: express.Response) => any | null;
    getFirmPublicMeta: () => { name: string; tagline: string };
    onNewSupportNotification?: (reqSummary: {
      requestNumber: string;
      clientName: string;
      preferredMethod: string;
      source: string;
    }) => void;
  }
) {
  const supportFile = path.resolve(deps.dataDir, 'support_requests.json');

  function loadStore(): SupportStoreData {
    try {
      if (fs.existsSync(supportFile)) {
        const raw = fs.readFileSync(supportFile, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            config: {
              teamsMeetingUrl: String(parsed.config?.teamsMeetingUrl || ''),
              supportHours: String(
                parsed.config?.supportHours || 'Mon–Sat · 10:00 AM to 6:30 PM IST'
              ),
              updatedAt: parsed.config?.updatedAt,
              updatedBy: parsed.config?.updatedBy,
            },
            requests: Array.isArray(parsed.requests) ? parsed.requests : [],
          };
        }
      }
    } catch (e) {
      console.error('[Support] Failed to load support store:', e);
    }
    return {
      config: {
        teamsMeetingUrl: '',
        supportHours: 'Mon–Sat · 10:00 AM to 6:30 PM IST',
      },
      requests: [],
    };
  }

  function saveStore(store: SupportStoreData): void {
    try {
      if (!fs.existsSync(deps.dataDir)) {
        fs.mkdirSync(deps.dataDir, { recursive: true });
      }
      fs.writeFileSync(supportFile, JSON.stringify(store, null, 2), 'utf-8');
    } catch (e) {
      console.error('[Support] Failed to save support store:', e);
    }
  }

  // Sliding-window in-memory rate limiter for abuse protection
  const rateBuckets = new Map<string, number[]>();
  function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const prev = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (prev.length >= maxRequests) {
      rateBuckets.set(key, prev);
      return false;
    }
    prev.push(now);
    rateBuckets.set(key, prev);
    return true;
  }

  function getClientIp(req: express.Request): string {
    const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return xf || req.ip || 'unknown';
  }

  function buildPublicSafeStatus(r: StoredSupportRequest) {
    const exposeMeetingUrl =
      r.status === 'SESSION SCHEDULED' || r.status === 'IN PROGRESS' ? r.meetingUrl || '' : '';
    return {
      requestNumber: r.requestNumber,
      clientNameMasked: maskPersonOrCompany(r.clientName),
      contactPersonMasked: maskPersonOrCompany(r.contactPerson),
      preferredMethod: r.preferredMethod,
      subject: r.subject,
      preferredDate: r.preferredDate || '',
      preferredTime: r.preferredTime || '',
      priority: r.priority,
      status: r.status,
      assignedTo: r.assignedTo ? r.assignedTo.split(' ')[0] : '',
      meetingUrl: exposeMeetingUrl,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  function generateRequestNumber(existing: StoredSupportRequest[]): string {
    const now = new Date();
    const ym = `${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const existingNums = new Set(existing.map((r) => r.requestNumber));
    for (let i = 0; i < 10; i++) {
      const rand = crypto.randomInt(100000, 999999);
      const candidate = `SUP-${ym}-${rand}`;
      if (!existingNums.has(candidate)) return candidate;
    }
    return `SUP-${ym}-${Date.now().toString().slice(-6)}`;
  }

  function handleCreateRequest(
    req: express.Request,
    res: express.Response,
    source: StoredSupportRequest['source'],
    skipRateLimit = false
  ) {
    if (!skipRateLimit) {
      const ip = getClientIp(req);
      if (!checkRateLimit(`create:${ip}`, 8, 15 * 60 * 1000)) {
        res.status(429).json({
          success: false,
          error: 'Too many support requests from this connection. Please wait 15 minutes before submitting another.',
        });
        return;
      }
    }

    const body = req.body || {};

    // Reject attempts to send unattended remote access passwords
    if (
      body.remotePassword ||
      body.unattendedPassword ||
      body.accessPassword ||
      body.password
    ) {
      res.status(400).json({
        success: false,
        error:
          'Security policy: Never enter or transmit AnyDesk, UltraViewer, or system passwords. Only explicit session requests are accepted.',
      });
      return;
    }

    const clientName = sanitizeText(body.clientName, 140);
    const contactPerson = sanitizeText(body.contactPerson, 120);
    const email = sanitizeText(body.email, 160).toLowerCase();
    const mobile = sanitizeText(body.mobile, 24);
    const clientCode =
      source === 'Public Client URL'
        ? sanitizeText(body.clientCode, 32).replace(/[^a-zA-Z0-9_-]/g, '')
        : sanitizeText(body.clientCode, 32);
    const preferredMethod = sanitizeText(body.preferredMethod, 40) as SupportPlatform;
    const subject = sanitizeText(body.subject, 180);
    const description = sanitizeText(body.description, 1500);
    const preferredDate = sanitizeText(body.preferredDate, 20);
    const preferredTime = sanitizeText(body.preferredTime, 20);
    const priority = (VALID_PRIORITIES.has(body.priority) ? body.priority : 'Normal') as SupportPriority;
    const consentAcknowledged = Boolean(body.consentAcknowledged);
    const rawRemoteId = sanitizeText(body.remoteIdHint, 40);

    if (!clientName || clientName.length < 2) {
      res.status(400).json({ success: false, error: 'Client / Company Name is required.' });
      return;
    }
    if (!contactPerson || contactPerson.length < 2) {
      res.status(400).json({ success: false, error: 'Contact Person name is required.' });
      return;
    }
    if (!email && !mobile) {
      res.status(400).json({
        success: false,
        error: 'Provide at least an Email address or Mobile number so the team can respond.',
      });
      return;
    }
    if (email && !isValidEmail(email)) {
      res.status(400).json({ success: false, error: 'Please enter a valid Email address.' });
      return;
    }
    if (mobile && normalizeMobileDigits(mobile).length < 10) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid 10-digit Mobile number.',
      });
      return;
    }
    if (!VALID_PLATFORMS.has(preferredMethod)) {
      res.status(400).json({ success: false, error: 'Select a valid discussion / assistance method.' });
      return;
    }
    if (!subject || subject.length < 3) {
      res.status(400).json({ success: false, error: 'Subject / Issue summary is required.' });
      return;
    }
    if (
      (preferredMethod === 'AnyDesk' ||
        preferredMethod === 'UltraViewer' ||
        preferredMethod === 'Screen Sharing') &&
      !consentAcknowledged
    ) {
      res.status(400).json({
        success: false,
        error: 'Explicit client consent acknowledgement is mandatory before requesting remote or screen-sharing assistance.',
      });
      return;
    }

    const store = loadStore();
    const contactKey = email || normalizeMobileDigits(mobile);
    const dedupeInput = `${contactKey}|${preferredMethod}|${subject.toLowerCase()}|${preferredDate}`;
    const dedupeHash = crypto.createHash('sha256').update(dedupeInput).digest('hex').slice(0, 24);

    const tenMinsAgo = Date.now() - 10 * 60 * 1000;
    const duplicate = store.requests.find(
      (r) =>
        r.dedupeHash === dedupeHash &&
        r.status !== 'CANCELLED' &&
        r.status !== 'COMPLETED' &&
        new Date(r.createdAt).getTime() >= tenMinsAgo
    );
    if (duplicate) {
      res.status(409).json({
        success: false,
        duplicate: true,
        existingRequestNumber: duplicate.requestNumber,
        error: `Duplicate request prevented: A similar support request (${duplicate.requestNumber}) was already submitted recently.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const requestNumber = generateRequestNumber(store.requests);
    const trackerPin = String(crypto.randomInt(100000, 999999));

    const newReq: StoredSupportRequest = {
      id: `sup-${crypto.randomUUID().slice(0, 12)}`,
      requestNumber,
      clientName,
      contactPerson,
      email,
      mobile,
      clientCode: clientCode || undefined,
      preferredMethod,
      subject,
      description,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredTime || undefined,
      priority,
      status: 'REQUEST SUBMITTED',
      source,
      remoteIdHint: rawRemoteId ? maskRemoteId(rawRemoteId) : undefined,
      consentAcknowledged: Boolean(consentAcknowledged),
      trackerPin,
      dedupeHash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.requests = [newReq, ...store.requests].slice(0, 500);
    saveStore(store);

    deps.onNewSupportNotification?.({
      requestNumber,
      clientName,
      preferredMethod,
      source,
    });

    res.status(201).json({
      success: true,
      requestNumber,
      trackerPin,
      status: newReq.status,
      submittedAt: nowIso,
      notificationMode: 'in_app',
      request: buildPublicSafeStatus(newReq),
      message: `Support request ${requestNumber} submitted cleanly and queued for staff review.`,
    });
  }

  // =========================================================================
  // PUBLIC / ISOLATED ENDPOINTS (NEVER ACCESS INTERNAL CLIENT / TAX DATA)
  // =========================================================================

  app.get('/api/support/public/config', (_req, res) => {
    const store = loadStore();
    const meta = deps.getFirmPublicMeta();
    const safeTeamsUrl = isSafeHttpsUrl(store.config.teamsMeetingUrl)
      ? store.config.teamsMeetingUrl
      : '';
    res.json({
      success: true,
      config: {
        firmName: meta.name,
        firmTagline: meta.tagline,
        teamsMeetingUrl: safeTeamsUrl,
        teamsConfigured: Boolean(safeTeamsUrl),
        supportHours: store.config.supportHours || 'Mon–Sat · 10:00 AM to 6:30 PM IST',
      },
    });
  });

  app.post('/api/support/public/requests', (req, res) => {
    const requestedSource =
      req.body?.source === 'Welcome Portal' ? 'Welcome Portal' : 'Public Client URL';
    handleCreateRequest(req, res, requestedSource, false);
  });

  app.post('/api/support/public/status', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`status:${ip}`, 25, 15 * 60 * 1000)) {
      res.status(429).json({
        success: false,
        error: 'Too many status lookup attempts. Please wait a few minutes before retrying.',
      });
      return;
    }

    const requestNumber = sanitizeText(req.body?.requestNumber, 32).toUpperCase();
    const verification = sanitizeText(req.body?.verification, 160).trim();
    if (!requestNumber || !verification) {
      res.status(400).json({
        success: false,
        error: 'Both Support Request Number and Verification (Tracker PIN, Email, or Mobile) are required.',
      });
      return;
    }

    const store = loadStore();
    const matched = store.requests.find((r) => r.requestNumber.toUpperCase() === requestNumber);
    if (!matched) {
      res.status(404).json({
        success: false,
        error: 'Support request not found. Verify the Request Number and tracking PIN/contact details.',
      });
      return;
    }

    const vLower = verification.toLowerCase();
    const vDigits = normalizeMobileDigits(verification);
    const pinMatch = matched.trackerPin === verification;
    const emailMatch = Boolean(matched.email && matched.email.toLowerCase() === vLower);
    const mobileMatch = Boolean(
      matched.mobile && vDigits.length >= 10 && normalizeMobileDigits(matched.mobile) === vDigits
    );

    if (!pinMatch && !emailMatch && !mobileMatch) {
      res.status(403).json({
        success: false,
        error: 'Verification failed. Enter the 6-digit Tracker PIN or the registered Email/Mobile.',
      });
      return;
    }

    res.json({
      success: true,
      request: buildPublicSafeStatus(matched),
    });
  });

  // =========================================================================
  // AUTHENTICATED INTERNAL & ADMINISTRATOR SUPPORT ENDPOINTS
  // =========================================================================

  app.post('/api/support/internal/requests', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    handleCreateRequest(req, res, 'Internal Workspace', true);
  });

  app.get('/api/support/admin/requests', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'Admin') {
      res.status(403).json({
        success: false,
        error: 'Administrator privileges are required to view internal support records and notes.',
      });
      return;
    }
    const store = loadStore();
    res.json({
      success: true,
      config: store.config,
      requests: store.requests,
    });
  });

  app.get('/api/support/admin/summary', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    const store = loadStore();
    const openCount = store.requests.filter(
      (r) => r.status !== 'COMPLETED' && r.status !== 'CANCELLED'
    ).length;
    res.json({
      success: true,
      openCount,
      newCount: store.requests.filter((r) => r.status === 'REQUEST SUBMITTED').length,
      canManage: user.role === 'Admin',
    });
  });

  app.put('/api/support/admin/config', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'Admin') {
      res.status(403).json({
        success: false,
        error: 'Only Administrators can configure Microsoft Teams links or support settings.',
      });
      return;
    }

    const rawUrl = sanitizeText(req.body?.teamsMeetingUrl, 500);
    if (rawUrl && !isSafeHttpsUrl(rawUrl)) {
      res.status(400).json({
        success: false,
        error: 'Invalid meeting URL. Only valid external HTTPS links (e.g. https://teams.microsoft.com/...) are allowed.',
      });
      return;
    }

    const supportHours = sanitizeText(req.body?.supportHours, 120) || 'Mon–Sat · 10:00 AM to 6:30 PM IST';
    const store = loadStore();
    store.config = {
      teamsMeetingUrl: rawUrl,
      supportHours,
      updatedAt: new Date().toISOString(),
      updatedBy: user.name || user.username || 'Admin',
    };
    saveStore(store);

    res.json({
      success: true,
      config: store.config,
      message: rawUrl
        ? 'Microsoft Teams meeting link saved securely.'
        : 'Microsoft Teams meeting link cleared.',
    });
  });

  app.patch('/api/support/admin/requests/:id', (req, res) => {
    const user = deps.requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'Admin') {
      res.status(403).json({
        success: false,
        error: 'Only Administrators can update support request status, assignments, or internal notes.',
      });
      return;
    }

    const id = sanitizeText(req.params.id, 60);
    const store = loadStore();
    const idx = store.requests.findIndex((r) => r.id === id);
    if (idx < 0) {
      res.status(404).json({ success: false, error: 'Support request not found.' });
      return;
    }

    const current = store.requests[idx];
    const body = req.body || {};

    let nextStatus = current.status;
    if (body.status !== undefined) {
      const candidate = sanitizeText(body.status, 32) as SupportRequestStatus;
      if (!VALID_STATUSES.has(candidate)) {
        res.status(400).json({ success: false, error: 'Invalid support request status.' });
        return;
      }
      nextStatus = candidate;
    }

    let nextMeetingUrl = current.meetingUrl || '';
    if (body.meetingUrl !== undefined) {
      const u = sanitizeText(body.meetingUrl, 500);
      if (u && !isSafeHttpsUrl(u)) {
        res.status(400).json({
          success: false,
          error: 'Meeting link must be a valid external HTTPS URL.',
        });
        return;
      }
      nextMeetingUrl = u;
    }

    const updated: StoredSupportRequest = {
      ...current,
      status: nextStatus,
      assignedTo:
        body.assignedTo !== undefined ? sanitizeText(body.assignedTo, 100) : current.assignedTo,
      preferredDate:
        body.preferredDate !== undefined
          ? sanitizeText(body.preferredDate, 20)
          : current.preferredDate,
      preferredTime:
        body.preferredTime !== undefined
          ? sanitizeText(body.preferredTime, 20)
          : current.preferredTime,
      meetingUrl: nextMeetingUrl || undefined,
      internalNotes:
        body.internalNotes !== undefined
          ? sanitizeText(body.internalNotes, 2000)
          : current.internalNotes,
      updatedAt: new Date().toISOString(),
    };

    store.requests[idx] = updated;
    saveStore(store);

    res.json({
      success: true,
      request: updated,
      message: `Support request ${updated.requestNumber} updated (${updated.status}).`,
    });
  });
}
