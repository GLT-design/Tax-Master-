import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createTaxMasterApp } from '../server';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import {
  routeDepartmentsFromInstruction,
  runMasterOrchestratorAgent,
} from '../server/masterOrchestratorAgent';
import type {
  AccountGroup,
  AccountingVoucher,
  AppState,
  AppUser,
  ClientMaster,
  GstReturnRecord,
  LedgerAccount,
} from '../src/types';
import { createEmptySuiteAccess, createFullSuiteAccess } from '../src/utils/accessGovernanceEngine';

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

function makeClient(code: string, name: string): ClientMaster {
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
    email: `${code.toLowerCase()}@firm.test`,
    mobile: '9800000001',
    contactPerson: 'Director',
    address: 'Mumbai',
    state: 'Maharashtra',
    pinCode: '400001',
    dateOfIncorporation: '2020-04-01',
    active: true,
    archived: false,
    updatedAt: '2026-04-01T00:00:00.000Z',
    suitesActive: { gst: true, incometax: true, tds: true, accounting: true, audit: true, company_tax: true },
  };
}

function makeUser(overrides: Partial<AppUser> & { id: string; username: string; email: string }): AppUser {
  return {
    name: overrides.username,
    role: 'Team Leader',
    roleCategory: 'Team Leader',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: { ...createEmptySuiteAccess(), gst: true, accounting: true, audit: true, incometax: true },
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

function makeConflictingBooksAndGst(code: string, fy: string): {
  gstReturns: GstReturnRecord[];
  accountGroups: AccountGroup[];
  ledgerAccounts: LedgerAccount[];
  accountingVouchers: AccountingVoucher[];
} {
  return {
    gstReturns: [
      {
        id: `gstr1-${code}`,
        code,
        fy,
        gstin: '27AABCC1111D1Z5',
        period: 'Q1 (Apr-Jun)',
        returnType: 'GSTR-1',
        dueDate: '2025-07-11',
        filedDate: '2025-07-10',
        arn: 'ARN12345',
        taxableValue: 1200000,
        outputTax: 216000,
        itcClaimed: 0,
        cashPaid: 0,
        status: 'Filed',
        remarks: '',
      },
      {
        id: `gstr3b-${code}`,
        code,
        fy,
        gstin: '27AABCC1111D1Z5',
        period: 'Q1 (Apr-Jun)',
        returnType: 'GSTR-3B',
        dueDate: '2025-07-20',
        filedDate: '2025-07-19',
        arn: 'ARN12346',
        taxableValue: 1200000,
        outputTax: 216000,
        itcClaimed: 50000,
        cashPaid: 166000,
        status: 'Filed',
        remarks: '',
      },
    ],
    accountGroups: [
      { id: 'grp-asset', code, name: 'Current Assets', nature: 'Asset', scheduleIIIHead: 'Current Assets' },
      { id: 'grp-income', code, name: 'Revenue from Operations', nature: 'Income', scheduleIIIHead: 'Revenue from Operations' },
    ],
    ledgerAccounts: [
      {
        id: 'debtor-1',
        code,
        name: 'Sundry Debtors',
        groupId: 'grp-asset',
        nature: 'Asset',
        openingBalance: 0,
        openingType: 'Dr',
        active: true,
      },
      {
        id: 'sales-1',
        code,
        name: 'Sales Revenue',
        groupId: 'grp-income',
        nature: 'Income',
        openingBalance: 0,
        openingType: 'Cr',
        active: true,
      },
    ],
    accountingVouchers: [
      {
        id: `vch-sales-${code}`,
        code,
        fy,
        voucherNo: 'SLS/001',
        voucherType: 'Sales',
        voucherDate: '2025-06-15',
        narration: 'Sales turnover in books higher than GSTR-1',
        totalDebit: 1850000,
        totalCredit: 1850000,
        status: 'Approved',
        createdBy: 'Accountant',
        createdAt: '2025-06-15T10:00:00.000Z',
        lines: [
          { id: 'l1', ledgerId: 'debtor-1', ledgerName: 'Sundry Debtors', drCr: 'Dr', amount: 1850000 },
          { id: 'l2', ledgerId: 'sales-1', ledgerName: 'Sales Revenue', drCr: 'Cr', amount: 1850000 },
        ],
      },
    ],
  };
}

async function runTests() {
  await test('routeDepartmentsFromInstruction routes instructions accurately across all specialties', () => {
    const taxAndGst = routeDepartmentsFromInstruction(
      'Run Tax Audit 44AB, GST GSTR-2B reconciliation, and TDS 26Q challan check.'
    );
    assert.ok(taxAndGst.includes('D_TAX_AUDIT'));
    assert.ok(taxAndGst.includes('B_GST'));
    assert.ok(taxAndGst.includes('C_TDS_TCS'));

    const corpNotice = routeDepartmentsFromInstruction(
      'Draft reply to Sec 148A notice and verify ROC AOC-4 and MAT 115BAA.'
    );
    assert.ok(corpNotice.includes('K_TAX_NOTICE'));
    assert.ok(corpNotice.includes('L_CORPORATE'));

    const full = routeDepartmentsFromInstruction('Perform complete year-end end-to-end review');
    assert.ok(full.includes('G_ACCOUNTING'));
    assert.ok(full.includes('B_GST'));
    assert.ok(full.includes('D_TAX_AUDIT'));
    assert.ok(full.includes('A_INCOME_TAX'));
  });

  await test('runMasterOrchestratorAgent flags GSTR-1 vs Books turnover conflict & enforces per-department RBAC', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p9-master-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const { gstReturns, accountGroups, ledgerAccounts, accountingVouchers } =
        makeConflictingBooksAndGst('C001', '2025-26');
      const state: AppState = {
        clients: [makeClient('C001', 'Alpha Pvt Ltd')],
        deductors: [],
        records: [],
        gstReturns,
        accountGroups,
        ledgerAccounts,
        accountingVouchers,
      } as unknown as AppState;

      // Operator ONLY authorized for G_ACCOUNTING, B_GST, O_QUALITY_CONTROL — NOT D_TAX_AUDIT or A_INCOME_TAX
      const partialOp = makeUser({
        id: 'usr-part-p9',
        username: 'part.p9',
        email: 'part.p9@firm.test',
        suiteAccess: { ...createEmptySuiteAccess(), gst: true, accounting: true },
        aiWorkforceAccess: {
          enabled: true,
          maxAutonomyLevel: 2,
          allowedDepartments: ['G_ACCOUNTING', 'B_GST', 'D_TAX_AUDIT', 'A_INCOME_TAX', 'O_QUALITY_CONTROL'],
          canApproveStage3: false,
          canAuthorizeStage4: false,
          dailyJobLimit: 50,
          monthlyTokenQuota: 100000,
        },
      });

      const res = await runMasterOrchestratorAgent({
        state,
        store,
        actor: partialOp,
        clientCode: 'C001',
        fy: '2025-26',
        instruction: 'Reconcile GST turnover with Accounting books and check Tax Audit and Income Tax.',
      });

      assert.ok(res.assignment.id.startsWith('master-'));
      assert.ok(res.assignment.departmentsDispatched.includes('G_ACCOUNTING'));
      assert.ok(res.assignment.departmentsDispatched.includes('B_GST'));
      assert.equal(res.assignment.departmentsDispatched.includes('D_TAX_AUDIT'), false);
      assert.equal(res.assignment.departmentsDispatched.includes('A_INCOME_TAX'), false);

      const skippedCodes = res.skippedDepartments.map((s) => s.department);
      assert.ok(skippedCodes.includes('D_TAX_AUDIT'), 'D_TAX_AUDIT must be skipped when audit suite is unallocated');
      assert.ok(skippedCodes.includes('A_INCOME_TAX'), 'A_INCOME_TAX must be skipped when incometax suite is unallocated');

      assert.ok(
        res.crossSuiteConflicts.some((c) => /Turnover Conflict.*Dept B GST vs Dept G Books/i.test(c)),
        `Expected GSTR-1 vs Books turnover conflict, got: ${JSON.stringify(res.crossSuiteConflicts)}`
      );
      assert.ok(res.totalWorkingPapersCount >= 3);
      assert.ok(res.totalCalculationTracesCount >= 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('HTTP Integration: Master Orchestrator -> Assignment Detail + Client IDOR + Policy Governance + Stage 3/4 Sign-Off', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p9-http-'));
    const { app } = await createTaxMasterApp({
      dataDir: tmpDataDir,
      attachVite: false,
      rootSecretHint: 'phase9-secret-key',
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: 'admin',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        }),
      });
      const partnerToken = ((await adminRes.json()) as any).sessionToken as string;
      assert.ok(partnerToken);

      const { gstReturns, accountGroups, ledgerAccounts, accountingVouchers } =
        makeConflictingBooksAndGst('C001', '2025-26');
      const stateRes = await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({
          clients: [makeClient('C001', 'Alpha Pvt Ltd'), makeClient('C002', 'Beta Secret Corp')],
          deductors: [],
          records: [],
          gstReturns,
          accountGroups,
          ledgerAccounts,
          accountingVouchers,
        }),
      });
      assert.equal(stateRes.status, 200);

      // Create C001-only Reviewer
      const createRevRes = await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({
          user: makeUser({
            id: 'usr-rev-p9',
            username: 'rev.p9',
            email: 'rev.p9@firm.test',
            password: 'Password@123',
            role: 'Reviewer',
            roleCategory: 'Manager',
            suiteAccess: { ...createFullSuiteAccess() },
            allowedClientCodes: ['C001'],
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 3,
              allowedDepartments: ['G_ACCOUNTING', 'B_GST', 'D_TAX_AUDIT', 'O_QUALITY_CONTROL'],
              canApproveStage3: true,
              canAuthorizeStage4: false,
              dailyJobLimit: 50,
              monthlyTokenQuota: 200000,
            },
          }),
        }),
      });
      assert.equal(createRevRes.status, 200);

      const revLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'rev.p9', password: 'Password@123' }),
      });
      const revToken = ((await revLogin.json()) as any).sessionToken as string;

      // 1. Partner runs Master Orchestrator for C002 (creates C002 assignment)
      const c2MasterRes = await fetch(`${baseUrl}/api/ai-workforce/master/orchestrate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({
          clientCode: 'C002',
          fy: '2025-26',
          instruction: 'Check Tax Audit Sec 44AB readiness for C002',
        }),
      });
      assert.equal(c2MasterRes.status, 200);
      const c2AssignmentId = ((await c2MasterRes.json()) as any).result.assignment.id as string;

      // 2. C001-only Reviewer fetching C002 assignment detail must get 403 CLIENT_SCOPE_DENIED
      const idorRes = await fetch(`${baseUrl}/api/ai-workforce/assignments/${c2AssignmentId}`, {
        headers: { Authorization: `Bearer ${revToken}` },
      });
      assert.equal(idorRes.status, 403);
      assert.equal(((await idorRes.json()) as any).code, 'CLIENT_SCOPE_DENIED');

      // 3. C001-only Reviewer runs Master Orchestrator on C001
      const c1MasterRes = await fetch(`${baseUrl}/api/ai-workforce/master/orchestrate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({
          clientCode: 'C001',
          fy: '2025-26',
          instruction: 'Reconcile GST GSTR-1/3B with Accounting Trial Balance and check Tax Audit 44AB.',
        }),
      });
      assert.equal(c1MasterRes.status, 200);
      const c1Body = (await c1MasterRes.json()) as any;
      const masterId = c1Body.result.assignment.id as string;
      assert.ok(c1Body.result.crossSuiteConflicts.length >= 1);

      // 4. Inspect full engagement detail via GET /api/ai-workforce/assignments/:id
      const detailRes = await fetch(`${baseUrl}/api/ai-workforce/assignments/${masterId}`, {
        headers: { Authorization: `Bearer ${revToken}` },
      });
      assert.equal(detailRes.status, 200);
      const detail = (await detailRes.json()) as any;
      assert.equal(detail.assignment.id, masterId);
      assert.ok(detail.workingPapers.length >= 3);
      assert.ok(detail.traces.length >= 2);

      // 5. Resolve any Critical/High exceptions so Dept O QC passes
      for (const ex of detail.exceptions as any[]) {
        if (ex.riskLevel === 'Critical' || ex.riskLevel === 'High') {
          const patchRes = await fetch(`${baseUrl}/api/ai-workforce/exceptions/${ex.id}/resolve`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
            body: JSON.stringify({ resolutionStatus: 'Resolved', resolutionNote: 'Cleared in Phase 9 test.' }),
          });
          assert.equal(patchRes.status, 200);
        }
      }

      // Run Dept O QC -> Stage 2 -> Stage 3 Reviewer -> Stage 4 Partner
      const qcRes = await fetch(`${baseUrl}/api/ai-workforce/quality-check/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ assignmentId: masterId }),
      });
      assert.equal(qcRes.status, 200);
      assert.equal(((await qcRes.json()) as any).report.passed, true);

      const s3Res = await fetch(`${baseUrl}/api/ai-workforce/assignments/${masterId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ targetStage: 'PROFESSIONAL_REVIEW', notes: 'Master pack reviewed.' }),
      });
      assert.equal(s3Res.status, 200);

      const s4Res = await fetch(`${baseUrl}/api/ai-workforce/assignments/${masterId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({ targetStage: 'FINAL_AUTHORISATION', decision: 'Approved' }),
      });
      assert.equal(s4Res.status, 200);
      assert.equal(((await s4Res.json()) as any).result.assignment.status, 'Approved');

      // 6. Policy PUT access check: Reviewer 403, Partner 200
      const nonAdminPol = await fetch(`${baseUrl}/api/ai-workforce/policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ policy: { defaultMaxAutonomyLevel: 3 } }),
      });
      assert.equal(nonAdminPol.status, 403);

      const adminPol = await fetch(`${baseUrl}/api/ai-workforce/policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({ policy: { defaultMaxAutonomyLevel: 3, dailyFirmTokenBudget: 9000000 } }),
      });
      assert.equal(adminPol.status, 200);
      const adminPolBody = (await adminPol.json()) as any;
      assert.equal(adminPolBody.policy.defaultMaxAutonomyLevel, 3);
      assert.equal(adminPolBody.policy.dailyFirmTokenBudget, 9000000);
    } finally {
      server.close();
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  console.log(`\nPhase 9 Suite Summary: ${passed} passed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
