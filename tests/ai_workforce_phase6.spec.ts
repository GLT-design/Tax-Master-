import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import {
  runDepartmentAIncomeTaxAgent,
  runDepartmentBGstAgent,
  runDepartmentCTdsTcsAgent,
  runDepartmentKTaxNoticeAgent,
  runDepartmentLCorporateAgent,
} from '../server/deptTaxAndComplianceEngine';
import { createEmptySuiteAccess } from '../src/utils/accessGovernanceEngine';
import { blankState } from '../src/utils/tds';
import { AppUser, ClientMaster } from '../src/types';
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
    cin: 'U72900MH2020PTC341200',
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
    id: 'usr-op-phase6',
    name: 'Tax Practice Lead',
    username: 'taxops.p6',
    email: 'taxops.p6@firm.local',
    role: 'Team Leader',
    roleCategory: 'Team Leader',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: {
      ...createEmptySuiteAccess(),
      incometax: true,
      gst: true,
      tds: true,
      company_tax: true,
      utilities: true,
    },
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

async function runTests() {
  await test('Dept A Income Tax Agent: evaluates Dual-Act (1961 vs 2025), 5-head aggregation, 234A/B/C & traces', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p6-depta-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      state.clients = [
        makeClient('C001', { category: 'Individual / HUF', constitution: 'Proprietorship / Individual' }),
      ];
      state.taxComputations = [
        {
          id: 'tc-1',
          code: 'C001',
          fy: '2025-26',
          assesseeName: 'Individual Taxpayer',
          pan: 'ABCPD1234E',
          category: 'Individual (<60)',
          salaryIncome: 1800000,
          housePropertyIncome: 0,
          businessIncome: 400000,
          capitalGains: 0,
          otherSources: 50000,
          deductions80C: 150000,
          deductions80D: 25000,
          deductionsOther: 0,
          tdsAndAdvanceTax: 120000,
          advanceTaxPaid: 50000,
          recommendedRegime: 'New',
          oldRegimeTax: 0,
          newRegimeTax: 0,
          notes: '',
          updatedAt: '2026-04-01T00:00:00Z',
        },
      ];

      const r1961 = await runDepartmentAIncomeTaxAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase6',
        actorName: 'Tax Practice Lead',
        preferredRegime: 'Old',
        monthsDelayInFiling: 2,
      });

      assert.equal(r1961.governingAct, 'ACT_1961');
      assert.ok(r1961.headSummary.grossTotalIncome >= 2100000);
      assert.ok(r1961.regimeComparison.oldTaxTotal > 0);
      assert.ok(r1961.regimeComparison.newTaxTotal > 0);
      assert.ok(r1961.advanceTaxAndInterest.sec234A > 0);
      assert.equal(r1961.calculationTraces.length, 2);
      assert.equal(r1961.workingPaper.department, 'A_INCOME_TAX');

      const r2025 = await runDepartmentAIncomeTaxAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2026-27',
        actorId: 'usr-op-phase6',
        actorName: 'Tax Practice Lead',
      });
      assert.equal(r2025.governingAct, 'ACT_2025');
      assert.match(r2025.actComparisonNote.act2025ProvisionRef, /Cl\. 202/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept B GST Agent: detects GSTR-1 vs 3B DRC-01B mismatch, excess ITC over 2B & Sec 17(5)', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p6-deptb-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      state.clients = [makeClient('C001')];
      state.gstReturns = [
        {
          id: 'gr1',
          code: 'C001',
          fy: '2025-26',
          gstin: '27AABCT1234F1Z5',
          period: 'Apr-2025',
          returnType: 'GSTR-1',
          dueDate: '2025-05-11',
          filedDate: '2025-05-10',
          arn: 'AA2705251234',
          taxableValue: 1000000,
          outputTax: 180000,
          itcClaimed: 0,
          cashPaid: 0,
          status: 'Filed',
          remarks: '',
        },
        {
          id: 'gr3b',
          code: 'C001',
          fy: '2025-26',
          gstin: '27AABCT1234F1Z5',
          period: 'Apr-2025',
          returnType: 'GSTR-3B',
          dueDate: '2025-05-20',
          filedDate: '2025-05-19',
          arn: 'AA2705259999',
          taxableValue: 850000,
          outputTax: 153000,
          itcClaimed: 120000,
          cashPaid: 33000,
          status: 'Filed',
          remarks: '',
        },
      ];
      state.gstRecon = [
        {
          id: 'g2b-1',
          code: 'C001',
          fy: '2025-26',
          period: 'Apr-2025',
          supplierName: 'Alpha Traders',
          supplierGstin: '27ABCDE1234F1Z5',
          invoiceNo: 'INV-10',
          invoiceDate: '2025-04-12',
          booksItc: 80000,
          gstr2bItc: 80000,
          status: 'Matched',
          remarks: '',
        },
        {
          id: 'g2b-2',
          code: 'C001',
          fy: '2025-26',
          period: 'Apr-2025',
          supplierName: 'Motor Car Dealer',
          supplierGstin: '27ABCDE5555F1Z5',
          invoiceNo: 'INV-11',
          invoiceDate: '2025-04-15',
          booksItc: 40000,
          gstr2bItc: 0,
          status: 'Ineligible Sec 17(5)',
          remarks: '',
        },
      ];

      const report = await runDepartmentBGstAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase6',
        actorName: 'Tax Practice Lead',
      });

      assert.equal(report.turnoverRecon.variance1vs3B, 150000);
      assert.equal(report.itcRecon.excessOrIneligibleItc, 40000);
      assert.equal(report.itcRecon.blockedSec17_5Count, 1);
      assert.ok(report.gstr9ReadinessScorePct < 100);
      assert.ok(report.exceptionsCreated.some((e) => /DRC-01B/i.test(e.title)));
      assert.ok(report.exceptionsCreated.some((e) => /DRC-01C/i.test(e.title)));
      assert.equal(report.workingPaper.department, 'B_GST');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept C TDS/TCS Agent: catches Sec 206AA missing PAN 20% floor, Challan 281 shortfall & 234E late fee', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p6-deptc-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      state.clients = [makeClient('C001')];
      state.deductors = [
        {
          code: 'C001',
          short: 'C001',
          name: 'Client C001 Pvt Ltd',
          tan: 'DELA12345E',
          pan: 'AABCT1234F',
          email: 'dir@c001.local',
          address: 'Fort, Mumbai',
          accName: 'Accounts',
          accPhone: '9876543210',
          rpName: 'Director',
          rpDesig: 'Director',
          rpPhone: '9876543210',
          rpPan: 'AABCT1234F',
          rpEmail: 'dir@c001.local',
          rpAddress: 'Fort, Mumbai',
          eUser: '',
          ePwd: '',
          tUser: '',
          tPwd: '',
        },
      ];
      state.records = [
        {
          id: 'tds-1',
          code: 'C001',
          fy: '2025-26',
          q: 'Q1',
          form: '26Q',
          due: '2025-07-31',
          dueCustom: false,
          prep: '2025-08-05',
          filed: '2025-08-10',
          ack: 'ACK123',
          status: 'Filed',
          remarks: '',
          notes: '',
          x: {},
          deductees: [
            {
              id: 'd1',
              name: 'Valid Contractor',
              pan: 'ABCPK1234L',
              section: '194C',
              paymentDate: '2025-05-10',
              deductionDate: '2025-05-10',
              amountPaid: '100000',
              rate: '2',
              tdsDeducted: '2000',
              challanMapping: 'CH1',
              remarks: '',
            },
            {
              id: 'd2',
              name: 'No-PAN Consultant',
              pan: 'PANNOTAVBL',
              section: '194J',
              paymentDate: '2025-06-10',
              deductionDate: '2025-06-10',
              amountPaid: '50000',
              rate: '10',
              tdsDeducted: '5000',
              challanMapping: 'CH1',
              remarks: '',
            },
          ],
          challans: [
            {
              id: 'ch1',
              challanNo: 'CH1',
              bsr: '0510002',
              date: '2025-06-07',
              tdsAmt: '5000',
              interest: '0',
              fee234e: '0',
              total: '5000',
              section: '194C',
            },
          ],
        },
      ];

      const report = await runDepartmentCTdsTcsAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase6',
        actorName: 'Tax Practice Lead',
      });

      assert.equal(report.sec206AaMissingPanCount, 1);
      assert.equal(report.sec206AaAdditionalDemand, 5000); // 20% of 50k = 10k minus 5k deducted
      assert.equal(report.filingSummary.shortDeductionOrDeposit, 2000); // 7000 deducted - 5000 deposited
      assert.equal(report.interestAndLateFee.delayedFilingsCount, 1);
      assert.equal(report.interestAndLateFee.sec234ELateFeeEstimate, 2000); // 10 days * 200
      assert.equal(report.workingPaper.department, 'C_TDS_TCS');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept K Notice & Dept L Corporate Agents: saving clause 536(2)(k), honest fallback without API key, MAT/115BAA & ROC late fees', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p6-deptkl-'));
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      state.clients = [makeClient('C001')];
      state.itNotices = [
        {
          id: 'itn-1',
          code: 'C001',
          fy: '2025-26',
          pan: 'AABCT1234F',
          sectionRef: '148 Reassessment',
          din: 'ITBA/AST/S/148/2025-26/1001',
          issueDate: '2026-01-10',
          dueDate: '2026-02-01',
          demandAmount: 450000,
          status: 'Open',
          replySummary: '',
          remarks: 'Escaped income notice',
        },
      ];
      state.rocFilings = [
        {
          id: 'roc-1',
          code: 'C001',
          fy: '2025-26',
          cinOrLlpin: 'U72900MH2020PTC341200',
          form: 'AOC-4',
          dueDate: '2026-10-29',
          filedDate: '2026-11-10',
          srn: 'AA9999999',
          feePaid: 1800,
          status: 'Filed',
          remarks: '',
        },
      ];
      state.companyTaxRecords = [
        {
          id: 'ct-1',
          code: 'C001',
          fy: '2025-26',
          companyName: 'Client C001 Pvt Ltd',
          cin: 'U72900MH2020PTC341200',
          pan: 'AABCT1234F',
          companyType: 'Domestic (<400Cr 25%)',
          turnoverPrevFy: 50000000,
          netProfitAsPerPnl: 12000000,
          disallowancesTotal: 500000,
          deductionsChapViaTotal: 1000000,
          taxableNormalIncome: 11500000,
          bookProfit115jb: 12000000,
          normalTaxTotal: 3203200,
          matTaxTotal: 1998360,
          matApplicable: false,
          matCreditGeneratedOrUtilized: 0,
          finalTaxPayable: 3203200,
          advanceTaxPaid: 2000000,
          tdsTcsCredit: 200000,
          netPayableOrRefund: 1003200,
          updatedAt: '2026-04-01T00:00:00Z',
        },
      ];

      const kReport = await runDepartmentKTaxNoticeAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase6',
        actorName: 'Tax Practice Lead',
        domain: 'Income Tax',
        generateDraftReply: true,
        referenceDateIso: '2026-02-15',
      });

      assert.equal(kReport.governingAct, 'ACT_1961');
      assert.match(kReport.savingClauseNote, /Saving Clause Sec 536\(2\)\(k\)/i);
      assert.equal(kReport.overdueOrUrgentCount, 1);
      assert.equal(kReport.draftReplyPreview?.source, 'Deterministic Statutory Template');
      assert.ok(Boolean(kReport.aiUnavailableNotice));

      const lReport = await runDepartmentLCorporateAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase6',
        actorName: 'Tax Practice Lead',
        referenceDateIso: '2026-12-01',
      });

      assert.equal(lReport.rocFilingsAudit[0].daysDelayedEstimate, 12);
      assert.equal(lReport.rocFilingsAudit[0].estAdditionalFee, 1200);
      assert.ok(lReport.pendingMandatoryForms.includes('MGT-7 / 7A'));
      assert.ok(lReport.taxAndMatEvaluation.finalTaxPayable > 0);
      assert.equal(lReport.workingPaper.department, 'L_CORPORATE');
    } finally {
      if (prevKey) process.env.GEMINI_API_KEY = prevKey;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('HTTP Integration: Phase 6 routes enforce Auth, Dept ACLs, Client Scope & Authorized Execution', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p6-http-'));
    const { app } = await createTaxMasterApp({
      dataDir: tmpDataDir,
      attachVite: false,
      rootSecretHint: 'phase6-test-secret',
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const routes = [
        '/api/ai-workforce/income-tax/run',
        '/api/ai-workforce/gst/run',
        '/api/ai-workforce/tds/run',
        '/api/ai-workforce/notices/run',
        '/api/ai-workforce/corporate/run',
      ];
      for (const route of routes) {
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

      const seededState = blankState();
      seededState.clients = [makeClient('C001'), makeClient('C002', { pan: 'BBBCX9999K', gstin: '27BBBCX9999K1Z1' })];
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
            id: 'usr-full-p6',
            username: 'full.p6',
            email: 'full.p6@firm.local',
            password: 'Password@123',
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 2,
              allowedDepartments: ['A_INCOME_TAX', 'B_GST', 'C_TDS_TCS', 'K_TAX_NOTICE', 'L_CORPORATE'],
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
            id: 'usr-deny-p6',
            username: 'deny.p6',
            email: 'deny.p6@firm.local',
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
            body: JSON.stringify({ loginId: 'full.p6', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      const tokDeny = (
        (await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ loginId: 'deny.p6', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      for (const route of routes) {
        const rDeny = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokDeny}` },
          body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
        });
        assert.equal(rDeny.status, 403);
        assert.equal(((await rDeny.json()) as any).code, 'AI_DEPARTMENT_DENIED');
      }

      const rScope = await fetch(`${baseUrl}/api/ai-workforce/gst/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C002', fy: '2025-26' }),
      });
      assert.equal(rScope.status, 403);
      assert.equal(((await rScope.json()) as any).code, 'CLIENT_SCOPE_DENIED');

      for (const route of routes) {
        const rOk = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
          body: JSON.stringify({ clientCode: 'C001', fy: '2025-26', domain: 'GST' }),
        });
        assert.equal(rOk.status, 200);
        assert.equal(((await rOk.json()) as any).success, true);
      }
    } finally {
      server.close();
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  console.log(`\nPhase 6 Suite Summary: ${passed} passed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
