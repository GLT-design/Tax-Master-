import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createTaxMasterApp } from '../server';
import {
  blankState,
  hydrateAppState,
  mergeStatesNonDestructively,
  hasMeaningfulAppState,
} from '../src/utils/tds';
import {
  runNonDestructiveSchemaMigration,
} from '../src/utils/databaseIntegrity';
import {
  createEmptySuiteAccess,
  createFullSuiteAccess,
} from '../src/utils/accessGovernanceEngine';
import { AppState, AppUser, ClientMaster } from '../src/types';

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

async function reqJson(
  baseUrl: string,
  method: string,
  route: string,
  body?: any,
  cookie?: string,
  token?: string
): Promise<{ status: number; json: any; setCookie: string | null }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cookie) headers['Cookie'] = cookie;
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, json, setCookie };
}

function makeClient(code: string, name: string, overrides: Partial<ClientMaster> = {}): ClientMaster {
  return {
    clientId: `CL-${code}`,
    code,
    name,
    tradeName: name,
    pan: 'AABCP1234F',
    tan: '',
    gstin: '',
    category: 'Individual / HUF',
    constitution: 'Individual',
    constitutionCategory: 'INDIVIDUAL',
    address: '',
    state: 'Maharashtra',
    pinCode: '',
    contactPerson: name,
    mobile: '',
    email: '',
    dateOfIncorporation: '',
    active: true,
    archived: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    suitesActive: {
      gst: false,
      incometax: true,
      tds: false,
      accounting: true,
      banking: true,
    } as any,
    ...overrides,
  };
}

async function runTests() {
  await test('hydrateAppState & runNonDestructiveSchemaMigration preserve all document intelligence & suite flags', () => {
    const base = blankState();
    const client = makeClient('CL099', 'Persist Corp', {
      suitesActive: {
        gst: true,
        incometax: true,
        tds: true,
        accounting: true,
        banking: true,
        audit: true,
        payroll: true,
        company_tax: true,
        global_tax: true,
        proformas: true,
        mis: true,
        utilities: true,
      } as any,
    });
    const raw: any = {
      ...base,
      clients: [client],
      documentIntelligenceRecords: [{ docId: 'doc-intel-1', clientCode: 'CL099', fileName: 'AIS.pdf' }],
      documentBatches: [{ batchId: 'batch-1', selectedClientCode: 'CL099', status: 'Completed' }],
      documentErrorLogs: [{ id: 'err-1', docId: 'doc-intel-1', message: 'sample warning' }],
      documentReconciliations: [{ id: 'rec-1', clientCode: 'CL099', summary: 'reconciled' }],
      canonicalItrReturns: { 'CL099::2026-27::ITR-1': { form: 'ITR-1', clientCode: 'CL099' } },
      itrGapRegister: [{ id: 'gap-1', clientCode: 'CL099', field: 'Salary' }],
      uploadedOfficialSchemas: { 'sch-1': { id: 'sch-1', form: 'ITR-1', year: '2026-27' } },
      documentCustomFolders: [{ id: 'fld-1', name: 'Board Approvals' }],
    };

    const hydrated = hydrateAppState(raw);
    assert.equal(hydrated.documentIntelligenceRecords?.length, 1);
    assert.equal(hydrated.documentBatches?.length, 1);
    assert.equal(hydrated.documentErrorLogs?.length, 1);
    assert.equal(hydrated.documentReconciliations?.length, 1);
    assert.ok(hydrated.canonicalItrReturns?.['CL099::2026-27::ITR-1']);
    assert.equal(hydrated.itrGapRegister?.length, 1);
    assert.ok(hydrated.uploadedOfficialSchemas?.['sch-1']);
    assert.equal(hydrated.documentCustomFolders?.length, 1);
    assert.equal(hasMeaningfulAppState(hydrated), true);

    const migrated = runNonDestructiveSchemaMigration(hydrated).state;
    assert.equal((migrated.clients?.[0]?.suitesActive as any)?.banking, true);
    assert.equal((migrated.clients?.[0]?.suitesActive as any)?.payroll, true);
    assert.equal((migrated.clients?.[0]?.suitesActive as any)?.global_tax, true);
  });

  await test('mergeStatesNonDestructively recovers clients & documents when server restarts empty after upgrade', () => {
    const emptyServer = blankState();
    const localSnapshot: AppState = {
      ...blankState(),
      clients: [makeClient('CL500', 'Upgrade Survivor Pvt Ltd')],
      centralDocuments: [
        {
          id: 'cdoc-500',
          clientId: 'CL-CL500',
          clientCode: 'CL500',
          clientName: 'Upgrade Survivor Pvt Ltd',
          categoryFolder: 'INDIVIDUAL',
          subfolderCode: '03',
          subfolderName: '03. Income Tax / AIS / 26AS',
          suiteName: 'Income Tax',
          fy: '2026-27',
          ay: '2027-28',
          docCategory: 'Income Tax',
          docType: 'Form 26AS',
          title: 'Form 26AS',
          fileName: '26as.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 2048,
          sha256Hash: 'abc12345',
          versionNumber: 1,
          uploadDate: '2026-12-10T00:00:00.000Z',
          preparedBy: 'Partner',
          approvalStatus: 'Draft',
          documentStatus: 'Pending Review',
          tags: [],
          remarks: '',
          isArchived: false,
          updatedAt: '2026-12-10T00:00:00.000Z',
          sharedWithSuites: [],
        },
      ],
      documentIntelligenceRecords: [{ docId: 'dintel-500', clientCode: 'CL500', fileName: '26as.pdf' } as any],
    };

    const merged = mergeStatesNonDestructively(emptyServer, localSnapshot, {
      allowedClientCodes: 'ALL',
    });
    assert.equal(merged.clients?.length, 1);
    assert.equal(merged.clients?.[0]?.code, 'CL500');
    assert.equal(merged.centralDocuments?.length, 1);
    assert.equal(merged.documentIntelligenceRecords?.length, 1);
  });

  await test('Server persistence across logout -> re-login, restart & non-admin client creation + doc upload', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taxmaster-persist-'));
    try {
      // Phase 1: Boot server, sign in as admin, create Manager user + initial state
      const { app } = await createTaxMasterApp({ dataDir: tmpDir, attachVite: false });
      const srv = http.createServer(app);
      await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
      const addr: any = srv.address();
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const adminLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        loginId: 'admin',
        password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
      });
      assert.equal(adminLogin.status, 200);
      const adminToken = adminLogin.json.sessionToken;

      const managerUser: AppUser = {
        id: 'usr-mgr-persist',
        name: 'Aarti Manager',
        username: 'aarti.mgr',
        email: 'aarti.mgr@firm.local',
        password: 'ManagerPassword@1',
        role: 'Manager',
        roleCategory: 'Manager',
        accountStatus: 'Active',
        active: true,
        canLogin: true,
        authVersion: 1,
        suiteAccess: {
          ...createEmptySuiteAccess(),
          incometax: true,
          // Notice: utilities is false — manager uploads in Income Tax & auto-creates client!
        },
        allowedClientCodes: ['EXISTING1'],
        clientAllocation: {
          mode: 'selected',
          clientCodes: ['EXISTING1'],
          clientGroupIds: [],
          departments: [],
        },
        lastLoginAt: '',
      };

      const adminStateGet = await reqJson(baseUrl, 'GET', '/api/tds/state', undefined, undefined, adminToken);
      assert.equal(adminStateGet.status, 200);

      const seededAdminState: any = {
        ...blankState(),
        ...(adminStateGet.json.data || {}),
        clients: [makeClient('EXISTING1', 'Existing Client One')],
        appUsers: [
          ...(adminStateGet.json.data?.appUsers || []),
          managerUser,
        ],
      };

      const adminSave = await reqJson(baseUrl, 'POST', '/api/tds/state', seededAdminState, undefined, adminToken);
      assert.equal(adminSave.status, 200);
      await reqJson(baseUrl, 'POST', '/api/auth/logout', {}, undefined, adminToken);

      // Phase 2: Log in as Manager (selected allocation, NO utilities suite), create client + upload doc, save & logout
      const mgrLogin1 = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        loginId: 'aarti.mgr',
        password: 'ManagerPassword@1',
      });
      assert.equal(mgrLogin1.status, 200);
      const mgrToken1 = mgrLogin1.json.sessionToken;

      const mgrGet1 = await reqJson(baseUrl, 'GET', '/api/tds/state', undefined, undefined, mgrToken1);
      assert.equal(mgrGet1.status, 200);
      assert.equal(mgrGet1.json.data.clients.length, 1);

      const newClientByMgr = makeClient('MGRNEW1', 'Auto Created From AIS Ltd');
      const mgrPayload = {
        ...mgrGet1.json.data,
        clients: [...mgrGet1.json.data.clients, newClientByMgr],
        centralDocuments: [
          {
            id: 'cdoc-mgr-1',
            clientId: 'CL-MGRNEW1',
            clientCode: 'MGRNEW1',
            clientName: 'Auto Created From AIS Ltd',
            categoryFolder: 'INDIVIDUAL',
            subfolderCode: '03',
            subfolderName: '03. Income Tax / AIS / 26AS',
            suiteName: 'Income Tax',
            fy: '2026-27',
            ay: '2027-28',
            docCategory: 'Income Tax',
            docType: 'AIS',
            title: 'AIS Statement',
            fileName: 'AIS_MGRNEW1.json',
            mimeType: 'application/json',
            fileSizeBytes: 4096,
            sha256Hash: 'def67890',
            versionNumber: 1,
            uploadDate: '2026-12-14T00:00:00.000Z',
            preparedBy: 'Aarti Manager',
            approvalStatus: 'Draft',
            documentStatus: 'Pending Review',
            tags: [],
            remarks: '',
            isArchived: false,
            updatedAt: '2026-12-14T00:00:00.000Z',
            sharedWithSuites: [],
          },
        ],
        documentIntelligenceRecords: [
          { docId: 'dintel-mgr-1', clientCode: 'MGRNEW1', fileName: 'AIS_MGRNEW1.json', docType: 'AIS' },
        ],
        taxComputations: [
          { id: 'tc-mgr-1', code: 'MGRNEW1', fy: '2026-27', totalIncome: 1250000 },
        ],
      };

      const mgrSave = await reqJson(baseUrl, 'POST', '/api/tds/state', mgrPayload, undefined, mgrToken1);
      assert.equal(mgrSave.status, 200);
      assert.ok(mgrSave.json.updatedUser?.allowedClientCodes?.includes('MGRNEW1'));

      // Logout immediately
      const mgrLogout = await reqJson(baseUrl, 'POST', '/api/auth/logout', {}, undefined, mgrToken1);
      assert.equal(mgrLogout.status, 200);

      // Phase 3: Re-login later as Manager (before restart) AND verify data & newly created client exist
      const mgrLogin2 = await reqJson(baseUrl, 'POST', '/api/auth/login', {
        loginId: 'aarti.mgr',
        password: 'ManagerPassword@1',
      });
      assert.equal(mgrLogin2.status, 200);
      const mgrToken2 = mgrLogin2.json.sessionToken;
      const mgrGet2 = await reqJson(baseUrl, 'GET', '/api/tds/state', undefined, undefined, mgrToken2);
      assert.equal(mgrGet2.status, 200);
      assert.equal(mgrGet2.json.data.clients.some((c: any) => c.code === 'MGRNEW1'), true, 'New client must appear after logout -> re-login');
      assert.equal(mgrGet2.json.data.centralDocuments.some((d: any) => d.clientCode === 'MGRNEW1'), true);
      assert.equal(mgrGet2.json.data.documentIntelligenceRecords.some((d: any) => d.clientCode === 'MGRNEW1'), true);
      assert.equal(mgrGet2.json.data.taxComputations.some((t: any) => t.code === 'MGRNEW1'), true);

      await new Promise<void>((resolve) => srv.close(() => resolve()));

      // Phase 4: Simulate full server restart / app upgrade using SAME dataDir
      const { app: app2 } = await createTaxMasterApp({ dataDir: tmpDir, attachVite: false });
      const srv2 = http.createServer(app2);
      await new Promise<void>((resolve) => srv2.listen(0, '127.0.0.1', () => resolve()));
      const addr2: any = srv2.address();
      const baseUrl2 = `http://127.0.0.1:${addr2.port}`;

      const mgrLogin3 = await reqJson(baseUrl2, 'POST', '/api/auth/login', {
        loginId: 'aarti.mgr',
        password: 'ManagerPassword@1',
      });
      assert.equal(mgrLogin3.status, 200);
      const mgrToken3 = mgrLogin3.json.sessionToken;
      const mgrGet3 = await reqJson(baseUrl2, 'GET', '/api/tds/state', undefined, undefined, mgrToken3);
      assert.equal(mgrGet3.status, 200);
      assert.equal(mgrGet3.json.data.clients.some((c: any) => c.code === 'MGRNEW1'), true, 'New client must survive server restart/upgrade');
      assert.equal(mgrGet3.json.data.centralDocuments.some((d: any) => d.clientCode === 'MGRNEW1'), true);
      assert.equal(mgrGet3.json.data.documentIntelligenceRecords.some((d: any) => d.clientCode === 'MGRNEW1'), true);

      await new Promise<void>((resolve) => srv2.close(() => resolve()));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
  console.log(`\nALL ${passed} PERSISTENCE & UPGRADE AUTH TESTS PASSED`);
}

void runTests();
