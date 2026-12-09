import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import {
  runDepartmentGAccountingAgent,
  runDepartmentIFinancialAnalysisAgent,
  runDepartmentMErpSyncAgent,
} from '../server/deptAccountingFinanceEngine';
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
    id: 'usr-op-phase4',
    name: 'Audit Manager',
    username: 'auditmgr.p4',
    email: 'auditmgr.p4@firm.local',
    role: 'Team Leader',
    roleCategory: 'Team Leader',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: { ...createEmptySuiteAccess(), accounting: true, mis: true, utilities: true },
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

function buildBalancedAccountingDataset(clientCode: string, fy: string) {
  const { groups, ledgers } = seedDefaultChartOfAccounts(clientCode);
  const salesLedger = ledgers.find((l) => /sales/i.test(l.name)) || ledgers[0];
  const debtorsLedger = ledgers.find((l) => /sundry debtors|receivable/i.test(l.name)) || ledgers[1] || ledgers[0];
  const cashLedger = ledgers.find((l) => /cash in hand/i.test(l.name)) || ledgers[2] || ledgers[0];
  const rentLedger = ledgers.find((l) => /rent/i.test(l.name)) || ledgers[3] || ledgers[0];
  const creditorsLedger = ledgers.find((l) => /sundry creditors|payable/i.test(l.name)) || ledgers[4] || ledgers[0];

  const vouchers: AccountingVoucher[] = [
    {
      id: `v-${clientCode}-1`,
      code: clientCode,
      fy,
      voucherNo: 'SL-001',
      voucherType: 'Sales',
      voucherDate: '2025-05-15',
      narration: 'Taxable sales supply to Alpha Buyers',
      lines: [
        { id: 'l1', ledgerId: debtorsLedger.id, ledgerName: debtorsLedger.name, drCr: 'Dr', amount: 500000 },
        { id: 'l2', ledgerId: salesLedger.id, ledgerName: salesLedger.name, drCr: 'Cr', amount: 500000 },
      ],
      totalDebit: 500000,
      totalCredit: 500000,
      status: 'Approved',
      createdBy: 'Tester',
      createdAt: '2025-05-15T10:00:00Z',
    },
    {
      id: `v-${clientCode}-2`,
      code: clientCode,
      fy,
      voucherNo: 'PMT-40A3',
      voucherType: 'Payment',
      voucherDate: '2025-06-18',
      narration: 'Cash office rent above 10k limit',
      lines: [
        { id: 'l3', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 35000 },
        { id: 'l4', ledgerId: cashLedger.id, ledgerName: cashLedger.name, drCr: 'Cr', amount: 35000 },
      ],
      totalDebit: 35000,
      totalCredit: 35000,
      status: 'Approved',
      createdBy: 'Tester',
      createdAt: '2025-06-18T10:00:00Z',
    },
    {
      id: `v-${clientCode}-3`,
      code: clientCode,
      fy,
      voucherNo: 'PUR-002',
      voucherType: 'Purchase',
      voucherDate: '2025-09-20',
      narration: 'Credit purchase from Micro Vendor Works',
      lines: [
        { id: 'l5', ledgerId: rentLedger.id, ledgerName: rentLedger.name, drCr: 'Dr', amount: 100000 },
        { id: 'l6', ledgerId: creditorsLedger.id, ledgerName: creditorsLedger.name, drCr: 'Cr', amount: 100000 },
      ],
      totalDebit: 100000,
      totalCredit: 100000,
      status: 'Approved',
      createdBy: 'Tester',
      createdAt: '2025-09-20T10:00:00Z',
    },
  ];

  return { groups, ledgers, vouchers };
}

async function runTests() {
  await test('Dept G Accounting Agent: computes balanced TB, 18-check scrutiny Sec 40A(3), MSME 43B(h) & CalculationTraces', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p4-deptg-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const { groups, ledgers, vouchers } = buildBalancedAccountingDataset('C001', '2025-26');
      state.clients = [makeClient('C001')];
      state.accountGroups = groups;
      state.ledgerAccounts = ledgers;
      state.accountingVouchers = vouchers;
      state.msmeEntries = [
        {
          id: 'msme-1',
          code: 'C001',
          fy: '2025-26',
          vendorName: 'Micro Vendor Works',
          udyamNo: 'UDYAM-MH-01-0001234',
          enterpriseType: 'Micro',
          writtenAgreement: true,
          invoiceNo: 'MV-101',
          invoiceDate: '2025-09-20',
          dueDate: '2025-11-04',
          paymentDate: '',
          amount: 120000,
          remarks: 'Overdue unpaid beyond 45 days',
        },
      ];

      const report = await runDepartmentGAccountingAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase4',
        actorName: 'Audit Manager',
      });

      assert.equal(report.financialSnapshot.trialBalanced, true, 'TB must balance');
      assert.equal(report.financialSnapshot.unbalancedVouchersCount, 0);
      assert.ok(report.statutoryRecon.msme43bhAtRisk >= 120000, 'Expected MSME 43B(h) at-risk amount');
      assert.ok(
        report.exceptionsCreated.some((e) => /43B\(h\)|MSME/i.test(e.title)),
        'Expected MSME 43B(h) exception'
      );
      assert.ok(
        report.calculationTraces.some((t) => t.metricKey === 'NET_PROFIT_LOSS') &&
          report.calculationTraces.some((t) => t.metricKey === 'TRIAL_BALANCE_EQUILIBRIUM') &&
          report.calculationTraces.some((t) => t.metricKey === 'MSME_43BH_AT_RISK'),
        'Expected 3 deterministic calculation traces'
      );
      assert.equal(report.workingPaper.department, 'G_ACCOUNTING');
      assert.equal(store.listWorkingPapers({ clientCode: 'C001' }).length, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept M ERP Sync Agent: validates Tally XML, flags unbalanced vouchers & out-of-FY cutoff', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p4-deptm-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const { groups, ledgers, vouchers } = buildBalancedAccountingDataset('C001', '2025-26');
      state.clients = [makeClient('C001')];
      state.accountGroups = groups;
      state.ledgerAccounts = ledgers;
      state.accountingVouchers = [
        ...vouchers,
        {
          id: 'v-unbal',
          code: 'C001',
          fy: '2025-26',
          voucherNo: 'JV-ERR-99',
          voucherType: 'Journal',
          voucherDate: '2024-02-10', // out of FY 2025-26 AND unbalanced
          narration: 'Imbalanced out-of-fy test entry',
          lines: [
            { id: 'lx1', ledgerId: ledgers[0].id, ledgerName: ledgers[0].name, drCr: 'Dr', amount: 50000 },
            { id: 'lx2', ledgerId: ledgers[1].id, ledgerName: ledgers[1].name, drCr: 'Cr', amount: 42000 },
          ],
          totalDebit: 50000,
          totalCredit: 42000,
          status: 'Approved',
          createdBy: 'Tester',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ];

      const tallyXml = `
        <ENVELOPE>
          <BODY>
            <IMPORTDATA>
              <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC>
              <REQUESTDATA>
                <TALLYMESSAGE>
                  <VOUCHER VCHTYPE="Journal" ACTION="Create">
                    <DATE>20250715</DATE>
                    <VOUCHERNUMBER>TALLY-501</VOUCHERNUMBER>
                    <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>
                    <NARRATION>Tally sync depreciation check</NARRATION>
                    <ALLLEDGERENTRIES.LIST>
                      <LEDGERNAME>Office Rent &amp; Utilities</LEDGERNAME>
                      <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                      <AMOUNT>-25000</AMOUNT>
                    </ALLLEDGERENTRIES.LIST>
                    <ALLLEDGERENTRIES.LIST>
                      <LEDGERNAME>Cash in Hand</LEDGERNAME>
                      <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                      <AMOUNT>25000</AMOUNT>
                    </ALLLEDGERENTRIES.LIST>
                  </VOUCHER>
                </TALLYMESSAGE>
              </REQUESTDATA>
            </IMPORTDATA>
          </BODY>
        </ENVELOPE>
      `;

      const report = await runDepartmentMErpSyncAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase4',
        actorName: 'Audit Manager',
        erpFilePayload: {
          fileName: 'TallyDayBook.xml',
          preferredKind: 'tally',
          textContent: tallyXml,
        },
      });

      assert.ok(report.uploadedPayloadExamined, 'Expected uploaded ERP payload summary');
      assert.equal(report.uploadedPayloadExamined.sourceSoftware, 'TallyPrime XML');
      assert.equal(report.unbalancedVouchersCount, 1);
      assert.equal(report.outOfFyVouchersCount, 1);
      assert.ok(report.syncIntegrityPct < 100, 'Expected sync integrity penalty on defective voucher');
      assert.ok(
        report.exceptionsCreated.some((e) => e.riskLevel === 'Critical' && /Imbalance/i.test(e.title)),
        'Expected Critical voucher imbalance exception'
      );
      assert.equal(report.calculationTrace.metricKey, 'ERP_SYNC_INTEGRITY_PCT');
      assert.equal(report.workingPaper.department, 'M_ERP_SYNC');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept I Financial Analysis Agent: computes Schedule III ratios, Benford anomaly on >=10 biased vouchers, monthly Z-score spike & honest AI fallback', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p4-depti-'));
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const { groups, ledgers } = buildBalancedAccountingDataset('C001', '2025-26');
      const salesLedger = ledgers.find((l) => /sales/i.test(l.name)) || ledgers[0];
      const debtorsLedger = ledgers.find((l) => /sundry debtors/i.test(l.name)) || ledgers[1];

      const spikeVouchers: AccountingVoucher[] = [];
      const dates = [
        '2025-04-05',
        '2025-04-12',
        '2025-04-18',
        '2025-05-05',
        '2025-05-12',
        '2025-05-19',
        '2025-06-05',
        '2025-06-12',
        '2025-06-22',
        '2025-07-05',
        '2025-08-05',
      ];
      dates.forEach((d, idx) => {
        const amt = 7100 + idx * 100;
        spikeVouchers.push({
          id: `v-benf-${idx}`,
          code: 'C001',
          fy: '2025-26',
          voucherNo: `BENF-${idx + 1}`,
          voucherType: 'Sales',
          voucherDate: d,
          narration: 'Repeated 7xxx billing',
          lines: [
            { id: `b1-${idx}`, ledgerId: debtorsLedger.id, ledgerName: debtorsLedger.name, drCr: 'Dr', amount: amt },
            { id: `b2-${idx}`, ledgerId: salesLedger.id, ledgerName: salesLedger.name, drCr: 'Cr', amount: amt },
          ],
          totalDebit: amt,
          totalCredit: amt,
          status: 'Approved',
          createdBy: 'Tester',
          createdAt: `${d}T10:00:00Z`,
        });
      });

      spikeVouchers.push({
        id: 'v-mar-spike',
        code: 'C001',
        fy: '2025-26',
        voucherNo: 'MAR-SPIKE-1',
        voucherType: 'Sales',
        voucherDate: '2026-03-29',
        narration: 'Large year-end sales spike',
        lines: [
          { id: 'ms1', ledgerId: debtorsLedger.id, ledgerName: debtorsLedger.name, drCr: 'Dr', amount: 7500000 },
          { id: 'ms2', ledgerId: salesLedger.id, ledgerName: salesLedger.name, drCr: 'Cr', amount: 7500000 },
        ],
        totalDebit: 7500000,
        totalCredit: 7500000,
        status: 'Approved',
        createdBy: 'Tester',
        createdAt: '2026-03-29T10:00:00Z',
      });

      state.clients = [makeClient('C001')];
      state.accountGroups = groups;
      state.ledgerAccounts = ledgers;
      state.accountingVouchers = spikeVouchers;

      const report = await runDepartmentIFinancialAnalysisAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        actorId: 'usr-op-phase4',
        actorName: 'Audit Manager',
        allowAiNarrative: true,
      });

      assert.equal(report.benfordAnalysis.sampleSize, 12);
      assert.ok(report.benfordAnalysis.anomalousDigits.includes(7), 'Leading digit 7 must trigger Benford flag');
      assert.ok(report.monthlyAnomalies.some((m) => m.flaggedSpike), 'Expected March Z-score spike flag');
      assert.equal(report.calculationTraces.length, 3);
      assert.equal(report.aiExecutiveNarrative, undefined);
      assert.ok(
        report.aiUnavailableNotice && /GEMINI_API_KEY not configured/i.test(report.aiUnavailableNotice),
        'Expected honest AI fallback notice without GEMINI_API_KEY'
      );
      assert.equal(report.workingPaper.department, 'I_FINANCIAL_ANALYSIS');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('HTTP Integration: Phase 4 routes enforce Auth, Client-Scope Isolation, Department ACLs & allow Authorized Runs', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p4-http-'));
    const { app } = await createTaxMasterApp({
      dataDir: tmpDataDir,
      attachVite: false,
      rootSecretHint: 'phase4-test-secret',
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // 1. Unauthenticated -> 401
      for (const route of [
        '/api/ai-workforce/accounting/run',
        '/api/ai-workforce/erp-sync/examine',
        '/api/ai-workforce/financial-analysis/run',
      ]) {
        const res = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
        });
        assert.equal(res.status, 401, `${route} must reject unauthenticated calls`);
      }

      // Admin login & seed C001 + C002 + two operators
      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: 'admin',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        }),
      });
      const adminToken = ((await adminLogin.json()) as any).sessionToken as string;

      const c1Data = buildBalancedAccountingDataset('C001', '2025-26');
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
            id: 'usr-full-p4',
            username: 'full.p4',
            email: 'full.p4@firm.local',
            password: 'Password@123',
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 2,
              allowedDepartments: ['G_ACCOUNTING', 'M_ERP_SYNC', 'I_FINANCIAL_ANALYSIS'],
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
            id: 'usr-nodepts-p4',
            username: 'nodepts.p4',
            email: 'nodepts.p4@firm.local',
            password: 'Password@123',
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 1,
              allowedDepartments: ['A_INCOME_TAX'],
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
            body: JSON.stringify({ loginId: 'full.p4', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      const tokDeniedDept = (
        (await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ loginId: 'nodepts.p4', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      // 2. Department ACL Denied -> 403 AI_DEPARTMENT_DENIED
      for (const route of [
        '/api/ai-workforce/accounting/run',
        '/api/ai-workforce/erp-sync/examine',
        '/api/ai-workforce/financial-analysis/run',
      ]) {
        const res = await fetch(`${baseUrl}${route}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokDeniedDept}`,
          },
          body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
        });
        assert.equal(res.status, 403, `${route} must enforce department permission`);
        const json: any = await res.json();
        assert.equal(json.code, 'AI_DEPARTMENT_DENIED');
      }

      // 3. Cross-client isolation -> 403 CLIENT_SCOPE_DENIED
      const resScope = await fetch(`${baseUrl}/api/ai-workforce/accounting/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokFull}`,
        },
        body: JSON.stringify({ clientCode: 'C002', fy: '2025-26' }),
      });
      assert.equal(resScope.status, 403);
      const jsonScope: any = await resScope.json();
      assert.equal(jsonScope.code, 'CLIENT_SCOPE_DENIED');

      // 4. Authorized runs -> 200 OK across all 3 departments
      const rG = await fetch(`${baseUrl}/api/ai-workforce/accounting/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
      });
      assert.equal(rG.status, 200);
      const jG: any = await rG.json();
      assert.equal(jG.success, true);
      assert.equal(jG.report.clientCode, 'C001');

      const rM = await fetch(`${baseUrl}/api/ai-workforce/erp-sync/examine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
      });
      assert.equal(rM.status, 200);
      const jM: any = await rM.json();
      assert.equal(jM.success, true);
      assert.equal(jM.report.syncIntegrityPct, 100);

      const rI = await fetch(`${baseUrl}/api/ai-workforce/financial-analysis/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokFull}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26', allowAiNarrative: false }),
      });
      assert.equal(rI.status, 200);
      const jI: any = await rI.json();
      assert.equal(jI.success, true);
      assert.equal(jI.report.calculationTraces.length, 3);
    } finally {
      server.close();
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  console.log(`\nPhase 4 Suite Summary: ${passed} passed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
