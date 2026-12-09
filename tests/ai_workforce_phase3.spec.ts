import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import {
  buildMissingDocsSummary,
  runDepartmentHBatchExamination,
} from '../server/deptDocIntelEngine';
import { createEmptySuiteAccess } from '../src/utils/accessGovernanceEngine';
import { blankState } from '../src/utils/tds';
import { AppUser, CentralDocumentRecord, ClientMaster } from '../src/types';
import { createTaxMasterApp } from '../server';

let passed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err: any) {
    console.error(`FAIL: ${name}`);
    console.error(err?.stack || err);
    process.exitCode = 1;
  }
}

function makeClient(code: string, overrides: Partial<ClientMaster> = {}): ClientMaster {
  return {
    clientId: `CL-${code}`,
    code,
    name: `Client ${code} Pvt Ltd`,
    tradeName: `Client ${code}`,
    pan: 'AABCT1234F',
    tan: 'DELA12345E',
    gstin: '27AABCT1234F1Z5',
    category: 'Corporate',
    constitution: 'Private Limited Company',
    address: 'Fort, Mumbai',
    state: 'Maharashtra',
    pinCode: '400001',
    contactPerson: 'Director',
    mobile: '9876543210',
    email: `dir.${code.toLowerCase()}@client.local`,
    dateOfIncorporation: '2020-04-01',
    itWardCircle: 'Ward 1(1)',
    active: true,
    archived: false,
    updatedAt: '2026-04-01T00:00:00.000Z',
    suitesActive: { gst: true, incometax: true, tds: true, accounting: true, audit: true },
    ...overrides,
  };
}

function makeRepoDoc(params: {
  id: string;
  clientCode: string;
  fileName: string;
  subfolderCode: CentralDocumentRecord['subfolderCode'];
  sha256Hash: string;
  fy?: string;
  serverFileId?: string;
}): CentralDocumentRecord {
  return {
    id: params.id,
    clientId: `CL-${params.clientCode}`,
    clientCode: params.clientCode,
    clientName: `Client ${params.clientCode} Pvt Ltd`,
    categoryFolder: 'COMPANY',
    subfolderCode: params.subfolderCode,
    subfolderName: `Subfolder ${params.subfolderCode}`,
    suiteName: 'Common',
    fy: params.fy || '2025-26',
    ay: '2026-27',
    docCategory: params.fileName,
    title: params.fileName,
    docType: params.fileName,
    fileName: params.fileName,
    mimeType: 'application/json',
    fileSizeBytes: 256,
    sha256Hash: params.sha256Hash,
    versionNumber: 1,
    versionHistory: [],
    uploadDate: '2026-04-05',
    preparedBy: 'Tester',
    tags: [],
    remarks: '',
    isArchived: false,
    approvalStatus: 'Approved',
    documentStatus: 'Verified',
    updatedAt: '2026-04-05T00:00:00.000Z',
    serverFileId: params.serverFileId,
  };
}

function makeOperator(overrides: Partial<AppUser> = {}): AppUser {
  return {
    id: 'usr-op-phase3',
    name: 'Audit Lead',
    username: 'auditlead.p3',
    email: 'auditlead.p3@firm.local',
    role: 'Team Leader',
    roleCategory: 'Team Leader',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: { ...createEmptySuiteAccess(), gst: true, accounting: true, utilities: true },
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

const SAMPLE_GSTR2B = JSON.stringify({
  data: {
    gstin: '27AABCT1234F1Z5',
    rtnprd: '012026',
    docdata: {
      b2b: [
        {
          ctin: '27AAACS1111B1Z2',
          trdnm: 'Vendor Alpha Pvt Ltd',
          inv: [
            {
              inum: 'INV-101',
              dt: '15-01-2026',
              val: 118000,
              txval: 100000,
              igst: 18000,
              cgst: 0,
              sgst: 0,
            },
          ],
        },
      ],
    },
  },
});

const SAMPLE_TALLY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <LEDGER NAME="Sales Account" RESERVEDNAME="">
            <PARENT>Sales Accounts</PARENT>
            <OPENINGBALANCE>0</OPENINGBALANCE>
            <CLOSINGBALANCE>-500000</CLOSINGBALANCE>
          </LEDGER>
        </TALLYMESSAGE>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER VCHTYPE="Sales" ACTION="Create">
            <DATE>20260115</DATE>
            <VOUCHERNUMBER>SAL-001</VOUCHERNUMBER>
            <NARRATION>Supply to customer PAN AABCT1234F GSTIN 27AABCT1234F1Z5</NARRATION>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Debtor Co</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-118000</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Sales Account</LEDGERNAME>
              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
              <AMOUNT>118000</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

const SAMPLE_NSDL_26Q = [
  '1^FH^NS1^26Q^01042026^1^D^DELA12345E^',
  '2^BH^1^1^26Q^^^DELA12345E^AABCT1234F^202526^Q4^Client C001 Pvt Ltd^',
  '3^CD^1^1^100000^2000^0^0^2000^01012026^1234567^00123^',
  '4^DD^1^1^1^194J^AABCV9999K^Professional Consultant^01012026^100000^10.00^10000^',
].join('\n');

async function runPhase3Tests() {
  await test('1. Dept H Engine deterministically parses Tally XML, GSTR-2B JSON & NSDL 26Q FVU, builds CalculationTrace & Working Paper', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiwf-p3-engine-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      state.clients = [makeClient('C001')];
      state.centralDocuments = [
        makeRepoDoc({
          id: 'doc-pan-1',
          clientCode: 'C001',
          fileName: 'PAN_AABCT1234F.pdf',
          subfolderCode: '02',
          sha256Hash: 'hash-pan-1',
          fy: 'Permanent',
        }),
      ];

      const report = await runDepartmentHBatchExamination({
        dataDir: tmpDir,
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-admin-1',
        actorName: 'Super Admin',
        allowAiOcr: false,
        files: [
          { fileName: 'gstr2b_jan26.json', mimeType: 'application/json', textContent: SAMPLE_GSTR2B },
          { fileName: 'tally_export.xml', mimeType: 'application/xml', textContent: SAMPLE_TALLY_XML },
          { fileName: '26q_q4.txt', mimeType: 'text/plain', textContent: SAMPLE_NSDL_26Q },
        ],
      });

      assert.equal(report.filesAnalyzed, 3);
      assert.equal(report.crossClientMismatches, 0);
      assert.equal(report.duplicatesFound, 0);

      const gstRes = report.results.find((r) => r.fileName === 'gstr2b_jan26.json')!;
      assert.equal(gstRes.detectedKind, 'GSTR_2B');
      assert.equal(gstRes.clientMatchStatus, 'MATCHED_CLIENT');
      assert.equal(gstRes.structuredMetrics.totalTaxableValue, 100000);
      assert.equal(gstRes.structuredMetrics.totalItc, 18000);
      assert.equal(gstRes.recommendedSubfolderCode, '05');

      const xmlRes = report.results.find((r) => r.fileName === 'tally_export.xml')!;
      assert.equal(xmlRes.extractionMethod, 'Safe XML Engine');
      assert.equal(xmlRes.detectedKind, 'LEDGER_EXTRACT');
      assert.equal(xmlRes.recommendedSubfolderCode, '09');

      const tdsRes = report.results.find((r) => r.fileName === '26q_q4.txt')!;
      assert.equal(tdsRes.detectedKind, 'TDS_FVU_24Q_26Q');
      assert.equal(tdsRes.detectedTan, 'DELA12345E');
      assert.equal(tdsRes.recommendedSubfolderCode, '07');

      assert.equal(report.calculationTrace.metricKey, 'DOC_READINESS_PCT');
      assert.equal(report.calculationTrace.steps.length, 3);
      assert.ok(report.missingSummary.totalMandatory >= 2);
      assert.ok(report.missingSummary.missingMandatory >= 1);
      assert.equal(report.workingPaper.department, 'H_DOC_INTEL');
      assert.equal(report.workingPaper.approvalStage, 'AI_PREPARATION');

      const savedAssignments = store.listAssignments({ clientCodes: new Set(['C001']) });
      assert.equal(savedAssignments.length, 1);
      assert.equal(savedAssignments[0].status, 'Awaiting Human Review');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('2. Dept H detects Cross-Client PAN/GSTIN mismatch, raises Critical Exception & blocks assignment; flags SHA-256 duplicates', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiwf-p3-mismatch-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      state.clients = [makeClient('C001')];
      const dupHash = crypto.createHash('sha256').update(Buffer.from(SAMPLE_GSTR2B)).digest('hex');
      state.centralDocuments = [
        makeRepoDoc({
          id: 'doc-existing-2b',
          clientCode: 'C001',
          fileName: 'gstr2b_canonical.json',
          subfolderCode: '05',
          sha256Hash: dupHash,
          fy: '2025-26',
        }),
      ];

      const wrongClientGstr = JSON.stringify({
        data: {
          gstin: '29ZZZZZ9999Z1Z9',
          rtnprd: '022026',
          docdata: { b2b: [] },
        },
      });

      const report = await runDepartmentHBatchExamination({
        dataDir: tmpDir,
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-admin-1',
        actorName: 'Super Admin',
        allowAiOcr: false,
        files: [
          {
            fileName: 'gstr2b_dup.json',
            mimeType: 'application/json',
            base64Data: Buffer.from(SAMPLE_GSTR2B).toString('base64'),
          },
          {
            fileName: 'wrong_client_gst.json',
            mimeType: 'application/json',
            textContent: wrongClientGstr,
          },
        ],
      });

      assert.equal(report.duplicatesFound, 1);
      assert.equal(report.crossClientMismatches, 1);
      const dupItem = report.results.find((r) => r.fileName === 'gstr2b_dup.json')!;
      assert.equal(dupItem.isDuplicate, true);
      assert.equal(dupItem.duplicateOfDocId, 'doc-existing-2b');

      const misItem = report.results.find((r) => r.fileName === 'wrong_client_gst.json')!;
      assert.equal(misItem.clientMatchStatus, 'GSTIN_MISMATCH');

      const critEx = report.exceptionsCreated.find((e) => e.riskLevel === 'Critical');
      assert.ok(critEx);
      assert.match(critEx.title, /GSTIN_MISMATCH/);

      const assignments = store.listAssignments({ clientCodes: new Set(['C001']) });
      assert.equal(assignments[0].status, 'Blocked');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('3. Dept H missing-document summary accurately calculates readinessPct and handles unconfigured AI OCR gracefully', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiwf-p3-ocr-'));
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const store = new AiWorkforceStore(tmpDir);
      const client = makeClient('C001');
      const docs: CentralDocumentRecord[] = [
        makeRepoDoc({
          id: 'd1',
          clientCode: 'C001',
          fileName: 'PAN_AABCT1234F.pdf',
          subfolderCode: '02',
          sha256Hash: 'h1',
          fy: 'Permanent',
        }),
      ];
      const summary = buildMissingDocsSummary(client, docs, '2025-26');
      assert.equal(summary.clientCode, 'C001');
      assert.ok(summary.totalMandatory > 1);
      assert.equal(summary.presentMandatory, 1);
      assert.equal(
        summary.readinessPct,
        Math.round((1 / summary.totalMandatory) * 10000) / 100
      );

      const report = await runDepartmentHBatchExamination({
        dataDir: tmpDir,
        state: { ...blankState(), clients: [client], centralDocuments: docs },
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-admin-1',
        actorName: 'Admin',
        allowAiOcr: true,
        files: [
          {
            fileName: 'scanned_notice.pdf',
            mimeType: 'application/pdf',
            base64Data: Buffer.from('%PDF-1.4 sample binary').toString('base64'),
          },
        ],
      });
      assert.equal(report.results[0].extractionMethod, 'Repository Metadata');
      assert.match(String(report.results[0].aiUnavailableNotice), /not configured/i);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('4. HTTP Security Integration: Dept H routes enforce auth, client scope, dept ACL, vault isolation & batch examination', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiwf-p3-http-'));
    const { app } = await createTaxMasterApp({ dataDir: tmpDir, attachVite: false });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // Unauthenticated blocked 401
      const unauth = await fetch(`${baseUrl}/api/ai-workforce/doc-intel/missing-check?clientCode=C001&fy=2025-26`);
      assert.equal(unauth.status, 401);

      // Admin login
      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: 'admin',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        }),
      });
      const adminToken = ((await adminLogin.json()) as any).sessionToken as string;

      // Seed clients
      const seededState = blankState();
      seededState.clients = [
        makeClient('C001'),
        makeClient('C002', { pan: 'BBBCX9999Z', gstin: '29BBBCX9999Z1Z1', tan: 'BLRA99999Z' }),
      ];
      await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(seededState),
      });

      // Upload a vault file belonging strictly to C002
      const vaultUpRes = await fetch(`${baseUrl}/api/files/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          fileName: 'c002_secret_ledger.xml',
          mimeType: 'application/xml',
          base64Data: Buffer.from(SAMPLE_TALLY_XML).toString('base64'),
          suite: 'Accounting',
          clientCode: 'C002',
          fy: '2025-26',
        }),
      });
      const vaultUpJson = (await vaultUpRes.json()) as any;
      assert.equal(vaultUpJson.success, true);
      const c002VaultId = vaultUpJson.file.fileId as string;

      // Create operator 1: authorized for C001 + H_DOC_INTEL
      await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: {
            ...makeOperator({
              id: 'usr-p3-ok',
              username: 'p3.allowed',
              email: 'p3.allowed@firm.local',
              password: 'Password@123',
              aiWorkforceAccess: {
                enabled: true,
                maxAutonomyLevel: 2,
                allowedDepartments: ['H_DOC_INTEL', 'G_ACCOUNTING'],
                canApproveStage3: false,
                canAuthorizeStage4: false,
                dailyJobLimit: 50,
                monthlyTokenQuota: 100000,
              },
            }),
          },
        }),
      });

      // Create operator 2: NO H_DOC_INTEL permission
      await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: {
            ...makeOperator({
              id: 'usr-p3-nodept',
              username: 'p3.nodept',
              email: 'p3.nodept@firm.local',
              password: 'Password@123',
              aiWorkforceAccess: {
                enabled: true,
                maxAutonomyLevel: 1,
                allowedDepartments: ['B_GST'],
                canApproveStage3: false,
                canAuthorizeStage4: false,
                dailyJobLimit: 20,
                monthlyTokenQuota: 50000,
              },
            }),
          },
        }),
      });

      const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'p3.allowed', password: 'Password@123' }),
      });
      const okToken = ((await okLogin.json()) as any).sessionToken as string;

      const noDeptLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'p3.nodept', password: 'Password@123' }),
      });
      const noDeptToken = ((await noDeptLogin.json()) as any).sessionToken as string;

      // Cross-client missing-check -> 403 CLIENT_SCOPE_DENIED
      const crossMissing = await fetch(`${baseUrl}/api/ai-workforce/doc-intel/missing-check?clientCode=C002&fy=2025-26`, {
        headers: { Authorization: `Bearer ${okToken}` },
      });
      assert.equal(crossMissing.status, 403);
      assert.equal(((await crossMissing.json()) as any).code, 'CLIENT_SCOPE_DENIED');

      // Missing department permission -> 403 AI_DEPARTMENT_DENIED
      const deniedDept = await fetch(`${baseUrl}/api/ai-workforce/doc-intel/examine-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${noDeptToken}` },
        body: JSON.stringify({
          clientCode: 'C001',
          fy: '2025-26',
          files: [{ fileName: 'gstr2b.json', textContent: SAMPLE_GSTR2B }],
        }),
      });
      assert.equal(deniedDept.status, 403);
      assert.equal(((await deniedDept.json()) as any).code, 'AI_DEPARTMENT_DENIED');

      // Authorized operator examines C001 file AND attempts cross-client vault serverFileId (must be blocked!)
      const batchRes = await fetch(`${baseUrl}/api/ai-workforce/doc-intel/examine-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${okToken}` },
        body: JSON.stringify({
          clientCode: 'C001',
          fy: '2025-26',
          allowAiOcr: false,
          files: [
            { fileName: 'gstr2b.json', mimeType: 'application/json', textContent: SAMPLE_GSTR2B },
            { fileName: 'stolen_vault_probe.xml', serverFileId: c002VaultId },
          ],
        }),
      });
      assert.equal(batchRes.status, 200);
      const batchJson = (await batchRes.json()) as any;
      assert.equal(batchJson.success, true);
      assert.equal(batchJson.report.filesAnalyzed, 1); // cross-client vault file excluded!
      assert.ok(
        batchJson.report.exceptionsCreated.some((ex: any) => /Vault Cross-Client Access Blocked/i.test(ex.title))
      );

      // Valid missing-check returns 200 for assigned client
      const okMissing = await fetch(`${baseUrl}/api/ai-workforce/doc-intel/missing-check?clientCode=C001&fy=2025-26`, {
        headers: { Authorization: `Bearer ${okToken}` },
      });
      assert.equal(okMissing.status, 200);
      const okMissingJson = (await okMissing.json()) as any;
      assert.equal(okMissingJson.summary.clientCode, 'C001');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
}

runPhase3Tests()
  .then(() => {
    console.log(`\nPhase 3 Dept H Document Intelligence Tests Passed: ${passed}/4`);
    if (process.exitCode && process.exitCode !== 0) {
      process.exit(process.exitCode);
    }
  })
  .catch((err) => {
    console.error('Phase 3 test runner error:', err);
    process.exit(1);
  });
