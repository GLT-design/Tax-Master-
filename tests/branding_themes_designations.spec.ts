import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  BRAND_PALETTE,
  CA_LOGO_LOCK_PATH,
  CA_LOGO_PRIMARY_PATH,
  CA_RECEPTION_IMG_PATH,
  SUITE_THEMES,
  TDS_STATUTORY_FORM_TITLES,
  getSuiteTheme,
} from '../src/config/suiteThemes';
import { SUITE_REGISTRY } from '../src/config/suiteRegistry';
import {
  DEFAULT_DASHBOARD_TEMPLATES,
  DESIGNATION_DASHBOARD_MATRIX,
  DESIGNATION_LIST,
  createEmptySuiteAccess,
  filterAppStateForUser,
  getDesignationMatrixSpec,
  isClientLoginUser,
  migrateGovernanceState,
  resolveEffectiveAllowedClientCodes,
} from '../src/utils/accessGovernanceEngine';
import { hasClientPermission } from '../src/utils/clientRbac';
import { blankState } from '../src/utils/tds';
import { AppState, AppUser, ClientMaster, UserDesignationKey } from '../src/types';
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

function makeClient(code: string): ClientMaster {
  return {
    clientId: `CL-${code}`,
    code,
    name: `Entity ${code} Pvt Ltd`,
    tradeName: `Entity ${code}`,
    pan: 'AABCT1234F',
    tan: 'DELA12345E',
    gstin: '27AABCT1234F1Z5',
    category: 'Corporate',
    constitution: 'Private Limited Company',
    address: '101 Tax Chambers',
    state: 'Maharashtra',
    pinCode: '400001',
    contactPerson: 'Director',
    mobile: '9876543210',
    email: `${code.toLowerCase()}@client.local`,
    dateOfIncorporation: '2020-04-01',
    itWardCircle: 'Ward 1(1)',
    active: true,
    archived: false,
    updatedAt: '2026-04-01T00:00:00.000Z',
    suitesActive: { gst: true, incometax: true, tds: true },
  };
}

function makeUser(overrides: Partial<AppUser> = {}): AppUser {
  return {
    id: 'usr-1',
    name: 'Test User',
    username: 'test.user',
    email: 'test.user@firm.local',
    role: 'Articles',
    roleCategory: 'Articles',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: createEmptySuiteAccess(),
    allowedClientCodes: [],
    clientAllocation: {
      mode: 'selected',
      clientCodes: [],
      clientGroupIds: [],
      departments: [],
      includeNewClientsInScope: false,
    },
    lastLoginAt: '',
    ...overrides,
  };
}

async function runTests() {
  await test('CA logo assets exist untouched in /public and index.html links CA_LOGO_PRIMARY_PATH favicon', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    [CA_LOGO_PRIMARY_PATH, CA_LOGO_LOCK_PATH, CA_RECEPTION_IMG_PATH].forEach((assetRel) => {
      const fullPath = path.join(publicDir, assetRel.replace(/^\//, ''));
      assert.equal(fs.existsSync(fullPath), true, `Missing CA asset ${fullPath}`);
      assert.ok(fs.statSync(fullPath).size > 1024, `CA asset looks empty: ${fullPath}`);
    });
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
    assert.ok(html.includes(CA_LOGO_PRIMARY_PATH), 'index.html should reference CA_LOGO_PRIMARY_PATH favicon');
    assert.ok(html.toUpperCase().includes('TAXMASTER PRO PRACTICE HUB'), 'index.html title should include TAXMASTER PRO Practice Hub');
  });

  await test('Brand color system, 9 distinct suite identities, and 13 SUITE_REGISTRY shortcut indices remain exact', () => {
    assert.equal(BRAND_PALETTE.deepRoyalBlue, '#102B60');
    assert.equal(BRAND_PALETTE.midnightNavy, '#091A38');
    assert.equal(BRAND_PALETTE.royalBlue, '#174EA6');
    assert.equal(BRAND_PALETTE.champagneGold, '#D6B56D');

    assert.equal(SUITE_THEMES.gst.primary, '#087F8C');
    assert.equal(SUITE_THEMES.incometax.primary, '#5745A5');
    assert.equal(SUITE_THEMES.tds.primary, '#963D59');
    assert.equal(SUITE_THEMES.accounting.primary, '#16835B');
    assert.equal(SUITE_THEMES.audit.primary, '#426A91');
    assert.equal(SUITE_THEMES.company_tax.primary, '#6950A2');
    assert.equal(SUITE_THEMES.payroll.primary, '#268078');
    assert.equal(SUITE_THEMES.client_vault.primary, '#B17A27');
    assert.equal(SUITE_THEMES.utilities.primary, '#46566E');

    assert.equal(getSuiteTheme('utilities', 'vault').primary, '#B17A27');
    assert.equal(getSuiteTheme('utilities', 'clients').primary, '#B17A27');
    assert.equal(getSuiteTheme('utilities', 'welcome').primary, '#46566E');
    assert.equal(getSuiteTheme('banking').primary, '#16835B');

    assert.equal(TDS_STATUTORY_FORM_TITLES['24Q'].includes('Form 138 (24Q)'), true);
    assert.equal(TDS_STATUTORY_FORM_TITLES['26Q'].includes('Form 140 (26Q)'), true);
    assert.equal(TDS_STATUTORY_FORM_TITLES['27Q'].includes('Form 144 (27Q)'), true);
    assert.equal(TDS_STATUTORY_FORM_TITLES['27EQ'].includes('Form 143 (27EQ)'), true);

    assert.equal(SUITE_REGISTRY.length, 13);
    assert.equal(SUITE_REGISTRY[0].id, 'accounting');
    assert.equal(SUITE_REGISTRY[8].id, 'mis');
  });

  await test('All 14 Designation Dashboard Matrix profiles and 14 Starter Templates resolve accurately', () => {
    const expectedKeys: UserDesignationKey[] = [
      'super_admin',
      'admin',
      'partner_ca',
      'practice_manager',
      'team_leader',
      'income_tax_executive',
      'gst_executive',
      'tds_executive',
      'accountant',
      'audit_staff',
      'company_law_roc_executive',
      'hr_payroll_executive',
      'article_assistant',
      'client_login',
    ];
    assert.equal(DESIGNATION_LIST.length, 14);
    assert.equal(DEFAULT_DASHBOARD_TEMPLATES.length, 14);
    assert.equal(DEFAULT_DASHBOARD_TEMPLATES[0].id, 'tpl-super-admin');

    expectedKeys.forEach((key) => {
      const spec = DESIGNATION_DASHBOARD_MATRIX[key];
      assert.ok(spec, `Missing matrix spec for ${key}`);
      const tpl = DEFAULT_DASHBOARD_TEMPLATES.find((t) => t.id === spec.templateId);
      assert.ok(tpl, `Missing starter template ${spec.templateId} for ${key}`);
      assert.equal(getDesignationMatrixSpec({ designationTemplate: key, role: spec.baseRole }).key, key);
    });

    assert.equal(DESIGNATION_DASHBOARD_MATRIX.gst_executive.defaultLandingSuite, 'gst');
    assert.equal(DESIGNATION_DASHBOARD_MATRIX.income_tax_executive.defaultLandingSuite, 'incometax');
    assert.equal(DESIGNATION_DASHBOARD_MATRIX.tds_executive.defaultLandingSuite, 'tds');
    assert.equal(DESIGNATION_DASHBOARD_MATRIX.client_login.docAccessLevel, 'View Only');
  });

  await test('Strict client_login isolation blocks ALL mode leakage, HR/payroll/logs, and Document Vault None', () => {
    const state: AppState = blankState();
    state.clients = [makeClient('C001'), makeClient('C002')];
    state.clientGroups = [
      {
        id: 'g1',
        groupName: 'Alpha',
        groupType: 'Corporate Group',
        headClientCode: 'C001',
        memberClientCodes: ['C001'],
        updatedAt: '2026-04-01',
      },
    ];
    state.payrollEmployees = [
      {
        id: 'emp-1',
        code: 'E01',
        empCode: 'E01',
        fullName: 'Secret Staff',
        designation: 'Executive',
        department: 'Tax',
        doj: '2024-01-01',
        pan: 'ABCDE1234F',
        taxRegime: 'New',
        status: 'Active',
        active: true,
        monthlyBasic: 30000,
        monthlyHra: 10000,
        monthlyAllowances: 5000,
        perquisitesAnnual: 0,
        pfApplicable: true,
        esiApplicable: false,
        ptMonthly: 200,
        declared80C: 0,
        declared80D: 0,
      },
    ];
    state.centralDocuments = [
      {
        id: 'doc-1',
        clientId: 'CL-C001',
        clientCode: 'C001',
        clientName: 'Entity C001 Pvt Ltd',
        categoryFolder: 'COMPANY',
        subfolderCode: '02',
        subfolderName: '02 · Income Tax Returns',
        suiteName: 'Income Tax',
        fy: '2025-26',
        ay: '2026-27',
        docCategory: 'Income Tax',
        docType: 'ITR Ack',
        title: 'ITR-6 Ack',
        fileName: 'itr6.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 100,
        sha256Hash: 'abc123',
        versionNumber: 1,
        uploadDate: '2026-04-01',
        preparedBy: 'Admin',
        approvalStatus: 'Approved',
        documentStatus: 'Verified',
        tags: [],
        remarks: '',
        isArchived: false,
        updatedAt: '2026-04-01',
      },
    ];

    const forgedClientUser = makeUser({
      id: 'usr-cl-1',
      role: 'Staff',
      designationTemplate: 'client_login',
      documentAccessLevel: 'None',
      suiteAccess: { ...createEmptySuiteAccess(), utilities: true },
      clientAllocation: { mode: 'all', clientCodes: [], clientGroupIds: [], departments: [] },
      allowedClientCodes: [],
    });

    assert.equal(isClientLoginUser(forgedClientUser), true);
    const resolvedCodes = resolveEffectiveAllowedClientCodes(forgedClientUser, state);
    assert.ok(resolvedCodes instanceof Set, 'client_login must never resolve to ALL');
    assert.equal(resolvedCodes.size, 0);

    const assignedClientUser = makeUser({
      id: 'usr-cl-2',
      role: 'Staff',
      designationTemplate: 'client_login',
      documentAccessLevel: 'None',
      suiteAccess: { ...createEmptySuiteAccess(), utilities: true },
      clientAllocation: { mode: 'selected', clientCodes: ['C001'], clientGroupIds: [], departments: [] },
      allowedClientCodes: ['C001'],
    });
    const scoped = filterAppStateForUser(migrateGovernanceState(state), assignedClientUser);
    assert.deepEqual(scoped.clients?.map((c) => c.code), ['C001']);
    assert.deepEqual(scoped.clientGroups, []);
    assert.deepEqual(scoped.payrollEmployees, []);
    assert.deepEqual(scoped.centralDocuments, [], 'documentAccessLevel=None must strip all centralDocuments');

    assert.equal(hasClientPermission(assignedClientUser, 'uploadDocuments'), false);
    assert.equal(hasClientPermission(assignedClientUser, 'downloadDocuments'), false);
    assert.equal(
      hasClientPermission(makeUser({ role: 'Articles', documentAccessLevel: 'View Only' }), 'uploadDocuments'),
      false
    );
    assert.equal(
      hasClientPermission(makeUser({ role: 'Articles', documentAccessLevel: 'View Only' }), 'downloadDocuments'),
      true
    );
  });

  await test('HTTP API persists 14-designation fields, forces client_login isolation, and enforces Document Vault upload level', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taxmaster-brand-test-'));
    const { app } = await createTaxMasterApp({ dataDir: tmpDir, attachVite: false });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123' }),
      });
      assert.equal(adminLoginRes.status, 200);
      const adminToken = ((await adminLoginRes.json()) as any).sessionToken as string;

      // Provision GST Executive with defaultLandingSuite=gst, View Only vault, assignedModules
      const gstCreateRes = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: {
            id: 'usr-gst-desig',
            name: 'Riya GST',
            username: 'riya.gst',
            email: 'riya@firm.local',
            password: 'Password@123',
            role: 'Articles',
            designationTemplate: 'gst_executive',
            defaultLandingSuite: 'gst',
            documentAccessLevel: 'View Only',
            assignedModules: { gst: ['dashboard', 'returns'] },
            accountStatus: 'Active',
            suiteAccess: { ...createEmptySuiteAccess(), gst: true },
            clientAllocation: { mode: 'selected', clientCodes: ['C001'], clientGroupIds: [], departments: [] },
          },
          initialTemplateId: 'tpl-gst-exec',
        }),
      });
      assert.equal(gstCreateRes.status, 200);

      // Provision client_login attempting mode='all' -> server must force mode='selected'
      const clientCreateRes = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: {
            id: 'usr-cl-portal',
            name: 'Acme Client Portal',
            username: 'acme.portal',
            email: 'acme@client.local',
            password: 'Password@123',
            role: 'Staff',
            designationTemplate: 'client_login',
            defaultLandingSuite: 'welcome',
            documentAccessLevel: 'Upload & View',
            accountStatus: 'Active',
            suiteAccess: { ...createEmptySuiteAccess(), utilities: true },
            clientAllocation: { mode: 'all', clientCodes: ['C001'], clientGroupIds: [], departments: [] },
          },
          initialTemplateId: 'tpl-client-login',
        }),
      });
      assert.equal(clientCreateRes.status, 200);
      const clientCreateJson = (await clientCreateRes.json()) as any;
      assert.equal(clientCreateJson.user.clientAllocation.mode, 'selected');

      // Login as GST Executive and check sanitized session fields + View Only upload block
      const gstLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'riya.gst', password: 'Password@123' }),
      });
      assert.equal(gstLoginRes.status, 200);
      const gstLogin = (await gstLoginRes.json()) as any;
      assert.equal(gstLogin.user.designationTemplate, 'gst_executive');
      assert.equal(gstLogin.user.defaultLandingSuite, 'gst');
      assert.equal(gstLogin.user.documentAccessLevel, 'View Only');
      assert.deepEqual(gstLogin.user.assignedModules, { gst: ['dashboard', 'returns'] });

      // Upload attempt by View Only user -> 403 Forbidden
      const uploadBlocked = await fetch(`${baseUrl}/api/files/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gstLogin.sessionToken}` },
        body: JSON.stringify({
          fileName: 'gstr1.pdf',
          mimeType: 'application/pdf',
          base64Data: Buffer.from('hello').toString('base64'),
          suite: 'gst',
          clientCode: 'C001',
        }),
      });
      assert.equal(uploadBlocked.status, 403);

      // Non-admin attempt on governance route -> 403 Forbidden
      const nonAdminGov = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gstLogin.sessionToken}` },
        body: JSON.stringify({ user: { id: 'x', username: 'x', email: 'x@x.local', password: 'Password@123', role: 'Admin' } }),
      });
      assert.equal(nonAdminGov.status, 403);

      // Login as client_login and confirm uploading to GENERAL or C002 is blocked -> 403 Forbidden
      const clLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'acme.portal', password: 'Password@123' }),
      });
      assert.equal(clLoginRes.status, 200);
      const clLogin = (await clLoginRes.json()) as any;
      const clCrossClientUpload = await fetch(`${baseUrl}/api/files/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clLogin.sessionToken}` },
        body: JSON.stringify({
          fileName: 'other.pdf',
          mimeType: 'application/pdf',
          base64Data: Buffer.from('hello').toString('base64'),
          suite: 'utilities',
          clientCode: 'GENERAL',
        }),
      });
      assert.equal(clCrossClientUpload.status, 403);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  console.log(`\nCompleted: ${passed}/5 branding, themes & 14-designation tests passed.`);
  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
}

runTests();
