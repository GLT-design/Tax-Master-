import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  blankState,
} from '../src/utils/tds';
import {
  buildCompletionReportText,
  computePracticePriority,
  DEFAULT_ESCALATION_CONFIG,
  evaluatePendingWorkEscalations,
  executeAutonomousPracticeStep,
  executePracticeCommandQuery,
  getEffectivePriority,
  PRACTICE_ASSIGNMENT_STATUSES,
  recoverInterruptedAssignments,
  syncPracticeAssignmentsFromState,
} from '../src/utils/practiceManagerEngine';
import {
  classifyDocumentCategoryAdaptive,
  extractClientContactDetails,
  parseForm168Adaptive,
} from '../src/utils/documentProfileParsers';
import {
  processMultiFileDocumentBatch,
  UploadedRawFileInput,
} from '../src/utils/documentIntelligenceEngine';
import {
  detectClientAccountingFramework,
  evaluate14PointFinalisationVerifier,
} from '../src/utils/accountingTreatmentEngine';
import {
  computeFinancialStatements,
  extractWorkbookSheetsList,
  parseTrialBalanceSheetToAccounting,
  seedDefaultChartOfAccounts,
} from '../src/utils/accountingEngine';
import { computeAccountingRatiosAndFundsFlow } from '../src/utils/accountingWorkbenchEngine';
import { computeClientMasterKpis } from '../src/utils/clientMasterEngine';
import {
  ALL_GOVERNANCE_MASTER_CATEGORIES,
  buildDerivedBaselineMasterRecords,
} from '../src/components/utilities/MasterDataGovernanceWorkspace';
import { createFullSuiteAccess } from '../src/utils/accessGovernanceEngine';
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

function makeUser(overrides: Partial<AppUser> = {}): AppUser {
  const fullAccess = createFullSuiteAccess();
  return {
    id: overrides.id || 'u-admin',
    name: overrides.name || 'CA Admin',
    username: overrides.username || 'admin',
    email: overrides.email || 'ramucg1977@gmail.com',
    role: overrides.role || 'Admin',
    roleCategory: overrides.roleCategory || 'Admin',
    active: true,
    department: 'Taxation',
    suiteAccess: overrides.suiteAccess || fullAccess,
    allowedClientCodes: overrides.allowedClientCodes || [],
    clientAllocation: overrides.clientAllocation || {
      mode: 'all',
      clientCodes: [],
      clientGroupIds: [],
      departments: [],
    },
    lastLoginAt: '2026-12-11T00:00:00Z',
    ...overrides,
  };
}

function makeClient(overrides: Partial<ClientMaster> = {}): ClientMaster {
  return {
    clientId: overrides.clientId || 'CLI-001',
    code: overrides.code || 'ALPHA',
    name: overrides.name || 'Alpha Precision Private Limited',
    tradeName: overrides.tradeName || 'Alpha Precision',
    category: overrides.category || 'Corporate',
    constitution: overrides.constitution || 'Private Limited Company',
    constitutionCategory: overrides.constitutionCategory || 'COMPANY',
    constitutionSubtype: overrides.constitutionSubtype || 'Private Limited Company',
    pan: overrides.pan || 'AABCA1234C',
    tan: overrides.tan || 'MUMT12345A',
    gstin: overrides.gstin || '27AABCA1234C1Z5',
    email: overrides.email || 'accounts@alphaprecision.in',
    mobile: overrides.mobile || '9876543210',
    contactPerson: overrides.contactPerson || 'R. Mehta',
    address: overrides.address || 'Andheri East, Mumbai 400069',
    state: overrides.state || 'Maharashtra',
    pinCode: overrides.pinCode || '400069',
    dateOfIncorporation: overrides.dateOfIncorporation || '2020-01-01',
    suitesActive: overrides.suitesActive || {
      gst: true,
      incometax: true,
      tds: true,
      accounting: true,
    },
    active: true,
    archived: false,
    updatedAt: '2026-12-11T00:00:00Z',
    ...overrides,
  } as ClientMaster;
}

await test('Practice Manager: deterministic priority scoring P0-P3 & Admin override precedence', () => {
  const p0 = computePracticePriority({
    dueDate: new Date().toISOString().slice(0, 10),
    isDepartmentNotice: true,
    emergencyOrManagementCritical: true,
    isReturnFiling: true,
    penaltyOrInterestExposure: 1_500_000,
    missingDocumentsCount: 2,
  });
  assert.equal(p0.priority, 'P0');
  assert.ok(p0.score >= 75);

  const p3 = computePracticePriority({
    dueDate: '2099-12-31',
    penaltyOrInterestExposure: 0,
  });
  assert.equal(p3.priority, 'P3');
  assert.equal(PRACTICE_ASSIGNMENT_STATUSES.length, 14);

  const overridden = getEffectivePriority({
    assignmentId: 'ASG-1',
    priority: 'P3',
    priorityOverride: {
      tier: 'P0',
      reason: 'Partner urgent escrow signoff',
      overriddenBy: 'CA Admin',
      overriddenAt: new Date().toISOString(),
    },
  } as any);
  assert.equal(overridden, 'P0');
});

await test('Practice Manager: syncs cross-suite obligations, escalations (L1-L4), approval gate & recovery', () => {
  const admin = makeUser();
  const base = blankState();
  const client = makeClient();
  const pastDue = '2024-01-01';
  const state: AppState = {
    ...base,
    clients: [client],
    appUsers: [admin],
    itrFilings: [
      {
        id: 'itr-1',
        code: client.code,
        fy: '2026-27',
        pan: client.pan,
        itrForm: 'ITR-6',
        regime: 'New Regime (115BAC)',
        auditRequired: true,
        totalIncome: 2500000,
        taxPayable: 250000,
        tdsAdvancePaid: 0,
        dueDate: pastDue,
        filedDate: '',
        ackNo: '',
        eVerifyStatus: 'Pending',
        status: 'Computation Ready',
        remarks: '',
      },
    ],
  };

  const synced = syncPracticeAssignmentsFromState(state, admin);
  assert.ok(synced.length >= 1, 'Expected synced assignment from open ITR filing');
  const itrAsg = synced[0];
  assert.ok(itrAsg.whoMustActNext);
  assert.ok(itrAsg.nextActionDueDate);

  // Autonomous step hits Human Approval Gate for Return Filing & NEVER auto-files
  const stepRes = executeAutonomousPracticeStep({
    assignment: itrAsg,
    state,
    actorName: admin.name,
  });
  assert.equal(stepRes.updatedAssignment.status, 'Awaiting Approval');
  assert.equal(stepRes.updatedAssignment.whoMustActNext, 'Partner / Admin');
  assert.equal(stepRes.updatedAssignment.approvalRequest?.actionType, 'Filing Return');

  // Escalations trigger L1-L4 when overdue
  const escRes = evaluatePendingWorkEscalations({
    assignments: [
      {
        ...stepRes.updatedAssignment,
        lastUpdate: '2024-01-01T00:00:00Z',
      },
    ],
    config: DEFAULT_ESCALATION_CONFIG,
    appUsers: [admin],
    nowMs: Date.parse('2026-12-11T00:00:00Z'),
  });
  assert.ok(escRes.updatedAssignments[0].escalationLevel >= 1);
  assert.ok(escRes.newNotifications.length >= 1);

  // Interrupted job recovery restores 'Analysing' jobs safely without loss
  const stalled = { ...stepRes.updatedAssignment, status: 'Analysing' as const };
  const recRes = recoverInterruptedAssignments([stalled], 'System Recovery');
  assert.equal(recRes.recoveredCount, 1);
  assert.equal(recRes.recovered[0].status, 'Assigned');
  assert.equal(recRes.recovered[0].recoveryCount, 1);

  // Completion report builder summarizes activities
  const reportText = buildCompletionReportText(stepRes.updatedAssignment);
  assert.ok(reportText.includes(stepRes.updatedAssignment.assignmentId));
});

await test('Practice Manager: Natural-language Practice Commands strictly enforce RBAC client scope', () => {
  const admin = makeUser();
  const restrictedUser = makeUser({
    id: 'u-staff',
    role: 'Staff',
    roleCategory: 'Articles',
    email: 'staff@firm.in',
    allowedClientCodes: ['BETA'],
    clientAllocation: {
      mode: 'selected',
      clientCodes: ['BETA'],
      clientGroupIds: [],
      departments: [],
    },
  });
  const base = blankState();
  const alpha = makeClient({ code: 'ALPHA', clientId: 'CLI-001', name: 'Alpha Ltd' });
  const beta = makeClient({
    code: 'BETA',
    clientId: 'CLI-002',
    name: 'Beta Traders',
    category: 'Firm / LLP',
    constitution: 'Partnership Firm',
    constitutionCategory: 'PARTNERSHIP',
    constitutionSubtype: 'Partnership Firm',
    pan: 'AABFB1111F',
  });
  const state: AppState = {
    ...base,
    clients: [alpha, beta],
    appUsers: [admin, restrictedUser],
    documentIntelligenceRecords: [
      {
        docId: 'di-alpha',
        originalFileName: 'Alpha_Form168.pdf',
        documentCategory: 'Form168',
        clientCode: 'ALPHA',
        fy: '2026-27',
        extractionStatus: 'Extracted',
        reviewStatus: 'Pending Review',
      } as any,
      {
        docId: 'di-beta',
        originalFileName: 'Beta_Form168.pdf',
        documentCategory: 'Form168',
        clientCode: 'BETA',
        fy: '2026-27',
        extractionStatus: 'Extracted',
        reviewStatus: 'Pending Review',
      } as any,
    ],
  };

  const adminCmd = executePracticeCommandQuery({
    query: 'Find unprocessed Form 168 documents',
    state,
    currentUser: admin,
  });
  assert.equal(adminCmd?.rows.length, 2);

  const staffCmd = executePracticeCommandQuery({
    query: 'Find unprocessed Form 168 documents',
    state,
    currentUser: restrictedUser,
  });
  assert.equal(staffCmd?.rows.length, 1);
  assert.equal(staffCmd?.rows[0].clientCode, 'BETA');
});

await test('Document Intelligence: Strict Form 168 (Sec 510 & Rule 245) vs Form 26AS vs Rule 168 & Parallel Batch', async () => {
  const form168Class = classifyDocumentCategoryAdaptive({
    fileName: 'Form_168_TY_2026-27.txt',
    text: 'FORM NO. 168 ANNUAL TAX STATEMENT Section 510 Rule 245 Income-tax Act, 2025 Tax Year 2026-27 PAN AABCA1234C',
  });
  assert.equal(form168Class.category, 'Form168');

  const form26AsClass = classifyDocumentCategoryAdaptive({
    fileName: 'Form_26AS_AY_2025-26.txt',
    text: 'FORM 26AS Annual Tax Statement under Section 203AA AY 2025-26 PAN AABCA1234C Part A Details of Tax Deducted',
  });
  assert.equal(form26AsClass.category, 'Form26AS');

  const rule168Class = classifyDocumentCategoryAdaptive({
    fileName: 'CBDT_Rule_168_Notice.txt',
    text: 'Income-tax Rules, 1962 Rule 168 circular compliance notice without annual tax statement table',
  });
  assert.notEqual(rule168Class.category, 'Form168');

  const parsed168 = parseForm168Adaptive({
    text: [
      'FORM NO. 168 ANNUAL TAX STATEMENT (Section 510 & Rule 245)',
      'Name of Assessee: Alpha Precision Private Limited',
      'PAN: AABCA1234C',
      'Tax Year: 2026-27',
      'Feedback Status: Accepted without discrepancy',
      'Pending Proceeding u/s 143(2) Scrutiny Notice issued',
    ].join('\n'),
  });
  assert.equal(parsed168.form168Extract.legalFramework, 'Section 510 & Rule 245 (Income-tax Act, 2025)');
  assert.equal(parsed168.form168Extract.pan, 'AABCA1234C');
  assert.equal(parsed168.form168Extract.taxYear, '2026-27');
  assert.ok((parsed168.form168Extract.pendingProceedings || []).length >= 1);

  const contact = extractClientContactDetails({
    text: 'PAN: AABCA1234C Email: tax@alphaprecision.in Mobile: +91 9876543210 Entity Type: Private Limited',
    pan: 'AABCA1234C',
  });
  assert.equal(contact.email, 'tax@alphaprecision.in');
  assert.equal(contact.mobile, '9876543210');

  const batchInputs: UploadedRawFileInput[] = [1, 2, 3, 4, 5].map((n) => ({
    fileName: `Form168_Client_${n}.txt`,
    mimeType: 'text/plain',
    buffer: new TextEncoder().encode(
      `FORM 168 ANNUAL TAX STATEMENT Section 510 Rule 245 Tax Year 2026-27 PAN AABCA123${n}C`
    ).buffer,
  }));
  const progressEvents: number[] = [];
  const batchOut = await processMultiFileDocumentBatch(batchInputs, {
    defaultFy: '2026-27',
    clients: [makeClient()],
    uploaderName: 'CA Admin',
    concurrency: 4,
    onFileProgress: (p) => progressEvents.push(p.completed),
  });
  assert.equal(batchOut.newRecords.length, 5);
  assert.ok(progressEvents.length >= 5);
  assert.ok(batchOut.newRecords.every((r) => r.documentCategory === 'Form168'));
});

await test('Accounting Redesign: Entity Constitution Auto-Detection, Multi-Sheet Selection, Null Ratios & 14-Point Verifier', () => {
  const companyDet = detectClientAccountingFramework({
    client: makeClient({ constitutionSubtype: 'Private Limited Company', constitutionCategory: 'COMPANY', pan: 'AABCA1234C' }),
  });
  assert.equal(companyDet.framework, 'Private Limited Company');

  const llpDet = detectClientAccountingFramework({
    client: makeClient({ name: 'Vertex Advisory LLP', constitution: 'LLP', constitutionCategory: 'LLP', constitutionSubtype: 'LLP', pan: 'AAAFV1234E' }),
  });
  assert.equal(llpDet.framework, 'LLP');

  const firmDet = detectClientAccountingFramework({
    client: makeClient({ name: 'Sharma & Co.', constitution: 'Partnership Firm', constitutionCategory: 'PARTNERSHIP', constitutionSubtype: 'Partnership Firm', pan: 'AABFS1234F' }),
  });
  assert.equal(firmDet.framework, 'Partnership Firm');

  const trustDet = detectClientAccountingFramework({
    client: makeClient({ name: 'Seva Charitable Trust', constitution: 'Trust', constitutionCategory: 'TRUST_INSTITUTION', constitutionSubtype: 'Charitable Trust', pan: 'AABTS1234T' }),
  });
  assert.equal(trustDet.framework, 'Trust / Society');

  // Build 2-sheet workbook and verify sheet discovery + parsing
  const wb = XLSX.utils.book_new();
  const sheet1 = XLSX.utils.aoa_to_sheet([
    ['Ledger Name', 'Group', 'Opening Dr', 'Opening Cr', 'Closing Dr', 'Closing Cr'],
    ['HDFC Bank Current A/c', 'Cash & Bank Balances', 100000, 0, 150000, 0],
    ['Equity Share Capital', 'Share Capital', 0, 100000, 0, 100000],
    ['Professional Fees Income', 'Revenue from Operations', 0, 0, 0, 50000],
  ]);
  const sheet2 = XLSX.utils.aoa_to_sheet([['Notes', 'Info'], ['Summary', 'FY 2026-27']]);
  XLSX.utils.book_append_sheet(wb, sheet1, 'Trial Balance');
  XLSX.utils.book_append_sheet(wb, sheet2, 'Notes');
  const wbBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const sheets = extractWorkbookSheetsList(wbBytes);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].sheetName, 'Trial Balance');

  const parsedTb = parseTrialBalanceSheetToAccounting({
    buffer: wbBytes,
    sheetName: 'Trial Balance',
    clientCode: 'ALPHA',
    fy: '2026-27',
  });
  const seed = seedDefaultChartOfAccounts('ALPHA');
  const financials = computeFinancialStatements({
    groups: parsedTb.groups.length ? parsedTb.groups : seed.groups,
    ledgers: parsedTb.ledgers,
    vouchers: [],
    fy: '2026-27',
    clientCode: 'ALPHA',
  });
  // Strict math without forced plugs: Total Assets 150,000 == Capital 100,000 + Surplus 50,000
  assert.equal(financials.totalAssets, 150000);
  assert.equal(financials.netProfitLoss, 50000);

  // Zero Current Liabilities -> currentRatioStrict MUST be null (never fabricated!)
  const ratios = computeAccountingRatiosAndFundsFlow(financials);
  assert.equal(ratios.currentRatioStrict, null);

  const verifier = evaluate14PointFinalisationVerifier({
    financials,
    framework: 'Private Limited Company',
    detectedFramework: 'Private Limited Company',
    ledgers: parsedTb.ledgers,
    vouchers: [],
    fixedAssets: [],
    msmeEntries: [],
    unmappedLedgersCount: 0,
    fy: '2026-27',
  });
  assert.equal(verifier.checks.length, 14);
  assert.equal(verifier.failedCount, 0);
});

await test('Client Master 15 KPIs & All 20 Governance Masters baseline derivation', () => {
  const base = blankState();
  const client = makeClient();
  const state: AppState = {
    ...base,
    clients: [client],
    appUsers: [makeUser()],
  };

  const kpis = computeClientMasterKpis(state);
  assert.equal(kpis.totalClients, 1);
  assert.equal(kpis.companyCount, 1);
  assert.equal(kpis.activeCount, 1);

  assert.equal(ALL_GOVERNANCE_MASTER_CATEGORIES.length, 20);
  for (const cat of ALL_GOVERNANCE_MASTER_CATEGORIES) {
    const derived = buildDerivedBaselineMasterRecords(state, cat.category);
    assert.ok(Array.isArray(derived), `Expected array for ${cat.category}`);
  }
});

console.log(`\nEnterprise Master Upgrade Spec: ${passed} passed.`);
