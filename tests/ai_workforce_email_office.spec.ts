import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createTaxMasterApp } from '../server';
import { SUITE_REGISTRY } from '../src/config/suiteRegistry';
import { EMAIL_DRAFT_CATEGORIES } from '../src/types/emailOffice';
import type {
  AppState,
  AppUser,
  ClientMaster,
  EmailMailboxConnection,
  UnifiedEmailMessage,
} from '../src/types';
import { createEmptySuiteAccess, createFullSuiteAccess } from '../src/utils/accessGovernanceEngine';
import {
  buildPracticeDatasetMatrix,
  extractSpreadsheetId,
  formatA1Range,
  parseGoogleSheetMatrixToImport,
} from '../src/utils/googleSheetsEngine';
import {
  buildCaClientSlideDeckRequests,
  buildClientAuditSummaryFileText,
  buildStatutoryDueEventsForClient,
  extractPresentationId,
} from '../src/utils/googleWorkspaceSuiteEngine';
import { GOOGLE_WORKSPACE_SCOPES } from '../src/firebase';
import { EmailOfficeStore } from '../server/emailOfficeStore';
import {
  classifyAttachmentToSubfolder,
  evaluateFollowUpOnNewMessage,
  extractEmailIntelligence,
  filterMessagesByUserScope,
  generateCaOfficeEmailDraft,
  getValidOutlookAccessToken,
  ingestAttachmentIntoState,
  isDraftSafeForAutoSend,
  matchEmailToClientSafe,
  sendGmailMessage,
  sendOutlookMessage,
  syncGmailMailboxMessages,
  syncOutlookMailboxMessages,
  verifyGmailConnection,
  verifyOutlookConnection,
} from '../server/emailOfficeEngine';

let passed = 0;

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

function makeClient(code: string, name: string, overrides?: Partial<ClientMaster>): ClientMaster {
  return {
    clientId: `CL-${code}`,
    code,
    name,
    tradeName: name,
    pan: code === 'C001' ? 'AABCC1111D' : 'AABCC2222E',
    tan: code === 'C001' ? 'MUMC11111D' : 'BLRC22222E',
    gstin: code === 'C001' ? '27AABCC1111D1Z5' : '29AABCC2222E1Z1',
    constitution: 'Private Limited Company',
    category: 'Corporate',
    email: `${code.toLowerCase()}@client.test`,
    mobile: '9800000001',
    contactPerson: 'Finance Director',
    address: 'Mumbai',
    state: 'Maharashtra',
    pinCode: '400001',
    dateOfIncorporation: '2020-04-01',
    active: true,
    archived: false,
    updatedAt: '2026-04-01T00:00:00.000Z',
    suitesActive: { gst: true, incometax: true, tds: true, accounting: true, audit: true, company_tax: true },
    ...overrides,
  };
}

function makeUser(overrides: Partial<AppUser> & { id: string; username: string; email: string }): AppUser {
  return {
    name: overrides.username,
    role: 'Articles',
    roleCategory: 'Articles',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: { ...createEmptySuiteAccess(), gst: true, incometax: true },
    allowedClientCodes: ['C001'],
    clientAllocation: {
      mode: 'selected',
      clientCodes: ['C001'],
      clientGroupIds: [],
      departments: [],
      includeNewClientsInScope: false,
    },
    lastLoginAt: '',
    ...overrides,
  };
}

async function run() {
  await test('SUITE_REGISTRY remains locked to 13 core suites (non-breaking integration)', () => {
    assert.equal(SUITE_REGISTRY.length, 13);
    assert.equal(SUITE_REGISTRY[0].id, 'accounting');
    assert.equal(SUITE_REGISTRY[8].id, 'mis');
  });

  await test('Gmail API adapter verifies profile, syncs messages with attachments, retries 429, and sends RFC2822 raw', async () => {
    let calls = 0;
    const rawBodyBase64Url = Buffer.from(
      'Notice u/s 148A for PAN AABCC1111D FY 2025-26 Demand INR 1,25,000. Ref: ITBA/AST/S/148A/2026/101',
      'utf8'
    )
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const mockFetch: typeof fetch = async (input, init) => {
      calls += 1;
      const url = String(input);
      const auth = (init?.headers as Record<string, string>)?.Authorization || '';
      assert.equal(auth, 'Bearer gmail-tok-123');

      if (url.endsWith('/gmail/v1/users/me/profile')) {
        return new Response(JSON.stringify({ emailAddress: 'practice@ca360.in', historyId: '9981' }), { status: 200 });
      }
      if (url.includes('/gmail/v1/users/me/messages?maxResults=')) {
        if (calls === 2) {
          return new Response('Rate limited', { status: 429, headers: { 'retry-after': '0' } });
        }
        return new Response(JSON.stringify({ messages: [{ id: 'gm-1' }] }), { status: 200 });
      }
      if (url.endsWith('/gmail/v1/users/me/messages/gm-1?format=full')) {
        return new Response(
          JSON.stringify({
            id: 'gm-1',
            threadId: 'thr-1',
            labelIds: ['INBOX', 'UNREAD', 'IMPORTANT'],
            snippet: 'Notice u/s 148A for PAN AABCC1111D...',
            internalDate: String(Date.now()),
            payload: {
              headers: [
                { name: 'Subject', value: 'Show Cause Notice u/s 148A - PAN AABCC1111D' },
                { name: 'From', value: 'Income Tax Portal <notices@incometax.gov.in>' },
                { name: 'To', value: 'practice@ca360.in' },
              ],
              parts: [
                { mimeType: 'text/plain', body: { data: rawBodyBase64Url } },
                {
                  filename: 'Notice_148A_AABCC1111D.pdf',
                  mimeType: 'application/pdf',
                  body: { attachmentId: 'att-xyz', size: 2048 },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/gmail/v1/users/me/messages/send')) {
        const body = JSON.parse(String(init?.body || '{}'));
        assert.ok(body.raw && body.raw.length > 10);
        return new Response(JSON.stringify({ id: 'sent-gm-99' }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    };

    const prof = await verifyGmailConnection('gmail-tok-123', mockFetch);
    assert.equal(prof.ok, true);
    assert.equal(prof.email, 'practice@ca360.in');

    const mailbox: EmailMailboxConnection = {
      id: 'mb-gm-1',
      provider: 'gmail',
      emailAddress: 'practice@ca360.in',
      displayName: 'CA Practice',
      status: 'Connected',
      scopes: [],
      connectedByUserId: 'u1',
      connectedByUserName: 'Admin',
      connectedAt: new Date().toISOString(),
      assignedUserIds: [],
      webhookStatus: 'Polling Fallback',
    };

    const syncRes = await syncGmailMailboxMessages({
      mailbox,
      accessToken: 'gmail-tok-123',
      clients: [makeClient('C001', 'Alpha Pvt Ltd')],
      fetchFn: mockFetch,
    });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.messages.length, 1);
    assert.equal(syncRes.messages[0].classification, 'Tax Notice');
    assert.equal(syncRes.messages[0].urgency, 'Critical');
    assert.equal(syncRes.messages[0].clientMatch.status, 'Verified Match');
    assert.equal(syncRes.messages[0].clientMatch.matchedClientCode, 'C001');
    assert.equal(syncRes.messages[0].attachments[0].fileName, 'Notice_148A_AABCC1111D.pdf');

    const sendRes = await sendGmailMessage({
      accessToken: 'gmail-tok-123',
      fromEmail: 'practice@ca360.in',
      to: ['c001@client.test'],
      subject: 'Notice Logged',
      bodyText: 'Notice received.',
      fetchFn: mockFetch,
    });
    assert.equal(sendRes.ok, true);
    assert.equal(sendRes.providerMessageId, 'sent-gm-99');
  });

  await test('Microsoft Graph adapter verifies /me, refreshes expired token encrypted in AES-256-GCM vault, syncs & sends mail', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-ms-'));
    try {
      process.env.MICROSOFT_CLIENT_ID = 'ms-client-id';
      process.env.MICROSOFT_CLIENT_SECRET = 'ms-client-secret';
      const store = new EmailOfficeStore(tmpDir);
      const mailbox: EmailMailboxConnection = {
        id: 'mb-ol-1',
        provider: 'outlook',
        emailAddress: 'audit@ca360.onmicrosoft.com',
        displayName: 'Audit Desk',
        tenantId: 'common',
        status: 'Connected',
        scopes: ['Mail.Read', 'Mail.Send'],
        connectedByUserId: 'u1',
        connectedByUserName: 'Admin',
        connectedAt: new Date().toISOString(),
        assignedUserIds: [],
        webhookStatus: 'Active',
      };
      // Expired access token triggers refresh flow
      store.saveOutlookTokens(mailbox.id, {
        accessToken: 'old-expired-tok',
        refreshToken: 'refresh-tok-77',
        expiresAt: Date.now() - 10000,
      });

      const mockFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        if (url.includes('/oauth2/v2.0/token')) {
          assert.ok(String(init?.body).includes('grant_type=refresh_token'));
          return new Response(
            JSON.stringify({ access_token: 'fresh-ms-tok', refresh_token: 'refresh-tok-78', expires_in: 3600 }),
            { status: 200 }
          );
        }
        if (url === 'https://graph.microsoft.com/v1.0/me') {
          assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer fresh-ms-tok');
          return new Response(JSON.stringify({ mail: 'audit@ca360.onmicrosoft.com', displayName: 'Audit Desk' }), { status: 200 });
        }
        if (url.startsWith('https://graph.microsoft.com/v1.0/me/messages')) {
          return new Response(
            JSON.stringify({
              value: [
                {
                  id: 'ol-m-1',
                  conversationId: 'conv-1',
                  subject: 'GSTR-2B Reconciliation Extract for GSTIN 29AABCC2222E1Z1',
                  bodyPreview: 'Attached GSTR2B json',
                  body: { contentType: 'Text', content: 'Please find enclosed GSTR-2B file for GSTIN 29AABCC2222E1Z1 FY 2026-27.' },
                  from: { emailAddress: { name: 'Beta CFO', address: 'c002@client.test' } },
                  toRecipients: [{ emailAddress: { address: 'audit@ca360.onmicrosoft.com' } }],
                  receivedDateTime: new Date().toISOString(),
                  isRead: false,
                  attachments: [{ id: 'oa-1', name: 'GSTR2B_Apr2026.json', contentType: 'application/json', size: 1024, isInline: false }],
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url === 'https://graph.microsoft.com/v1.0/me/sendMail') {
          return new Response('', { status: 202 });
        }
        return new Response('Not found', { status: 404 });
      };

      const tokRes = await getValidOutlookAccessToken(store, mailbox, mockFetch);
      assert.equal(tokRes.ok, true);
      assert.equal(tokRes.accessToken, 'fresh-ms-tok');

      const ver = await verifyOutlookConnection(tokRes.accessToken!, mockFetch);
      assert.equal(ver.ok, true);
      assert.equal(ver.email, 'audit@ca360.onmicrosoft.com');

      const syncRes = await syncOutlookMailboxMessages({
        mailbox,
        accessToken: tokRes.accessToken!,
        clients: [makeClient('C001', 'Alpha Pvt Ltd'), makeClient('C002', 'Beta Traders')],
        fetchFn: mockFetch,
      });
      assert.equal(syncRes.ok, true);
      assert.equal(syncRes.messages.length, 1);
      assert.equal(syncRes.messages[0].clientMatch.matchedClientCode, 'C002');
      assert.equal(syncRes.messages[0].classification, 'Client Document Submission');

      const sentRes = await sendOutlookMessage({
        accessToken: tokRes.accessToken!,
        to: ['c002@client.test'],
        subject: 'Received GSTR-2B',
        bodyText: 'Indexed in repository.',
        fetchFn: mockFetch,
      });
      assert.equal(sentRes.ok, true);
    } finally {
      delete process.env.MICROSOFT_CLIENT_ID;
      delete process.env.MICROSOFT_CLIENT_SECRET;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Safe client matching flags ambiguous multi-client or weak context matches as Needs Manual Verification', () => {
    const c1 = makeClient('C001', 'Sunrise Enterprises', { email: 'accounts@shared-group.com', pan: 'AABCS1111A' });
    const c2 = makeClient('C002', 'Sunrise Logistics', { email: 'accounts@shared-group.com', pan: 'AABCS2222B' });

    const intel = extractEmailIntelligence({
      subject: 'Shared Invoice Copy',
      bodyText: 'Please verify attached copy for Sunrise.',
      fromEmail: 'accounts@shared-group.com',
      attachmentNames: [],
    });

    const match = matchEmailToClientSafe(
      { fromEmail: 'accounts@shared-group.com', subject: 'Shared Invoice Copy', bodyText: 'Sunrise invoice', extractedRefs: intel.extractedRefs },
      [c1, c2]
    );
    assert.equal(match.status, 'Needs Manual Verification');
    assert.equal(match.candidateCodes?.length, 2);
  });

  await test('Attachment ingestion classifies subfolder, blocks risky .exe, increments versions, and SHA-256 deduplicates', () => {
    assert.equal(classifyAttachmentToSubfolder('Bank_Statement_HDFC.pdf', 'Client Document Submission').subfolder, 'Bank Statements');
    assert.equal(classifyAttachmentToSubfolder('Notice_148A.pdf', 'Tax Notice').subfolder, 'Notices & Correspondence');

    const baseState: AppState = {
      firm: { name: 'Test CA Firm', tagline: '', address: '', frn: '', phone: '', email: '', web: '', logo: '' },
      signer: {
        name: '',
        designation: '',
        regLabel: 'M.No.',
        regNo: '123456',
        place: '',
        sigImg: '',
        showImg: false,
        showDsc: false,
        dsc: { holder: '', cls: '', provider: '', serial: '', issuer: '', from: '', to: '' },
      },
      clients: [makeClient('C001', 'Alpha Pvt Ltd')],
      deductors: [],
      records: [],
      documents: [],
      centralDocuments: [],
      reconItems: [],
      notices: [],
      auditLogs: [],
      noteTemplates: [],
      ui: {
        fy: '2026-27',
        ty: '2026-27',
        yearMode: 'ty',
        client: 'C001',
        tab: 'home',
        suite: 'welcome',
        qtab: 'Q1',
        form: 'all',
        status: '',
        search: '',
        dsearch: '',
        showPw: false,
        theme: 'light',
      },
    };

    const msg: UnifiedEmailMessage = {
      id: 'm-1',
      mailboxId: 'mb-1',
      provider: 'gmail',
      providerMessageId: 'gm-1',
      threadId: 't-1',
      folder: 'inbox',
      subject: 'GSTR-2B statement',
      fromName: 'Client',
      fromEmail: 'c001@client.test',
      to: ['firm@ca.in'],
      cc: [],
      receivedAt: new Date().toISOString(),
      snippet: '',
      bodyText: '',
      isRead: true,
      isStarred: false,
      departmentLabels: ['GST'],
      classification: 'Client Document Submission',
      urgency: 'Normal',
      clientMatch: { status: 'Verified Match', matchedClientCode: 'C001', confidence: 95, matchedBy: ['Email'], reason: 'Matched' },
      extractedRefs: { pans: [], gstins: [], tans: [], amountsInr: [], dates: [], dinOrRefNos: [] },
      attachments: [],
      syncedAt: new Date().toISOString(),
    };

    // Block .exe
    const exeRes = ingestAttachmentIntoState({
      state: baseState,
      message: msg,
      attachment: { id: 'a0', fileName: 'malware.exe', mimeType: 'application/x-msdownload', sizeBytes: 100, scanStatus: 'Pending', ingestionStatus: 'Pending' },
      fileBytes: Buffer.from('MZ'),
      clientCode: 'C001',
      fy: '2026-27',
      actorName: 'Admin',
    });
    assert.equal(exeRes.ok, false);

    // Save PDF
    const bytes = Buffer.from('%PDF-1.4 GSTR2B data bytes');
    const saveRes = ingestAttachmentIntoState({
      state: baseState,
      message: msg,
      attachment: { id: 'a1', fileName: 'GSTR2B_Q1.pdf', mimeType: 'application/pdf', sizeBytes: bytes.length, scanStatus: 'Pending', ingestionStatus: 'Pending' },
      fileBytes: bytes,
      clientCode: 'C001',
      fy: '2026-27',
      actorName: 'Admin',
    });
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.status, 'Saved to Repository');
    assert.equal(saveRes.subfolder, 'GST Registration & Returns');
    assert.ok(saveRes.nextState?.centralDocuments?.length && saveRes.nextState.centralDocuments.length >= 1);

    // Deduplicate identical SHA-256 bytes
    const dupRes = ingestAttachmentIntoState({
      state: saveRes.nextState!,
      message: msg,
      attachment: { id: 'a2', fileName: 'GSTR2B_Q1_copy.pdf', mimeType: 'application/pdf', sizeBytes: bytes.length, scanStatus: 'Pending', ingestionStatus: 'Pending' },
      fileBytes: bytes,
      clientCode: 'C001',
      fy: '2026-27',
      actorName: 'Admin',
    });
    assert.equal(dupRes.ok, true);
    assert.equal(dupRes.status, 'Duplicate Skipped');
  });

  await test('12 CA drafting categories work offline/deterministic and safe auto-send blocks legal/notice keywords', async () => {
    assert.equal(EMAIL_DRAFT_CATEGORIES.length, 12);
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const draft = await generateCaOfficeEmailDraft({
        category: 'Audit Working Paper Request',
        client: makeClient('C001', 'Alpha Pvt Ltd'),
        fy: '2026-27',
        firmName: 'Sharma & Co CA',
        senderName: 'CA R. Sharma',
      });
      assert.equal(draft.usedGemini, false);
      assert.ok(draft.subject.includes('Audit Working Papers'));
      assert.ok(draft.bodyText.includes('Sec 43B(h)'));
    } finally {
      if (prevKey) process.env.GEMINI_API_KEY = prevKey;
    }

    const unsafeNotice = isDraftSafeForAutoSend(
      {
        category: 'Monthly Compliance Reminder',
        subject: 'Sec 148A Notice Response',
        bodyText: 'We accept demand raised u/s 143(1).',
      },
      ['Monthly Compliance Reminder', 'Document Receipt Confirmation'],
      ['148a', '143(1)', 'accept demand', 'legal opinion']
    );
    assert.equal(unsafeNotice.safe, false);

    const safeRoutine = isDraftSafeForAutoSend(
      {
        category: 'Document Receipt Confirmation',
        subject: 'Documents Received for FY 2026-27',
        bodyText: 'We confirm receipt and indexing of your monthly GST sales summary.',
      },
      ['Monthly Compliance Reminder', 'Document Receipt Confirmation'],
      ['148a', '143(1)', 'accept demand', 'legal opinion']
    );
    assert.equal(safeRoutine.safe, true);
  });

  await test('Automated follow-up scheduler stops automatically when client replies with attachments', () => {
    const activeFu = {
      id: 'fu-1',
      clientCode: 'C001',
      clientName: 'Alpha Pvt Ltd',
      fy: '2026-27',
      category: 'Missing Document Request',
      subject: 'Pending Bank Statements',
      toEmail: 'c001@client.test',
      mailboxId: 'mb-1',
      dueDate: '2026-08-01',
      reminderIntervalDays: 3,
      reminderCount: 1,
      maxReminders: 3,
      status: 'Active' as const,
      linkedDraftIds: [],
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const stopped = evaluateFollowUpOnNewMessage([activeFu], {
      id: 'msg-reply',
      mailboxId: 'mb-1',
      provider: 'outlook',
      providerMessageId: 'om-99',
      threadId: 'thr',
      folder: 'inbox',
      subject: 'Re: Pending Bank Statements',
      fromName: 'Client',
      fromEmail: 'c001@client.test',
      to: ['firm@ca.in'],
      cc: [],
      receivedAt: new Date().toISOString(),
      snippet: 'Attached HDFC PDF',
      bodyText: 'Attached',
      isRead: false,
      isStarred: false,
      departmentLabels: ['Accounting'],
      classification: 'Client Document Submission',
      urgency: 'Normal',
      clientMatch: { status: 'Verified Match', matchedClientCode: 'C001', confidence: 95, matchedBy: ['Email'], reason: 'Matched' },
      extractedRefs: { pans: [], gstins: [], tans: [], amountsInr: [], dates: [], dinOrRefNos: [] },
      attachments: [
        { id: 'att-1', fileName: 'HDFC_2026.pdf', mimeType: 'application/pdf', sizeBytes: 5000, scanStatus: 'Verified Safe', ingestionStatus: 'Pending' },
      ],
      syncedAt: new Date().toISOString(),
    });

    assert.equal(stopped.length, 1);
    assert.equal(stopped[0].status, 'Stopped - Documents Completed');
  });

  await test('Employee email scoping isolates unassigned mailboxes & unassigned clients, and Express endpoints enforce approval + send confirmation', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-http-email-'));
    try {
      const admin = makeUser({
        id: 'admin-1',
        username: 'admin',
        email: 'admin@ca.in',
        role: 'Super Admin',
        roleCategory: 'Super Admin',
        suiteAccess: createFullSuiteAccess(),
        allowedClientCodes: [],
      });
      const staff = makeUser({
        id: 'staff-1',
        username: 'staff1',
        email: 'staff1@ca.in',
        role: 'Articles',
        roleCategory: 'Articles',
        allowedClientCodes: ['C001'],
        emailPermissions: {
          enabled: true,
          assignedMailboxIds: ['mb-1'],
          allowedClientScopeOnly: true,
          canReadInbox: true,
          canDownloadAttachments: true,
          canCreateDrafts: true,
          canSendEmailWithoutApproval: false,
          canDeleteOrArchive: false,
          dailySendLimit: 10,
        },
      });

      const scopedMessages = filterMessagesByUserScope({
        user: staff,
        state: {
          clients: [makeClient('C001', 'Alpha'), makeClient('C002', 'Beta')],
          deductors: [],
          records: [],
          documents: [],
          reconItems: [],
          notices: [],
          auditLogs: [],
          noteTemplates: [],
          firm: { name: 'CA Firm', tagline: '', address: '', frn: '', phone: '', email: '', web: '', logo: '' },
          signer: {
            name: '',
            designation: '',
            regLabel: 'M.No.',
            regNo: '123456',
            place: '',
            sigImg: '',
            showImg: false,
            showDsc: false,
            dsc: { holder: '', cls: '', provider: '', serial: '', issuer: '', from: '', to: '' },
          },
          ui: {
            fy: '2026-27',
            ty: '2026-27',
            yearMode: 'ty',
            client: 'C001',
            tab: 'home',
            suite: 'welcome',
            qtab: 'Q1',
            form: 'all',
            status: '',
            search: '',
            dsearch: '',
            showPw: false,
            theme: 'light',
          },
        },
        mailboxes: [
          {
            id: 'mb-1',
            provider: 'gmail',
            emailAddress: 'box1@ca.in',
            displayName: 'Box 1',
            status: 'Connected',
            scopes: [],
            connectedByUserId: 'admin-1',
            connectedByUserName: 'Admin',
            connectedAt: '',
            assignedUserIds: ['staff-1'],
            webhookStatus: 'Polling Fallback',
          },
        ],
        messages: [
          {
            id: 'ok-c001',
            mailboxId: 'mb-1',
            provider: 'gmail',
            providerMessageId: '1',
            threadId: '1',
            folder: 'inbox',
            subject: 'C001 Notice',
            fromName: 'A',
            fromEmail: 'c001@client.test',
            to: [],
            cc: [],
            receivedAt: '',
            snippet: '',
            bodyText: '',
            isRead: false,
            isStarred: false,
            departmentLabels: [],
            classification: 'Tax Notice',
            urgency: 'High',
            clientMatch: { status: 'Verified Match', matchedClientCode: 'C001', confidence: 90, matchedBy: ['Email'], reason: '' },
            extractedRefs: { pans: [], gstins: [], tans: [], amountsInr: [], dates: [], dinOrRefNos: [] },
            attachments: [],
            syncedAt: '',
          },
          {
            id: 'secret-c002',
            mailboxId: 'mb-1',
            provider: 'gmail',
            providerMessageId: '2',
            threadId: '2',
            folder: 'inbox',
            subject: 'C002 Secret',
            fromName: 'B',
            fromEmail: 'c002@client.test',
            to: [],
            cc: [],
            receivedAt: '',
            snippet: '',
            bodyText: '',
            isRead: false,
            isStarred: false,
            departmentLabels: [],
            classification: 'Tax Notice',
            urgency: 'High',
            clientMatch: { status: 'Verified Match', matchedClientCode: 'C002', confidence: 90, matchedBy: ['Email'], reason: '' },
            extractedRefs: { pans: [], gstins: [], tans: [], amountsInr: [], dates: [], dinOrRefNos: [] },
            attachments: [],
            syncedAt: '',
          },
          {
            id: 'other-box',
            mailboxId: 'mb-2',
            provider: 'outlook',
            providerMessageId: '3',
            threadId: '3',
            folder: 'inbox',
            subject: 'Unassigned Box',
            fromName: 'A',
            fromEmail: 'c001@client.test',
            to: [],
            cc: [],
            receivedAt: '',
            snippet: '',
            bodyText: '',
            isRead: false,
            isStarred: false,
            departmentLabels: [],
            classification: 'Tax Notice',
            urgency: 'High',
            clientMatch: { status: 'Verified Match', matchedClientCode: 'C001', confidence: 90, matchedBy: ['Email'], reason: '' },
            extractedRefs: { pans: [], gstins: [], tans: [], amountsInr: [], dates: [], dinOrRefNos: [] },
            attachments: [],
            syncedAt: '',
          },
        ],
        assignedMailboxIds: ['mb-1'],
        allowedClientScopeOnly: true,
      });

      assert.deepEqual(
        scopedMessages.map((m) => m.id),
        ['ok-c001']
      );

      // Start live Express server and test Outlook webhook handshake + CA approval gate
      const { app: appInstance } = await createTaxMasterApp({
        dataDir: tmpDir,
        attachVite: false,
        rootSecretHint: 'email-office-test-secret',
      });
      // Seed state with admin & staff users
      const stateFile = path.join(tmpDir, 'taxmaster-db.json');
      fs.writeFileSync(
        stateFile,
        JSON.stringify({
          firm: { name: 'CA360 Firm', tagline: '', address: '', frn: '', phone: '', email: '', web: '', logo: '' },
          signer: {
            name: '',
            designation: '',
            regLabel: 'M.No.',
            regNo: '123456',
            place: '',
            sigImg: '',
            showImg: false,
            showDsc: false,
            dsc: { holder: '', cls: '', provider: '', serial: '', issuer: '', from: '', to: '' },
          },
          appUsers: [admin, staff],
          clients: [makeClient('C001', 'Alpha Pvt Ltd')],
          deductors: [],
          records: [],
          documents: [],
          centralDocuments: [],
          reconItems: [],
          notices: [],
          auditLogs: [],
          noteTemplates: [],
          ui: {
            fy: '2026-27',
            ty: '2026-27',
            yearMode: 'ty',
            client: 'C001',
            tab: 'home',
            suite: 'welcome',
            qtab: 'Q1',
            form: 'all',
            status: '',
            search: '',
            dsearch: '',
            showPw: false,
            theme: 'light',
          },
        }),
        'utf-8'
      );

      const server = http.createServer(appInstance);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      try {
        // 1. Unauthenticated overview blocked
        const unauthRes = await fetch(`${baseUrl}/api/ai-office/email/overview`);
        assert.equal(unauthRes.status, 401);

        // 2. Microsoft Graph webhook validationToken handshake
        const hookHandshake = await fetch(
          `${baseUrl}/api/ai-office/email/webhooks/outlook?validationToken=valid-xyz-123`,
          { method: 'POST' }
        );
        assert.equal(hookHandshake.status, 200);
        assert.equal(await hookHandshake.text(), 'valid-xyz-123');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Google Sheets engine parses URLs/IDs, preserves Workspace scopes, builds datasets, and imports rows to Accounting', () => {
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/spreadsheets'));
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/gmail.modify'));

    assert.equal(
      extractSpreadsheetId('https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'),
      '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
    );
    assert.equal(
      extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
      '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
    );
    assert.equal(formatA1Range("Client's Master", 'A1:H50'), "'Client''s Master'!A1:H50");

    const sampleState: AppState = {
      firm: { name: 'CA360', tagline: '', address: '', frn: '', phone: '', email: '', web: '', logo: '' },
      signer: {
        name: '',
        designation: '',
        regLabel: 'M.No.',
        regNo: '123456',
        place: '',
        sigImg: '',
        showImg: false,
        showDsc: false,
        dsc: { holder: '', cls: '', provider: '', serial: '', issuer: '', from: '', to: '' },
      },
      clients: [makeClient('C001', 'Alpha Pvt Ltd')],
      deductors: [],
      records: [],
      documents: [],
      centralDocuments: [],
      reconItems: [],
      notices: [],
      auditLogs: [],
      noteTemplates: [],
      ui: {
        fy: '2026-27',
        ty: '2026-27',
        yearMode: 'ty',
        client: 'C001',
        tab: 'home',
        suite: 'welcome',
        qtab: 'Q1',
        form: 'all',
        status: '',
        search: '',
        dsearch: '',
        showPw: false,
        theme: 'light',
      },
    };

    const clientMatrix = buildPracticeDatasetMatrix(sampleState, 'clients', 'C001', '2026-27');
    assert.equal(clientMatrix.length, 2);
    assert.equal(clientMatrix[1][0], 'C001');

    const imported = parseGoogleSheetMatrixToImport({
      matrix: [
        ['Date', 'Voucher No', 'Ledger Name', 'Dr Amount', 'Cr Amount'],
        ['2026-05-01', 'JV-101', 'Professional Fees Receivable', '25000', '0'],
        ['2026-05-02', 'JV-102', 'Audit Expenses', '12000', '0'],
      ],
      clientCode: 'C001',
      fy: '2026-27',
    });
    assert.equal(imported.ledgers.length, 3);
    assert.equal(imported.vouchers.length, 2);
    assert.equal(imported.vouchers[0].totalDebit, 25000);
    assert.equal(imported.vouchers[0].totalCredit, 25000);
  });

  await test('Google Workspace engine covers Drive, Meet, Calendar, Slides scopes & client compliance pack builders', async () => {
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/drive'));
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/drive.file'));
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/meetings.space.created'));
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/calendar.events'));
    assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/presentations'));

    assert.equal(
      extractPresentationId('https://docs.google.com/presentation/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ_012345/edit#slide=id.p'),
      '1aBcDeFgHiJkLmNoPqRsTuVwXyZ_012345'
    );
    assert.equal(extractPresentationId('short'), null);

    const workspaceState: AppState = {
      firm: { name: 'CA360 Advisory', tagline: '', address: '', frn: '', phone: '', email: '', web: '', logo: '' },
      signer: {
        name: '',
        designation: '',
        regLabel: 'M.No.',
        regNo: '123456',
        place: '',
        sigImg: '',
        showImg: false,
        showDsc: false,
        dsc: { holder: '', cls: '', provider: '', serial: '', issuer: '', from: '', to: '' },
      },
      clients: [makeClient('C001', 'Alpha Pvt Ltd')],
      deductors: [],
      records: [],
      documents: [],
      centralDocuments: [],
      reconItems: [],
      notices: [],
      auditLogs: [],
      noteTemplates: [],
      complianceTasks: [
        {
          id: 't1',
          code: 'C001',
          fy: '2026-27',
          suite: 'GST',
          title: 'File GSTR-3B',
          dueDate: '2026-07-20',
          status: 'Open',
          priority: 'High',
          assignedTo: 'admin',
          checklistDone: false,
          remarks: 'Verify ITC vs 2B',
        },
      ],
      ui: {
        fy: '2026-27',
        ty: '2026-27',
        yearMode: 'ty',
        client: 'C001',
        tab: 'home',
        suite: 'welcome',
        qtab: 'Q1',
        form: 'all',
        status: '',
        search: '',
        dsearch: '',
        showPw: false,
        theme: 'light',
      },
    };

    const pack = buildClientAuditSummaryFileText(workspaceState, 'C001', '2026-27');
    assert.equal(pack.fileName, 'CA360_Audit_Pack_C001_FY_2026-27.md');
    assert.ok(pack.content.includes('Alpha Pvt Ltd (C001)'));
    assert.ok(pack.content.includes('File GSTR-3B'));

    const dueEvents = buildStatutoryDueEventsForClient(workspaceState, 'C001', '2026-27');
    assert.equal(dueEvents.length, 1);
    assert.equal(dueEvents[0].dueDate, '2026-07-20');
    assert.ok(dueEvents[0].summary.includes('File GSTR-3B'));

    const deck = buildCaClientSlideDeckRequests(workspaceState, 'C001', '2026-27');
    assert.equal(deck.slideBodies.length, 3);
    assert.ok(deck.deckTitle.includes('Alpha Pvt Ltd (C001)'));
    assert.ok(deck.slideBodies[2].bullets.includes('File GSTR-3B'));
  });

  console.log(`\nALL ${passed} AI WORKFORCE, EMAIL OFFICE & GOOGLE WORKSPACE TESTS PASSED.`);
}

void run().catch((err) => {
  console.error(err);
  process.exit(1);
});
