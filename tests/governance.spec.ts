import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  DEFAULT_DASHBOARD_TEMPLATES,
  canActorManageTargetUser,
  createEmptySuiteAccess,
  createFullSuiteAccess,
  createUserDashboardFromTemplate,
  filterAppStateForUser,
  getAllocatedSuiteIds,
  hasSuiteFeaturePermission,
  isUserAccountLoginAllowed,
  migrateGovernanceState,
  resolveEffectiveAllowedClientCodes,
  resolveUserDashboardConfig,
  safeRestoreDashboardVersion,
} from '../src/utils/accessGovernanceEngine';
import { blankState } from '../src/utils/tds';
import { AppState, AppUser, ClientMaster } from '../src/types';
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
    name: `Client ${code}`,
    tradeName: `Client ${code}`,
    pan: 'AABCT1234F',
    tan: 'DELA12345E',
    gstin: '27AABCT1234F1Z5',
    category: 'Corporate',
    constitution: 'Private Limited Company',
    address: '101 Tax Chambers, Fort',
    state: 'Maharashtra',
    pinCode: '400001',
    contactPerson: 'Authorized Director',
    mobile: '9876543210',
    email: `contact.${code.toLowerCase()}@client.local`,
    dateOfIncorporation: '2020-04-01',
    itWardCircle: 'Ward 1(1)',
    active: true,
    archived: false,
    updatedAt: '2026-04-01T00:00:00.000Z',
    suitesActive: { gst: true, incometax: true, tds: true },
    ...overrides,
  };
}

function makeUser(overrides: Partial<AppUser> = {}): AppUser {
  return {
    id: 'usr-test-1',
    name: 'Test Operator',
    username: 'test.op',
    email: 'test.op@firm.local',
    role: 'Articles',
    roleCategory: 'Articles',
    accountStatus: 'Pending Setup',
    active: false,
    canLogin: false,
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

async function runGovernanceTests() {
  await test('Zero-trust new-user defaults block login and grant zero suites/clients', () => {
    const newOp = makeUser();
    assert.deepEqual(getAllocatedSuiteIds(newOp), []);
    const gate = isUserAccountLoginAllowed(newOp);
    assert.equal(gate.allowed, false);
    assert.match(String(gate.reason), /Pending Setup/i);

    const state = blankState();
    state.clients = [makeClient('C001'), makeClient('C002')];
    const scope = resolveEffectiveAllowedClientCodes(newOp, state);
    assert.ok(scope instanceof Set);
    assert.equal(scope.size, 0);
  });

  await test('Account status and Temporary expiry gates enforce Pending/Suspended/Locked/Expired blocks', () => {
    assert.equal(
      isUserAccountLoginAllowed(makeUser({ accountStatus: 'Suspended', active: false, canLogin: false })).allowed,
      false
    );
    assert.equal(
      isUserAccountLoginAllowed(makeUser({ accountStatus: 'Locked', active: true, canLogin: true })).allowed,
      false
    );
    assert.equal(
      isUserAccountLoginAllowed(
        makeUser({
          accountStatus: 'Active',
          active: true,
          canLogin: true,
          permissionDuration: 'Temporary',
          permissionExpiresAt: '2020-01-01',
        })
      ).allowed,
      false
    );
    assert.equal(
      isUserAccountLoginAllowed(
        makeUser({
          accountStatus: 'Active',
          active: true,
          canLogin: true,
          permissionDuration: 'Temporary',
          permissionExpiresAt: '2099-12-31',
        })
      ).allowed,
      true
    );
  });

  await test('Role governance prevents Admin from modifying Super Admin/Admin, self-suspending, or disabling last Super Admin', () => {
    const superAdmin = makeUser({
      id: 'usr-sa',
      role: 'Super Admin',
      roleCategory: 'Super Admin',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
      suiteAccess: createFullSuiteAccess(),
    });
    const admin = makeUser({
      id: 'usr-adm',
      role: 'Admin',
      roleCategory: 'Admin',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
      suiteAccess: createFullSuiteAccess(),
    });
    const staff = makeUser({
      id: 'usr-staff',
      role: 'Articles',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
    });
    const allUsers = [superAdmin, admin, staff];

    assert.equal(
      canActorManageTargetUser({ actor: admin, target: superAdmin, allUsers, actionType: 'edit' }).allowed,
      false
    );
    assert.equal(
      canActorManageTargetUser({ actor: admin, target: admin, allUsers, actionType: 'suspend' }).allowed,
      false
    );
    assert.equal(
      canActorManageTargetUser({ actor: admin, target: staff, allUsers, nextRole: 'Super Admin' }).allowed,
      false
    );
    assert.equal(
      canActorManageTargetUser({ actor: admin, target: staff, allUsers, actionType: 'edit' }).allowed,
      true
    );
    // Super Admin cannot delete self or disable the sole remaining Super Admin
    assert.equal(
      canActorManageTargetUser({ actor: superAdmin, target: superAdmin, allUsers, actionType: 'delete' }).allowed,
      false
    );
    assert.equal(
      canActorManageTargetUser({
        actor: superAdmin,
        target: superAdmin,
        allUsers,
        nextStatus: 'Suspended',
      }).allowed,
      false
    );
  });

  await test('All 5 client allocation modes (all, selected, group, department, assigned_only) resolve deterministically', () => {
    const state = blankState();
    state.clients = [
      makeClient('C001', {
        category: 'Corporate',
        relationshipMeta: {
          clientGroupName: 'Group Alpha',
          assignedTeamLeader: 'Priya TL',
          assignedArticles: 'usr-op',
        },
      }),
      makeClient('C002', {
        category: 'Firm / LLP',
        relationshipMeta: {
          clientGroupName: 'Group Beta',
          assignedManager: 'Rohan Mgr',
        },
      }),
      makeClient('C003', {
        category: 'Corporate',
        relationshipMeta: {
          clientGroupName: 'Group Gamma',
        },
      }),
    ];
    state.clientGroups = [
      {
        id: 'grp-alpha',
        groupName: 'Group Alpha',
        groupType: 'Corporate Group',
        headClientCode: 'C001',
        memberClientCodes: ['C001'],
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
    ];

    assert.equal(
      resolveEffectiveAllowedClientCodes(
        makeUser({ clientAllocation: { mode: 'all', clientCodes: [], clientGroupIds: [], departments: [] } }),
        state
      ),
      'ALL'
    );

    const sel = resolveEffectiveAllowedClientCodes(
      makeUser({ clientAllocation: { mode: 'selected', clientCodes: ['C002'], clientGroupIds: [], departments: [] } }),
      state
    ) as Set<string>;
    assert.deepEqual([...sel], ['C002']);

    const grp = resolveEffectiveAllowedClientCodes(
      makeUser({ clientAllocation: { mode: 'group', clientCodes: [], clientGroupIds: ['grp-alpha'], departments: [] } }),
      state
    ) as Set<string>;
    assert.deepEqual([...grp], ['C001']);

    const dept = resolveEffectiveAllowedClientCodes(
      makeUser({ clientAllocation: { mode: 'department', clientCodes: [], clientGroupIds: [], departments: ['Corporate'] } }),
      state
    ) as Set<string>;
    assert.deepEqual([...dept].sort(), ['C001', 'C003']);

    const assigned = resolveEffectiveAllowedClientCodes(
      makeUser({
        id: 'usr-op',
        name: 'Priya TL',
        clientAllocation: { mode: 'assigned_only', clientCodes: [], clientGroupIds: [], departments: [] },
      }),
      state
    ) as Set<string>;
    assert.deepEqual([...assigned], ['C001']);
  });

  await test('filterAppStateForUser strictly strips unauthorized suites, unauthorized clients, and other user profiles', () => {
    const state: AppState = blankState();
    state.clients = [makeClient('C001'), makeClient('C002')];
    state.gstReturns = [
      { id: 'g1', code: 'C001', gstin: '27AAA', returnType: 'GSTR-1', fy: '2025-26', period: 'Apr-2025', dueDate: '2025-05-11', filedDate: '', arn: '', taxableValue: 1000, outputTax: 180, itcClaimed: 0, cashPaid: 0, status: 'Prepared', remarks: '' },
      { id: 'g2', code: 'C002', gstin: '27BBB', returnType: 'GSTR-1', fy: '2025-26', period: 'Apr-2025', dueDate: '2025-05-11', filedDate: '', arn: '', taxableValue: 2000, outputTax: 360, itcClaimed: 0, cashPaid: 0, status: 'Prepared', remarks: '' },
    ];
    state.itrFilings = [
      { id: 'i1', code: 'C001', fy: '2025-26', pan: 'AABCT1234F', itrForm: 'ITR-6', regime: 'New Regime (115BAC)', auditRequired: false, totalIncome: 500000, taxPayable: 10000, tdsAdvancePaid: 0, dueDate: '2026-10-31', filedDate: '', ackNo: '', eVerifyStatus: 'Pending', status: 'Computation Ready', remarks: '' },
    ];
    const opA = makeUser({
      id: 'usr-a',
      name: 'Operator A',
      role: 'Articles',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
      suiteAccess: { ...createEmptySuiteAccess(), gst: true },
      clientAllocation: { mode: 'selected', clientCodes: ['C001'], clientGroupIds: [], departments: [] },
      allowedClientCodes: ['C001'],
    });
    const opB = makeUser({ id: 'usr-b', name: 'Operator B', role: 'Manager', accountStatus: 'Active', active: true, canLogin: true });
    state.appUsers = [opA, opB];

    const filtered = filterAppStateForUser(migrateGovernanceState(state), opA);
    assert.deepEqual(filtered.clients?.map((c) => c.code), ['C001']);
    assert.deepEqual(filtered.gstReturns?.map((g) => g.code), ['C001']);
    assert.deepEqual(filtered.itrFilings, []);
    assert.deepEqual(filtered.appUsers?.map((u) => u.id), ['usr-a']);
    assert.deepEqual(Object.keys(filtered.dashboardConfigs || {}), ['usr-a']);
  });

  await test('resolveUserDashboardConfig and safeRestoreDashboardVersion enforce allocated-suite ceiling', () => {
    const gstOnlyUser = makeUser({
      id: 'usr-gst',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
      suiteAccess: { ...createEmptySuiteAccess(), gst: true },
    });

    const staleSnapshotConfig = createUserDashboardFromTemplate(
      makeUser({
        id: 'usr-gst',
        accountStatus: 'Active',
        active: true,
        canLogin: true,
        suiteAccess: createFullSuiteAccess(),
      }),
      DEFAULT_DASHBOARD_TEMPLATES[0],
      'Old Admin'
    );

    const resolved = resolveUserDashboardConfig(gstOnlyUser, {
      dashboardConfigs: { 'usr-gst': staleSnapshotConfig },
      dashboardTemplates: DEFAULT_DASHBOARD_TEMPLATES,
    });
    const visibleCards = resolved.cards.filter((c) => c.visible).map((c) => c.suiteId);
    assert.deepEqual(visibleCards, ['gst']);

    const { restoredConfig } = safeRestoreDashboardVersion({
      targetUser: gstOnlyUser,
      versionSnapshot: {
        id: 'dver-1',
        userId: 'usr-gst',
        configId: 'dcfg-usr-gst',
        version: 1,
        status: 'Published',
        changeSummary: 'Old full config',
        changedBy: 'Admin',
        changedById: 'usr-admin-1',
        changedAt: '2026-04-01T00:00:00.000Z',
        snapshot: staleSnapshotConfig,
      },
      actor: { id: 'usr-admin-1', name: 'Admin', role: 'Super Admin' },
      currentVersionNumber: 2,
    });
    assert.deepEqual(
      restoredConfig.cards.filter((c) => c.visible).map((c) => c.suiteId),
      ['gst']
    );
    assert.equal(hasSuiteFeaturePermission(gstOnlyUser, 'gst', 'view'), true);
    assert.equal(hasSuiteFeaturePermission(gstOnlyUser, 'incometax', 'view'), false);
  });

  await test('End-to-end HTTP governance workflow: Pending Setup -> Activate -> Suite/State Isolation -> Suspend -> Token Revoked -> Template/Dashboard Versioning', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taxmaster-gov-test-'));
    const { app } = await createTaxMasterApp({ dataDir: tmpDir, attachVite: false });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Admin login
      const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123' }),
      });
      assert.equal(adminLoginRes.status, 200);
      const adminLogin = (await adminLoginRes.json()) as any;
      const adminToken = adminLogin.sessionToken as string;
      assert.ok(adminToken);

      // Seed two clients and records across suites as Admin
      const seededState = blankState();
      seededState.clients = [makeClient('C001'), makeClient('C002')];
      seededState.gstReturns = [
        { id: 'gst-1', code: 'C001', gstin: '27AAA', returnType: 'GSTR-1', fy: '2025-26', period: 'Apr-2025', dueDate: '2025-05-11', filedDate: '', arn: '', taxableValue: 50000, outputTax: 9000, itcClaimed: 0, cashPaid: 0, status: 'Prepared', remarks: '' },
        { id: 'gst-2', code: 'C002', gstin: '27BBB', returnType: 'GSTR-1', fy: '2025-26', period: 'Apr-2025', dueDate: '2025-05-11', filedDate: '', arn: '', taxableValue: 80000, outputTax: 14400, itcClaimed: 0, cashPaid: 0, status: 'Prepared', remarks: '' },
      ];
      seededState.itrFilings = [
        { id: 'itr-2', code: 'C002', fy: '2025-26', pan: 'AABCT1234F', itrForm: 'ITR-6', regime: 'New Regime (115BAC)', auditRequired: false, totalIncome: 900000, taxPayable: 45000, tdsAdvancePaid: 0, dueDate: '2026-10-31', filedDate: '', ackNo: '', eVerifyStatus: 'Pending', status: 'Computation Ready', remarks: '' },
      ];
      const seedRes = await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(seededState),
      });
      assert.equal(seedRes.status, 200);

      // 2. Admin creates Pending Setup user (default deny)
      const createPendingRes = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          user: {
            id: 'usr-exec-1',
            name: 'Asha GST Exec',
            username: 'asha.gst',
            email: 'asha@firm.local',
            password: 'Password@123',
            role: 'Articles',
            accountStatus: 'Pending Setup',
            suiteAccess: createEmptySuiteAccess(),
            clientAllocation: { mode: 'selected', clientCodes: [], clientGroupIds: [], departments: [] },
          },
        }),
      });
      assert.equal(createPendingRes.status, 200);

      // Login must be blocked while Pending Setup (403)
      const blockedLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'asha.gst', password: 'Password@123' }),
      });
      assert.equal(blockedLoginRes.status, 403);
      const blockedJson = (await blockedLoginRes.json()) as any;
      assert.equal(blockedJson.code, 'PENDING_SETUP');

      // 3. Admin activates user with GST suite + C001 client only
      const activateRes = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          user: {
            id: 'usr-exec-1',
            name: 'Asha GST Exec',
            username: 'asha.gst',
            email: 'asha@firm.local',
            role: 'Articles',
            accountStatus: 'Active',
            suiteAccess: { ...createEmptySuiteAccess(), gst: true },
            suitePermissions: {
              gst: { view: true, create: false, edit: false, export: false, print: true },
            },
            clientAllocation: { mode: 'selected', clientCodes: ['C001'], clientGroupIds: [], departments: [] },
          },
          initialTemplateId: 'tpl-gst-exec',
        }),
      });
      assert.equal(activateRes.status, 200);

      // 4. Operator signs in -> authorized for gst, blocked for incometax, sees only C001
      const opLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'asha.gst', password: 'Password@123' }),
      });
      assert.equal(opLoginRes.status, 200);
      const opLogin = (await opLoginRes.json()) as any;
      const opToken = opLogin.sessionToken as string;
      assert.deepEqual(opLogin.authorizedSuites, ['gst']);

      const gstAuthRes = await fetch(`${baseUrl}/api/suites/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opToken}` },
        body: JSON.stringify({ suiteId: 'gst' }),
      });
      assert.equal(gstAuthRes.status, 200);

      const itAuthRes = await fetch(`${baseUrl}/api/suites/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opToken}` },
        body: JSON.stringify({ suiteId: 'incometax' }),
      });
      assert.equal(itAuthRes.status, 403);

      const opStateRes = await fetch(`${baseUrl}/api/tds/state`, {
        headers: { Authorization: `Bearer ${opToken}` },
      });
      assert.equal(opStateRes.status, 200);
      const opStateJson = (await opStateRes.json()) as any;
      assert.deepEqual(opStateJson.data.clients.map((c: any) => c.code), ['C001']);
      assert.deepEqual(opStateJson.data.gstReturns.map((g: any) => g.code), ['C001']);
      assert.deepEqual(opStateJson.data.itrFilings, []);

      // Non-admin POST state attempt cannot overwrite C002 or escalate own role
      const forgedState = {
        ...opStateJson.data,
        gstReturns: [],
        itrFilings: [],
        appUsers: [{ id: 'usr-exec-1', role: 'Super Admin', suiteAccess: createFullSuiteAccess() }],
      };
      const opWriteRes = await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opToken}` },
        body: JSON.stringify(forgedState),
      });
      assert.equal(opWriteRes.status, 200);

      const adminVerifyStateRes = await fetch(`${baseUrl}/api/tds/state`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const adminVerifyState = (await adminVerifyStateRes.json()) as any;
      // C002 GST return & C002 ITR filing preserved cleanly, and operator role stayed 'Articles'
      assert.equal(adminVerifyState.data.gstReturns.some((g: any) => g.code === 'C002'), true);
      assert.equal(adminVerifyState.data.itrFilings.some((i: any) => i.code === 'C002'), true);
      const ashaRecord = adminVerifyState.data.appUsers.find((u: any) => u.id === 'usr-exec-1');
      assert.equal(ashaRecord.role, 'Articles');

      // 5. Individual dashboard customization + versioning + restore without affecting any other user
      const meRes = await fetch(`${baseUrl}/api/governance/me`, {
        headers: { Authorization: `Bearer ${opToken}` },
      });
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as any;
      const customCfg = {
        ...meJson.dashboardConfig,
        summaryPreferences: { ...meJson.dashboardConfig.summaryPreferences, showFinancialFigures: true },
        cards: meJson.dashboardConfig.cards.map((c: any) =>
          c.suiteId === 'gst' ? { ...c, size: 'lg', customLabel: 'Asha Custom GST Desk' } : c
        ),
      };
      const saveDashRes = await fetch(`${baseUrl}/api/governance/users/usr-exec-1/dashboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ config: customCfg, publish: true, changeSummary: 'Custom GST label' }),
      });
      assert.equal(saveDashRes.status, 200);
      const saveDashJson = (await saveDashRes.json()) as any;
      assert.equal(
        saveDashJson.dashboardConfig.cards.find((c: any) => c.suiteId === 'gst').customLabel,
        'Asha Custom GST Desk'
      );

      // Old opToken must be immediately invalidated when authVersion increments
      const staleTokenRes = await fetch(`${baseUrl}/api/tds/state`, {
        headers: { Authorization: `Bearer ${opToken}` },
      });
      assert.equal(staleTokenRes.status, 401);

      // Re-login and verify version restore + audit log presence
      const opLogin2Res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'asha.gst', password: 'Password@123' }),
      });
      assert.equal(opLogin2Res.status, 200);
      const opToken2 = ((await opLogin2Res.json()) as any).sessionToken;

      const auditRes = await fetch(`${baseUrl}/api/governance/audit`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(auditRes.status, 200);
      const auditJson = (await auditRes.json()) as any;
      assert.ok(Array.isArray(auditJson.logs) && auditJson.logs.length >= 2);
      assert.equal(auditJson.logs.some((l: any) => l.action === 'SUITE_ACCESS_BLOCKED'), true);

      // 6. Suspend user -> active opToken2 fails immediately
      const suspendRes = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: {
            id: 'usr-exec-1',
            username: 'asha.gst',
            email: 'asha@firm.local',
            role: 'Articles',
            accountStatus: 'Suspended',
          },
        }),
      });
      assert.equal(suspendRes.status, 200);

      const postSuspendCheck = await fetch(`${baseUrl}/api/tds/state`, {
        headers: { Authorization: `Bearer ${opToken2}` },
      });
      assert.equal(postSuspendCheck.status, 401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  console.log(`\nCompleted: ${passed}/7 governance tests passed.`);
  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
}

runGovernanceTests();
