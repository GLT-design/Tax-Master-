import assert from 'node:assert/strict';
import {
  getActiveGrantForSuite,
  getSharedDocumentsForSuite,
  recordCentralDocSuiteAction,
  registerRecognizedUploadIntoState,
  revokeCentralDocSuiteAccess,
  shareCentralDocumentsToSuites,
} from '../src/utils/documentRepositoryEngine';
import { blankState } from '../src/utils/tds';
import type { AppState, AppUser } from '../src/types';

let passed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err: any) {
    console.error(`FAIL: ${name}`);
    console.error(err?.stack || err);
    process.exitCode = 1;
  }
}

function makeBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function makeUser(overrides: Partial<AppUser> & Pick<AppUser, 'id' | 'name' | 'role'>): AppUser {
  return {
    email: `${overrides.id}@firm.local`,
    active: true,
    allowedClientCodes: [],
    lastLoginAt: new Date().toISOString(),
    suiteAccess: {
      gst: true,
      incometax: true,
      tds: true,
      utilities: true,
      accounting: true,
      audit: true,
      banking: true,
    },
    ...overrides,
  };
}

function makeEmptyAppState(): AppState {
  const s = blankState();
  s.clients = [];
  s.deductors = [];
  s.centralDocuments = [];
  s.documentAuditLogs = [];
  s.clientSyncLogs = [];
  return s;
}

test('Zero-preselection universal upload recognizes ITR JSON, creates synced ClientMaster + user allocation, and grants origin Suite access', () => {
  const opUser = makeUser({
    id: 'u-op-1',
    name: 'Operator One',
    role: 'Staff',
    clientAllocation: { mode: 'selected', clientCodes: [], clientGroupIds: [], departments: [] },
    allowedClientCodes: [],
  });
  const state = makeEmptyAppState();
  state.appUsers = [opUser];

  const itrJson = JSON.stringify({
    ITR: {
      ITR3: {
        PersonalInfo: {
          PAN: 'AAACA7777P',
          AssesseeName: { SurNameOrOrgName: 'Apex Precision Works Pvt Ltd' },
        },
        PartB_TI: { GrossTotalIncome: 3850000 },
      },
    },
    AssessmentYear: 'AY 2026-27',
  });

  const outcome = registerRecognizedUploadIntoState(state, {
    fileName: 'Apex_ITR3_AY2026-27.json',
    mimeType: 'application/json',
    bytes: makeBytes(itrJson),
    originSuiteId: 'incometax',
    sourceUploader: 'ITR Form-Wise Hub',
    actorName: opUser.name,
    actorUserId: opUser.id,
  });

  assert.equal(outcome.clientCreated, true);
  assert.equal(outcome.status, 'Stored');
  assert.equal(outcome.resolvedClient.pan, 'AAACA7777P');
  assert.equal(outcome.record.subfolderCode, '06');
  assert.equal(outcome.record.fy, '2025-26');
  assert.equal(outcome.record.originSuiteId, 'incometax');
  assert.equal(outcome.record.recognizedClientCreated, true);

  assert.equal(outcome.nextState.clients?.length, 1);
  assert.equal(outcome.nextState.deductors?.length, 0);
  assert.ok((outcome.nextState.clientSyncLogs || []).length >= 1);
  assert.ok((outcome.nextState.documentAuditLogs || []).length >= 1);

  // Selected operator allocation updated automatically
  const updatedOp = (outcome.nextState.appUsers || []).find((u) => u.id === opUser.id);
  assert.ok(updatedOp?.clientAllocation?.clientCodes?.includes(outcome.resolvedClient.code));

  // Origin suite auto-granted Full Access
  const originGrant = getActiveGrantForSuite(outcome.record, 'incometax', opUser);
  assert.ok(originGrant);
  assert.equal(originGrant?.accessLevel, 'Full Access');
  assert.equal(originGrant?.canDownload, true);
  assert.equal(originGrant?.canImportData, true);

  // Sharing to TDS activates TDS on ClientMaster and 1:1 syncs Deductor
  const sharedToTds = shareCentralDocumentsToSuites(outcome.nextState, {
    documentIds: [outcome.record.id],
    targetSuites: ['tds'],
    accessLevel: 'View Only',
    actorName: opUser.name,
  });
  assert.equal(sharedToTds.deductors?.length, 1);
  assert.equal(sharedToTds.deductors[0].code, outcome.resolvedClient.code);
});

test('Zero-preselection recognizes GST JSON, Bank CSV, Tally XML (enriches matching client), and TDS TXT', () => {
  let state = makeEmptyAppState();

  // 1) GST GSTR-2B JSON (27AAACA1111A1Z1 -> derives PAN AAACA1111A)
  const gstJson = JSON.stringify({
    gstin: '27AAACA1111A1Z1',
    tradeName: 'Zenith Components LLP',
    data: { docdata: { b2b: [{ ctin: '27BBBCB2222B1Z2' }] } },
    fp: 'FY 2025-26',
  });
  const gstOut = registerRecognizedUploadIntoState(state, {
    fileName: 'GSTR2B_Zenith_Mar2026.json',
    mimeType: 'application/json',
    bytes: makeBytes(gstJson),
    originSuiteId: 'gst',
    sourceUploader: 'GST Batch Uploader',
  });
  state = gstOut.nextState;
  assert.equal(gstOut.clientCreated, true);
  assert.equal(gstOut.resolvedClient.gstin, '27AAACA1111A1Z1');
  assert.equal(gstOut.resolvedClient.pan, 'AAACA1111A');
  assert.equal(gstOut.resolvedClient.suitesActive.gst, true);
  assert.equal(gstOut.record.subfolderCode, '05');

  // 2) Tally XML carrying same PAN/GSTIN enriches existing Zenith client instead of duplicating
  const tallyXml = `<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER><BODY><DATA><TALLYMESSAGE><COMPANY><NAME>Zenith Components LLP</NAME><GSTREGISTRATIONNUMBER>27AAACA1111A1Z1</GSTREGISTRATIONNUMBER><INCOMETAXNUMBER>AAACA1111A</INCOMETAXNUMBER></COMPANY><VOUCHER VCHTYPE="Sales"><DATE>20250615</DATE><AMOUNT>125000</AMOUNT></VOUCHER></TALLYMESSAGE></DATA></BODY></ENVELOPE>`;
  const tallyOut = registerRecognizedUploadIntoState(state, {
    fileName: 'Zenith_Tally_Daybook.xml',
    mimeType: 'application/xml',
    bytes: makeBytes(tallyXml),
    originSuiteId: 'accounting',
    sourceUploader: 'Accounting ERP Connector',
  });
  state = tallyOut.nextState;
  assert.equal(tallyOut.clientCreated, false);
  assert.equal(tallyOut.resolvedClient.code, gstOut.resolvedClient.code);
  assert.equal(tallyOut.resolvedClient.suitesActive.accounting, true);
  assert.equal(state.clients?.length, 1);

  // 3) Bank Statement CSV creates new client when distinct PAN/entity is detected
  const bankCsv = [
    'Bank Statement - Horizon Logistics Pvt Ltd',
    'PAN: AAACH4444K, IFSC: HDFC0000123',
    'Date,Narration,Debit,Credit,Balance',
    '2025-07-01,NEFT RECEIPT,0,95000,195000',
  ].join('\n');
  const bankOut = registerRecognizedUploadIntoState(state, {
    fileName: 'Horizon_HDFC_Statement_FY2025-26.csv',
    mimeType: 'text/csv',
    bytes: makeBytes(bankCsv),
    originSuiteId: 'banking',
    sourceUploader: 'Banking Statement Extractor',
  });
  state = bankOut.nextState;
  assert.equal(bankOut.clientCreated, true);
  assert.equal(bankOut.record.subfolderCode, '10');
  assert.equal(bankOut.resolvedClient.pan, 'AAACH4444K');

  // 4) TDS TXT file auto-creates/links client via TAN
  const tdsTxt = [
    '1^FH^NS1^R^20251015^1^D^MUMB12345C^',
    '2^BH^1^1^26Q^Q2^MUMB12345C^AAACM9999B^METRO BUILDERS LTD^',
    '3^CD^1^1^194C^50000^1000^',
  ].join('\n');
  const tdsOut = registerRecognizedUploadIntoState(state, {
    fileName: 'MUMB12345C_26Q_Q2.txt',
    mimeType: 'text/plain',
    bytes: makeBytes(tdsTxt),
    originSuiteId: 'tds',
    sourceUploader: 'TDS FVU / TXT Batch Audit',
  });
  state = tdsOut.nextState;
  assert.equal(tdsOut.clientCreated, true);
  assert.equal(tdsOut.resolvedClient.tan, 'MUMB12345C');
  assert.equal(tdsOut.record.subfolderCode, '07');
  assert.ok(state.deductors.some((d) => d.tan === 'MUMB12345C'));
});

test('SHA-256 deduplication skips identical uploads and replaceDocId increments version cleanly', () => {
  let state = makeEmptyAppState();
  const bytesV1 = makeBytes('PAN: AAACP1111Q | Financial Statement v1 FY 2025-26');

  const first = registerRecognizedUploadIntoState(state, {
    fileName: 'Pinnacle_BS_FY2025-26.txt',
    mimeType: 'text/plain',
    bytes: bytesV1,
    sha256Hash: 'hash-v1-abc',
    originSuiteId: 'accounting',
    sourceUploader: 'Master Repo',
  });
  state = first.nextState;
  assert.equal(first.status, 'Stored');
  assert.equal(first.record.versionNumber, 1);

  const dup = registerRecognizedUploadIntoState(state, {
    fileName: 'Pinnacle_BS_FY2025-26_copy.txt',
    mimeType: 'text/plain',
    bytes: bytesV1,
    sha256Hash: 'hash-v1-abc',
    originSuiteId: 'accounting',
    sourceUploader: 'Master Repo',
  });
  assert.equal(dup.status, 'Duplicate Skipped');
  assert.equal(dup.nextState.centralDocuments?.length, 1);

  const bytesV2 = makeBytes('PAN: AAACP1111Q | Financial Statement v2 Audited FY 2025-26');
  const v2 = registerRecognizedUploadIntoState(state, {
    fileName: 'Pinnacle_BS_FY2025-26_v2.txt',
    mimeType: 'text/plain',
    bytes: bytesV2,
    sha256Hash: 'hash-v2-def',
    replaceDocId: first.record.id,
    originSuiteId: 'audit',
    sourceUploader: 'Master Repo',
  });
  assert.equal(v2.status, 'Version Updated');
  assert.equal(v2.record.versionNumber, 2);
  assert.equal(v2.nextState.centralDocuments?.length, 1);
  assert.equal((v2.record.versionHistory || []).length, 2);
  assert.equal(v2.record.versionHistory?.[0]?.versionNumber, 2);
});

test('Multi-doc Suite sharing syncs ClientMaster.suitesActive and enforces RBAC, expiry, clientAllocation & revocation', () => {
  let state = makeEmptyAppState();
  const d1 = registerRecognizedUploadIntoState(state, {
    fileName: 'Orion_GSTR3B.json',
    mimeType: 'application/json',
    bytes: makeBytes(JSON.stringify({ gstin: '27AAACO3333E1Z5', legalName: 'Orion Infra Pvt Ltd' })),
    originSuiteId: 'gst',
    sourceUploader: 'GST Suite',
  });
  state = d1.nextState;

  const d2 = registerRecognizedUploadIntoState(state, {
    fileName: 'Orion_TrialBalance.csv',
    mimeType: 'text/csv',
    bytes: makeBytes('Ledger,Debit,Credit\nSales,0,500000\nPAN: AAACO3333E'),
    originSuiteId: 'accounting',
    sourceUploader: 'Accounting Suite',
  });
  state = d2.nextState;
  const orionCode = d1.resolvedClient.code;

  // Share both docs to Audit & Income Tax (View Only for Reviewer with future expiry)
  state = shareCentralDocumentsToSuites(state, {
    documentIds: [d1.record.id, d2.record.id],
    targetSuites: ['audit', 'incometax'],
    accessLevel: 'View Only',
    allowedRoles: ['Reviewer'],
    expiresAt: '2099-12-31',
    remarks: 'For statutory audit inspection',
    actorName: 'Partner CA',
  });

  // Also share d1 with TDS using expired date to test automatic expiry filtering
  state = shareCentralDocumentsToSuites(state, {
    documentIds: [d1.record.id],
    targetSuites: ['tds'],
    accessLevel: 'Use & Import',
    expiresAt: '2020-01-01',
    actorName: 'Partner CA',
  });

  // 1:1 Client Master suitesActive updated for active shares
  const orion = (state.clients || []).find((c) => c.code === orionCode)!;
  assert.equal(orion.suitesActive.audit, true);
  assert.equal(orion.suitesActive.incometax, true);

  // Reviewer gets both docs in Audit Suite with View Only flags
  const reviewerUser = makeUser({
    id: 'u-rev',
    name: 'Reviewer CA',
    role: 'Reviewer',
    clientAllocation: { mode: 'selected', clientCodes: [orionCode], clientGroupIds: [], departments: [] },
  });
  const reviewerAuditDocs = getSharedDocumentsForSuite(state, 'audit', {
    clientCode: orionCode,
    currentUser: reviewerUser,
    todayDateIso: '2026-12-13',
  });
  assert.equal(reviewerAuditDocs.length, 2);
  assert.equal(reviewerAuditDocs[0].grant.canView, true);
  assert.equal(reviewerAuditDocs[0].grant.canDownload, false);
  assert.equal(reviewerAuditDocs[0].grant.canImportData, false);

  // Staff role NOT in allowedRoles ['Reviewer'] cannot see Reviewer-restricted grant
  const staffUser = makeUser({
    id: 'u-staff',
    name: 'Junior Staff',
    role: 'Staff',
    clientAllocation: { mode: 'selected', clientCodes: [orionCode], clientGroupIds: [], departments: [] },
  });
  const staffAuditDocs = getSharedDocumentsForSuite(state, 'audit', {
    clientCode: orionCode,
    currentUser: staffUser,
    todayDateIso: '2026-12-13',
  });
  assert.equal(staffAuditDocs.length, 0);

  // Admin bypasses allowedRoles restriction
  const adminUser = makeUser({ id: 'u-admin', name: 'Partner Admin', role: 'Admin' });
  const adminAuditDocs = getSharedDocumentsForSuite(state, 'audit', {
    clientCode: orionCode,
    currentUser: adminUser,
    todayDateIso: '2026-12-13',
  });
  assert.equal(adminAuditDocs.length, 2);

  // Client Allocation isolation: Reviewer without client allocation gets 0 docs
  const unassignedReviewer = makeUser({
    id: 'u-rev-2',
    name: 'Other Reviewer',
    role: 'Reviewer',
    clientAllocation: { mode: 'selected', clientCodes: ['OTHER001'], clientGroupIds: [], departments: [] },
  });
  assert.equal(
    getSharedDocumentsForSuite(state, 'audit', {
      currentUser: unassignedReviewer,
      includeAllClients: true,
      todayDateIso: '2026-12-13',
    }).length,
    0
  );

  // Expired grant in TDS is hidden
  assert.equal(
    getSharedDocumentsForSuite(state, 'tds', {
      clientCode: orionCode,
      currentUser: adminUser,
      todayDateIso: '2026-12-13',
    }).length,
    0
  );

  // Audit action logging for Viewed / Downloaded / Suite Imported
  state = recordCentralDocSuiteAction(state, {
    documentId: d1.record.id,
    suiteId: 'audit',
    action: 'Viewed',
    actorName: reviewerUser.name,
  });
  assert.equal(state.documentAuditLogs?.[0]?.action, 'Viewed');

  // Revoking access for d1 in Audit leaves only d2
  state = revokeCentralDocSuiteAccess(state, {
    documentId: d1.record.id,
    suiteId: 'audit',
    actorName: 'Partner CA',
    reason: 'Audit sign-off closed',
  });
  assert.equal(state.documentAuditLogs?.[0]?.action, 'Access Revoked');
  const afterRevoke = getSharedDocumentsForSuite(state, 'audit', {
    clientCode: orionCode,
    currentUser: reviewerUser,
    todayDateIso: '2026-12-13',
  });
  assert.equal(afterRevoke.length, 1);
  assert.equal(afterRevoke[0].doc.id, d2.record.id);
});

console.log(`Universal Repo & Cross-Suite Sharing Tests: ${passed} passed.`);
