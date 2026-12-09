import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createTaxMasterApp } from '../server';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import {
  runDepartmentNPracticeMgmtAgent,
  runDepartmentOQualityControlAgent,
} from '../server/deptQualityPracticeEngine';
import type { AppState, AppUser, ClientMaster } from '../src/types';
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
    suitesActive: { gst: true, incometax: true, tds: true, accounting: true, audit: true },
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
    suiteAccess: { ...createEmptySuiteAccess(), audit: true, mis: true, incometax: true },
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

function seedAssignmentWithException(store: AiWorkforceStore, clientCode: string, withCritical: boolean): string {
  const assignmentId = `asgn-${clientCode}-${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const traceId = `tr-${assignmentId}`;
  const wpId = `wp-${assignmentId}`;
  const exId = `ex-${assignmentId}`;

  store.saveCalculationTrace({
    id: traceId,
    assignmentId,
    clientCode,
    fy: '2025-26',
    governingAct: 'ACT_1961',
    metricKey: 'SEC_44AB_LIMIT',
    metricLabel: 'Sec 44AB Audit Threshold',
    deterministicEngineRef: 'auditRuleEngine.evaluateSec44AB5PercentTest',
    statutoryProvision: 'Sec 44AB(a) proviso, Income-tax Act, 1961',
    formulaDescription: 'Turnover vs ₹10 Cr cash test',
    sourceDocIds: ['doc-1'],
    inputs: { turnover: 60000000 },
    steps: [{ stepNumber: 1, label: 'Compare turnover', operation: '>', inputValues: { turnover: 60000000 }, outputValue: 60000000 }],
    finalValue: 100000000,
    ruleVersion: 'v1',
    validatedByQualityControl: false,
    computedAt: now,
  });

  if (withCritical) {
    store.saveExceptions([
      {
        id: exId,
        assignmentId,
        clientCode,
        fy: '2025-26',
        department: 'D_TAX_AUDIT',
        title: 'Critical 40A(3) Cash Payment Exceeds ₹10,000',
        description: 'Single cash payment ₹45,000 requires Sec 40A(3) disallowance verification.',
        riskLevel: 'Critical',
        statutoryProvision: 'Sec 40A(3), Income-tax Act, 1961',
        exposureAmount: 45000,
        recommendedAction: 'Verify voucher or disallow in Form 3CD Clause 21(d).',
        resolutionStatus: 'Open',
        createdAt: now,
      },
    ]);
  }

  store.saveWorkingPaper({
    id: wpId,
    assignmentId,
    clientCode,
    fy: '2025-26',
    department: 'D_TAX_AUDIT',
    title: `Tax Audit Working Paper (${clientCode})`,
    governingAct: 'ACT_1961',
    version: 1,
    proceduresPerformed: ['Checked Sec 44AB cash threshold and Form 3CD Clause 21(d).'],
    findingsSummary: withCritical ? '1 Critical finding' : 'Clean',
    conclusion: 'Submitted for QC.',
    sections: [{ heading: 'Summary', narrative: 'Verification table', traceIds: [traceId] }],
    evidenceDocIds: ['doc-1'],
    calculationTraceIds: [traceId],
    exceptionIds: withCritical ? [exId] : [],
    approvalStage: 'AI_PREPARATION',
    preparedBy: 'Tax Audit AI',
    createdAt: now,
    updatedAt: now,
  });

  store.saveAssignment({
    id: assignmentId,
    clientCode,
    clientName: `${clientCode} Industries Pvt Ltd`,
    fy: '2025-26',
    ay: '2026-27',
    governingItAct: 'ACT_1961',
    instruction: 'Verify Tax Audit readiness',
    autonomyLevel: 2,
    departmentsDispatched: ['D_TAX_AUDIT'],
    status: 'Quality Check',
    approvalStage: 'AI_PREPARATION',
    requestedByUserId: 'usr-tl',
    requestedByUserName: 'Team Lead',
    consolidatedReportMarkdown: '# Tax Audit Brief',
    conflictSummary: [],
    missingInformation: [],
    workingPaperIds: [wpId],
    exceptionIds: withCritical ? [exId] : [],
    calculationTraceIds: [traceId],
    createdAt: now,
    updatedAt: now,
  });

  return assignmentId;
}

async function runTests() {
  await test('Dept O QC blocks unresolved Critical exceptions, then validates traces & advances to Stage 2 once resolved', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p8-qc-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const assignmentId = seedAssignmentWithException(store, 'C001', true);

      // Run QC while Critical exception is Open -> Blocked
      const qcFail = runDepartmentOQualityControlAgent({
        state: {},
        store,
        assignmentId,
        actorId: 'usr-qc',
        actorName: 'QC Bot',
      });
      assert.equal(qcFail.passed, false);
      assert.equal(qcFail.unresolvedCriticalCount, 1);
      assert.equal(qcFail.newStage, 'AI_PREPARATION');
      assert.equal(store.getAssignmentById(assignmentId)?.status, 'Blocked');

      // Resolve the Critical exception
      const ex = store.listExceptions({ assignmentId })[0];
      store.saveExceptions([{ ...ex, resolutionStatus: 'Resolved', resolutionNote: 'Disallowed in Clause 21(d)' }]);

      // Re-run QC -> Passed & traces stamped
      const qcPass = runDepartmentOQualityControlAgent({
        state: {},
        store,
        assignmentId,
        actorId: 'usr-qc',
        actorName: 'QC Bot',
      });
      assert.equal(qcPass.passed, true);
      assert.equal(qcPass.newStage, 'AI_QUALITY_CHECK');
      assert.equal(qcPass.tracesValidatedCount, 1);
      const traces = store.listCalculationTraces({ assignmentId });
      assert.equal(traces[0].validatedByQualityControl, true);
      assert.equal(store.getAssignmentById(assignmentId)?.status, 'Awaiting Human Review');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Dept N Practice Management strictly isolates client scope to allocated clients', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p8-deptn-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      seedAssignmentWithException(store, 'C001', true);
      seedAssignmentWithException(store, 'C002', true);

      const state: Partial<AppState> = {
        clients: [makeClient('C001', 'Alpha Pvt Ltd'), makeClient('C002', 'Beta Secret Corp')],
        dueDateCalendar: [
          {
            id: 'dd-1',
            suite: 'Income Tax',
            fy: '2025-26',
            ay: '2026-27',
            ty: 'TY 2025-26',
            quarterOrPeriod: 'Annual',
            returnType: 'Tax Audit Form 3CD',
            clientApplicability: 'All Audit Entities',
            statutoryDueDate: '2025-09-30',
            extendedDueDate: '2025-09-30',
            notificationRef: 'CBDT',
            sourceUrl: 'https://incometax.gov.in',
            effectiveDate: '2025-04-01',
            extensionHistory: [],
          },
        ],
        complianceTasks: [
          {
            id: 'tsk-1',
            code: 'C001',
            suite: 'Income Tax',
            fy: '2025-26',
            title: 'C001 Audit Task',
            assignedTo: 'Staff A',
            dueDate: '2026-09-30',
            priority: 'High',
            status: 'Open',
            checklistDone: false,
            remarks: '',
          },
          {
            id: 'tsk-2',
            code: 'C002',
            suite: 'Income Tax',
            fy: '2025-26',
            title: 'C002 Confidential Task',
            assignedTo: 'Staff B',
            dueDate: '2026-09-30',
            priority: 'High',
            status: 'Open',
            checklistDone: false,
            remarks: '',
          },
        ],
      };

      const op = makeUser({
        id: 'usr-c1',
        username: 'c1.mgr',
        email: 'c1.mgr@firm.test',
        allowedClientCodes: ['C001'],
      });

      const report = runDepartmentNPracticeMgmtAgent({ state, store, actor: op, fy: '2025-26' });
      assert.deepEqual(report.scopedClientCodes, ['C001']);
      assert.equal(report.openComplianceTasksCount, 1);
      assert.equal(report.openCriticalExceptionsCount, 1);
      assert.equal(
        report.slaItems.some((i) => i.clientCode === 'C002'),
        false,
        'C002 must never leak into C001 operator practice summary'
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('HTTP Integration: Monotonic 4-Stage Pipeline & Stage 3/4 Capability Enforcement + Final Watermark Flip', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p8-http-'));
    const { app } = await createTaxMasterApp({
      dataDir: tmpDataDir,
      attachVite: false,
      rootSecretHint: 'phase8-secret-key',
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Login seeded Partner / Admin
      const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: 'admin',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        }),
      });
      const adminJson = (await adminRes.json()) as any;
      const partnerToken = adminJson.sessionToken as string;
      assert.ok(partnerToken, 'Expected admin sessionToken');

      const stateRes = await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({
          clients: [makeClient('C001', 'Alpha Pvt Ltd')],
          deductors: [],
          records: [],
          accountingVouchers: [],
        }),
      });
      assert.equal(stateRes.status, 200);

      // Create Junior Staff (neither Stage 3 nor Stage 4) & Senior Reviewer (Stage 3 only)
      const createUser = async (u: any) => {
        const r = await fetch(`${baseUrl}/api/governance/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
          body: JSON.stringify({ user: u }),
        });
        assert.equal(r.status, 200);
      };

      await createUser(
        makeUser({
          id: 'usr-jr-p8',
          username: 'jr.p8',
          email: 'jr.p8@firm.test',
          password: 'Password@123',
          suiteAccess: { ...createFullSuiteAccess() },
          aiWorkforceAccess: {
            enabled: true,
            maxAutonomyLevel: 2,
            allowedDepartments: ['D_TAX_AUDIT', 'O_QUALITY_CONTROL', 'N_PRACTICE_MGMT'],
            canApproveStage3: false,
            canAuthorizeStage4: false,
            dailyJobLimit: 50,
            monthlyTokenQuota: 100000,
          },
        })
      );

      await createUser(
        makeUser({
          id: 'usr-rev-p8',
          username: 'rev.p8',
          email: 'rev.p8@firm.test',
          password: 'Password@123',
          role: 'Reviewer',
          roleCategory: 'Manager',
          suiteAccess: { ...createFullSuiteAccess() },
          aiWorkforceAccess: {
            enabled: true,
            maxAutonomyLevel: 2,
            allowedDepartments: ['D_TAX_AUDIT', 'O_QUALITY_CONTROL'],
            canApproveStage3: true,
            canAuthorizeStage4: false,
            dailyJobLimit: 50,
            monthlyTokenQuota: 100000,
          },
        })
      );

      const login = async (loginId: string) => {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ loginId, password: 'Password@123' }),
        });
        return ((await res.json()) as any).sessionToken as string;
      };

      const jrToken = await login('jr.p8');
      const revToken = await login('rev.p8');

      // Run Tax Audit via Jr Staff to create a real Stage 1 assignment + working paper
      const auditRun = await fetch(`${baseUrl}/api/ai-workforce/tax-audit/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jrToken}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26' }),
      });
      assert.equal(auditRun.status, 200);
      const auditBody = (await auditRun.json()) as any;
      const assignmentId = auditBody.report.assignmentId as string;
      const wpId = auditBody.report.workingPaper.id as string;

      // Trying to jump Stage 1 -> Stage 3 directly before QC must fail
      const jumpRes = await fetch(`${baseUrl}/api/ai-workforce/assignments/${assignmentId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ targetStage: 'PROFESSIONAL_REVIEW' }),
      });
      assert.equal(jumpRes.status, 400);

      // Check if any Critical exception exists and resolve it cleanly first
      const exListRes = await fetch(`${baseUrl}/api/ai-workforce/exceptions?assignmentId=${assignmentId}`, {
        headers: { Authorization: `Bearer ${jrToken}` },
      });
      const exList = ((await exListRes.json()) as any).exceptions as any[];
      for (const ex of exList) {
        if (ex.riskLevel === 'Critical' || ex.riskLevel === 'High') {
          const patchRes = await fetch(`${baseUrl}/api/ai-workforce/exceptions/${ex.id}/resolve`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
            body: JSON.stringify({ resolutionStatus: 'Resolved', resolutionNote: 'Verified and cleared during audit.' }),
          });
          assert.equal(patchRes.status, 200);
        }
      }

      // Run Dept O Quality Control -> Stage 2 (AI_QUALITY_CHECK)
      const qcRes = await fetch(`${baseUrl}/api/ai-workforce/quality-check/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jrToken}` },
        body: JSON.stringify({ assignmentId }),
      });
      assert.equal(qcRes.status, 200);
      const qcBody = (await qcRes.json()) as any;
      assert.equal(qcBody.report.passed, true);
      assert.equal(qcBody.report.newStage, 'AI_QUALITY_CHECK');

      // Jr Staff tries Stage 3 Professional Review -> 403 FORBIDDEN_STAGE_3
      const jrStage3 = await fetch(`${baseUrl}/api/ai-workforce/assignments/${assignmentId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jrToken}` },
        body: JSON.stringify({ targetStage: 'PROFESSIONAL_REVIEW' }),
      });
      assert.equal(jrStage3.status, 403);
      assert.equal(((await jrStage3.json()) as any).code, 'FORBIDDEN_STAGE_3');

      // Reviewer executes Stage 3 -> PROFESSIONAL_REVIEW
      const revStage3 = await fetch(`${baseUrl}/api/ai-workforce/assignments/${assignmentId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ targetStage: 'PROFESSIONAL_REVIEW', notes: 'Working papers verified.' }),
      });
      assert.equal(revStage3.status, 200);
      assert.equal(((await revStage3.json()) as any).result.newStage, 'PROFESSIONAL_REVIEW');

      // Reviewer tries Stage 4 Final Authorisation -> 403 FORBIDDEN_STAGE_4
      const revStage4 = await fetch(`${baseUrl}/api/ai-workforce/assignments/${assignmentId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
        body: JSON.stringify({ targetStage: 'FINAL_AUTHORISATION' }),
      });
      assert.equal(revStage4.status, 403);
      assert.equal(((await revStage4.json()) as any).code, 'FORBIDDEN_STAGE_4');

      // Partner executes Stage 4 Final Authorisation -> Approved + Authorised watermark
      const partnerStage4 = await fetch(`${baseUrl}/api/ai-workforce/assignments/${assignmentId}/stage-transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({
          targetStage: 'FINAL_AUTHORISATION',
          decision: 'Approved',
          notes: 'Partner final sign-off granted.',
        }),
      });
      assert.equal(partnerStage4.status, 200);
      const s4Body = (await partnerStage4.json()) as any;
      assert.equal(s4Body.result.newStage, 'FINAL_AUTHORISATION');
      assert.equal(s4Body.result.assignment.status, 'Approved');

      // Export compiled working paper -> draft watermark is now FALSE
      const expRes = await fetch(`${baseUrl}/api/ai-workforce/working-papers/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${partnerToken}` },
        body: JSON.stringify({ workingPaperId: wpId, format: 'json' }),
      });
      assert.equal(expRes.status, 200);
      const expBody = (await expRes.json()) as any;
      assert.equal(expBody.exportPack.approvalStage, 'FINAL_AUTHORISATION');
      assert.equal(expBody.exportPack.isWatermarkDraft, false);

      // Run Dept N Practice Management endpoint
      const deptNRes = await fetch(`${baseUrl}/api/ai-workforce/practice-mgmt/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jrToken}` },
        body: JSON.stringify({ fy: '2025-26' }),
      });
      assert.equal(deptNRes.status, 200);
      const deptNBody = (await deptNRes.json()) as any;
      assert.deepEqual(deptNBody.report.scopedClientCodes, ['C001']);
    } finally {
      server.close();
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  console.log(`\nPhase 8 Suite Summary: ${passed} passed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
