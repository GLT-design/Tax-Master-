import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import {
  runDepartmentDTaxAuditAgent,
  runDepartmentEStatutoryAuditAgent,
  runDepartmentFInternalAuditAgent,
} from '../server/deptAuditEngine';
import { createEmptySuiteAccess } from '../src/utils/accessGovernanceEngine';
import { seedDefaultChartOfAccounts } from '../src/utils/accountingEngine';
import { blankState } from '../src/utils/tds';
import { AccountingVoucher, AppUser, ClientMaster } from '../src/types';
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

function makeOperator(overrides: Partial<AppUser> = {}): AppUser {
  return {
    id: 'usr-op-phase5',
    name: 'Audit Partner Ops',
    username: 'auditops.p5',
    email: 'auditops.p5@firm.local',
    role: 'Team Leader',
    roleCategory: 'Team Leader',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: { ...createEmptySuiteAccess(), audit: true, accounting: true, utilities: true },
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

function buildAuditTestDataset(clientCode: string, fy: string) {
  const { groups, ledgers } = seedDefaultChartOfAccounts(clientCode);
  const salesLedger = ledgers.find((l) => /sales/i.test(l.name)) || ledgers[0];
  const debtorsLedger = ledgers.find((l) => /sundry debtors|receivable/i.test(l.name)) || ledgers[1] || ledgers[0];
  const cashLedger = ledgers.find((l) => /cash in hand/i.test(l.name)) || ledgers[2] || ledgers[0];
  const rentLedger = ledgers.find((l) => /rent/i.test(l.name)) || ledgers[3] || ledgers[0];
  const loanLedger = ledgers.find((l) => /loan|borrow/i.test(l.name)) || ledgers[4] || ledgers[0];
  const creditorsLedger = ledgers.find((l) => /sundry creditors|payable/i.test(l.name)) || ledgers[5] || ledgers[0];

  const vouchers: AccountingVoucher[] = [
    {
      id: `va-${clientCode}-1`,
      code: clientCode,
      fy,
      voucherNo: 'SL-101',
      voucherType: 'Sales',
      voucherDate: `${fy.slice(0, 4)}-05-10`,
      narration: 'Bank sales turnover',
      lines: [
        { id: 'la1', ledgerId: debtorsLedger.id, ledgerName: debtorsLedger.name, drCr: 'Dr', amount: 25000000 },
        { id: 'la2', ledgerId: salesLedger.id, ledgerName: salesLedger.name, drCr: 'Cr', amount: 25000000 },
      ],
      totalDebit: 25000000,
      totalCredit: 25000000,
      status: 'Approved',
      createdBy: 'Accountant',
      createdAt: '2025-05-10T10:00:00Z',
    },
    {
      id: `va-${clientCode}-1b`,
      code: clientCode,
      fy,
      voucherNo: 'PUR-102',
      voucherType: 'Purchase',
      voucherDate: `${fy.slice(0, 4)}-05-20`,
      narration: 'Non-cash purchase via bank/creditors',
      lines: [
        { id: 'lap1', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 1500000 },
        { id: 'lap2', ledgerId: creditorsLedger.id, ledgerName: creditorsLedger.name, drCr: 'Cr', amount: 1500000 },
      ],
      totalDebit: 1500000,
      totalCredit: 1500000,
      status: 'Approved',
      createdBy: 'Accountant',
      createdAt: '2025-05-20T10:00:00Z',
    },
    {
      id: `va-${clientCode}-2`,
      code: clientCode,
      fy,
      voucherNo: 'PMT-40A3',
      voucherType: 'Payment',
      voucherDate: `${fy.slice(0, 4)}-06-12`,
      narration: 'Cash payment > 10k limit',
      lines: [
        { id: 'la3', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 28000 },
        { id: 'la4', ledgerId: cashLedger.id, ledgerName: cashLedger.name, drCr: 'Cr', amount: 28000 },
      ],
      totalDebit: 28000,
      totalCredit: 28000,
      status: 'Approved',
      createdBy: 'Accountant',
      createdAt: '2025-06-12T10:00:00Z',
    },
    {
      id: `va-${clientCode}-3`,
      code: clientCode,
      fy,
      voucherNo: 'SPLIT-1',
      voucherType: 'Payment',
      voucherDate: `${fy.slice(0, 4)}-07-15`,
      narration: 'Split cash tranche 1',
      lines: [
        { id: 'ls1', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 9000 },
        { id: 'ls2', ledgerId: cashLedger.id, ledgerName: cashLedger.name, drCr: 'Cr', amount: 9000 },
      ],
      totalDebit: 9000,
      totalCredit: 9000,
      status: 'Approved',
      createdBy: 'Accountant',
      createdAt: '2025-07-15T10:00:00Z',
    },
    {
      id: `va-${clientCode}-4`,
      code: clientCode,
      fy,
      voucherNo: 'SPLIT-2',
      voucherType: 'Payment',
      voucherDate: `${fy.slice(0, 4)}-07-15`,
      narration: 'Split cash tranche 2 same day',
      lines: [
        { id: 'ls3', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 9500 },
        { id: 'ls4', ledgerId: cashLedger.id, ledgerName: cashLedger.name, drCr: 'Cr', amount: 9500 },
      ],
      totalDebit: 9500,
      totalCredit: 9500,
      status: 'Approved',
      createdBy: 'Accountant',
      createdAt: '2025-07-15T11:00:00Z',
    },
    {
      id: `va-${clientCode}-5`,
      code: clientCode,
      fy,
      voucherNo: 'DRAFT-HV',
      voucherType: 'Journal',
      voucherDate: `${fy.slice(0, 4)}-08-20`,
      narration: 'High value unapproved draft',
      lines: [
        { id: 'lh1', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 75000 },
        { id: 'lh2', ledgerId: loanLedger.id, ledgerName: loanLedger.name, drCr: 'Cr', amount: 75000 },
      ],
      totalDebit: 75000,
      totalCredit: 75000,
      status: 'Draft',
      createdBy: 'JuniorStaff',
      createdAt: '2025-08-20T10:00:00Z',
    },
  ];

  return { groups, ledgers, vouchers };
}

async function runTests() {
  await test('Dept D Tax Audit Agent: evaluates Dual-Act Form 3CA-3CD vs Form 26, Sec 44AB 5% cash test, 43B(h) MSME & traces', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p5-deptd-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const { groups, ledgers, vouchers } = buildAuditTestDataset('C001', '2025-26');
      state.clients = [makeClient('C001')];
      state.accountGroups = groups;
      state.ledgerAccounts = ledgers;
      state.accountingVouchers = vouchers;
      state.msmeEntries = [
        {
          id: 'msme-p5-1',
          code: 'C001',
          fy: '2025-26',
          vendorName: 'Small Tooling Co',
          udyamNo: 'UDYAM-MH-01-9999999',
          enterpriseType: 'Small',
          writtenAgreement: false,
          invoiceNo: 'ST-55',
          invoiceDate: '2025-09-01',
          dueDate: '2025-09-16',
          paymentDate: '',
          amount: 85000,
          remarks: 'Unpaid MSME invoice',
        },
      ];

      const r1961 = await runDepartmentDTaxAuditAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase5',
        actorName: 'Audit Partner Ops',
      });

      assert.equal(r1961.governingAct, 'ACT_1961');
      assert.equal(r1961.recommendedAuditForm, 'Form 3CA-3CD');
      assert.equal(r1961.sec44AbAssessment.applicableLimitRupees, 100000000); // 10 Cr proviso passes (<5% cash)
      assert.ok(r1961.totalPotentialDisallowance >= 85000, 'Must include MSME 43B(h) disallowance');
      assert.ok(r1961.clauses.some((c) => c.clauseNo === 'Clause 22 & 26' && c.status === 'Exception'));
      assert.equal(r1961.calculationTraces.length, 3);
      assert.equal(r1961.workingPaper.department, 'D_TAX_AUDIT');

      // Dual-Act check for TY 2026-27 -> Form 26 (IT Act 2025)
      const r2025 = await runDepartmentDTaxAuditAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2026-27',
        actorId: 'usr-op-phase5',
        actorName: 'Audit Partner Ops',
        turnoverOverride: 120000000,
      });
      assert.equal(r2025.governingAct, 'ACT_2025');
      assert.equal(r2025.recommendedAuditForm, 'Form 26 (IT Act 2025)');
      assert.equal(r2025.sec44AbAssessment.auditMandatory, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept E Statutory Audit Agent: computes SA 320 materiality, 23-area readiness, CARO 2020 & UDIN exception', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p5-depte-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const { groups, ledgers, vouchers } = buildAuditTestDataset('C001', '2025-26');
      state.clients = [makeClient('C001')];
      state.accountGroups = groups;
      state.ledgerAccounts = ledgers;
      state.accountingVouchers = vouchers;
      state.auditWorkpapers = [
        {
          id: 'awp-seed-1',
          code: 'C001',
          fy: '2025-26',
          area: 'Planning',
          saReference: 'SA 300',
          governingItAct: 'ACT_1961',
          riskLevel: 'Medium',
          materialityAmount: 100000,
          sampleTested: '100%',
          exceptionsFound: 0,
          conclusion: 'Strategy documented',
          supportingDocRef: '',
          status: 'Approved',
          preparedBy: 'Senior',
          reviewedBy: 'Manager',
          approvedBy: 'Partner',
          updatedAt: '2026-04-01',
        },
      ];

      const report = await runDepartmentEStatutoryAuditAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase5',
        actorName: 'Audit Partner Ops',
      });

      assert.equal(report.caroApplicable, true);
      assert.ok(report.materiality.overallMateriality > 0);
      assert.equal(report.materiality.performanceMateriality, Math.round(report.materiality.overallMateriality * 0.75));
      assert.equal(report.engagementProgress.documentedAreas, 1);
      assert.equal(report.engagementProgress.missingAreas.length, 22);
      assert.ok(report.exceptionsCreated.some((e) => /SA 230 Incomplete Audit File/i.test(e.title)));
      assert.ok(report.exceptionsCreated.some((e) => /UDIN/i.test(e.title)));
      assert.equal(report.calculationTraces.length, 2);
      assert.equal(report.workingPaper.department, 'E_STATUTORY_AUDIT');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept F Internal Audit / IFC Agent: catches split-cash circumvention, maker=checker SoD conflict & unmatched bank lines', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p5-deptf-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const { groups, ledgers, vouchers } = buildAuditTestDataset('C001', '2025-26');
      state.clients = [makeClient('C001')];
      state.accountGroups = groups;
      state.ledgerAccounts = ledgers;
      state.accountingVouchers = vouchers;
      state.accountingWorkbench = {
        stagedImports: [],
        mappingRules: [],
        mappingTemplates: [],
        scrutinyFindings: [],
        yearEndAdjustments: [
          {
            id: 'adj-sod-1',
            clientCode: 'C001',
            fy: '2025-26',
            category: 'Outstanding Expenses',
            entryDate: '2026-03-31',
            debitLedger: 'Office Rent & Utilities',
            creditLedger: 'Outstanding Expenses Payable',
            amount: 45000,
            narration: 'Self-approved accrual',
            statutoryImpact: 'Accrual',
            preparedBy: 'SameOperator',
            preparedAt: '2026-04-01T10:00:00Z',
            checkedBy: 'SameOperator',
            checkedAt: '2026-04-01T10:05:00Z',
            approvalStatus: 'Approved & Posted',
          },
        ],
        auditWorkpapers: [],
        aiSuggestions: [],
        finalizations: {},
      };
      state.bankStatementLines = [
        {
          id: 'bsl-1',
          code: 'C001',
          fy: '2025-26',
          bankAccountId: 'ba-1',
          txnDate: '2025-11-10',
          narration: 'NEFT Unreconciled Receipt',
          referenceNo: 'UTR123',
          debit: 0,
          credit: 60000,
          closingBalance: 60000,
          reviewStatus: 'Pending Review',
          reconStatus: 'Unmatched',
        },
      ];

      const report = await runDepartmentFInternalAuditAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase5',
        actorName: 'Audit Partner Ops',
      });

      assert.ok(report.splitInvoiceAlerts.length >= 1, 'Expected same-day split-cash alert');
      assert.ok(report.segregationOfDutiesConflicts.length >= 2, 'Expected SoD & high-value draft alerts');
      assert.ok(report.ifcEffectivenessScorePct < 100, 'Expected IFC score deduction on failed controls');
      assert.notEqual(report.overallControlRating, 'Effective');
      assert.equal(report.calculationTraces[0].metricKey, 'IFC_EFFECTIVENESS_SCORE_PCT');
      assert.equal(report.workingPaper.department, 'F_INTERNAL_AUDIT');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('HTTP Integration: Phase 5 Audit Workforce routes enforce Auth, Client Scope, Dept ACLs & allow Authorized Runs', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p5-http-'));
    const { app } = await createTaxMasterApp({
      dataDir: tmpDataDir,
      attachVite: false,
      rootSecretHint: 'phase5-test-secret',
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      for (const route of [
        '/api/ai-workforce/tax-audit/run',
        '/api/ai-workforce/statutory-audit/run',
        '/api/ai-workforce/internal-audit/run',
      ]) {
        const res = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
        });
        assert.equal(res.status, 401);
      }

      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: 'admin',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        }),
      });
      const adminToken = ((await adminLogin.json()) as any).sessionToken as string;

      const c1Data = buildAuditTestDataset('C001', '2025-26');
      const seededState = blankState();
      seededState.clients = [
        makeClient('C001'),
        makeClient('C002', { pan: 'BBBCX9999K', gstin: '27BBBCX9999K1Z1' }),
      ];
      seededState.accountGroups = c1Data.groups;
      seededState.ledgerAccounts = c1Data.ledgers;
      seededState.accountingVouchers = c1Data.vouchers;
      await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(seededState),
      });

      await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: makeOperator({
            id: 'usr-full-p5',
            username: 'full.p5',
            email: 'full.p5@firm.local',
            password: 'Password@123',
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 2,
              allowedDepartments: ['D_TAX_AUDIT', 'E_STATUTORY_AUDIT', 'F_INTERNAL_AUDIT'],
              canApproveStage3: false,
              canAuthorizeStage4: false,
              dailyJobLimit: 50,
              monthlyTokenQuota: 100000,
            },
          }),
        }),
      });

      await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: makeOperator({
            id: 'usr-nodepts-p5',
            username: 'nodepts.p5',
            email: 'nodepts.p5@firm.local',
            password: 'Password@123',
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 1,
              allowedDepartments: ['G_ACCOUNTING'],
              canApproveStage3: false,
              canAuthorizeStage4: false,
              dailyJobLimit: 50,
              monthlyTokenQuota: 50000,
            },
          }),
        }),
      });

      const tokFull = (
        (await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ loginId: 'full.p5', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      const tokDenied = (
        (await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ loginId: 'nodepts.p5', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      for (const route of [
        '/api/ai-workforce/tax-audit/run',
        '/api/ai-workforce/statutory-audit/run',
        '/api/ai-workforce/internal-audit/run',
      ]) {
        const rDeny = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokDenied}` },
          body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
        });
        assert.equal(rDeny.status, 403);
        assert.equal(((await rDeny.json()) as any).code, 'AI_DEPARTMENT_DENIED');
      }

      const rScope = await fetch(`${baseUrl}/api/ai-workforce/tax-audit/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C002', fy: '2025-26' }),
      });
      assert.equal(rScope.status, 403);
      assert.equal(((await rScope.json()) as any).code, 'CLIENT_SCOPE_DENIED');

      const rD = await fetch(`${baseUrl}/api/ai-workforce/tax-audit/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
      });
      assert.equal(rD.status, 200);
      assert.equal(((await rD.json()) as any).report.recommendedAuditForm, 'Form 3CA-3CD');

      const rE = await fetch(`${baseUrl}/api/ai-workforce/statutory-audit/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26', materialityBasis: 'turnover' }),
      });
      assert.equal(rE.status, 200);
      assert.equal(((await rE.json()) as any).report.materiality.basis, 'turnover');

      const rF = await fetch(`${baseUrl}/api/ai-workforce/internal-audit/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
      });
      assert.equal(rF.status, 200);
      assert.equal(((await rF.json()) as any).report.controlsTested.length, 5);
    } finally {
      server.close();
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  console.log(`\nPhase 5 Suite Summary: ${passed} passed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
