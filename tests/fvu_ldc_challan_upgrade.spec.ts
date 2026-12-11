import assert from 'node:assert/strict';
import {
  AppState,
  AppUser,
  LdcCertificateRecord,
} from '../src/types';
import {
  blankState,
  buildCompactLocalCachePayload,
  mkRec,
  todayISO,
} from '../src/utils/tds';
import { parseAndValidateNsdlTxt } from '../src/utils/parsers';
import { analyzeTdsWorkspace } from '../src/utils/tdsReconciliation';
import {
  LdcReportType,
  buildLdcExcelWorkbook,
  buildLdcPdfDocument,
  buildLdcReportRows,
  extractExplicitLdcCandidatesFromFvu,
  extractUnlinkedLdcRowsFromFvu,
  linkLdcToFvuRow,
  recalculateLdcUtilisation,
  validateLdcApplication,
} from '../src/utils/ldcEngine';
import {
  detectDuplicateChallanPayment,
  initiateOfficialPortalPayment,
  prepareOrUpdateUnifiedChallan,
  recordOfficialPaymentOutcome,
  reviewUnifiedChallan,
  updateOfficialPortalConfigs,
  validateOfficialPortalUrl,
  validateUnifiedChallanDraft,
} from '../src/utils/challanPaymentEngine';
import {
  getDefaultFeaturePermissionsForRole,
  hasSuiteFeaturePermission,
} from '../src/utils/accessGovernanceEngine';

function buildSyntheticNsdlTxt(rowCount: number, options?: {
  includeMultiTierRates?: boolean;
  includePaiseRounding?: boolean;
  includeBadPanAtLast?: boolean;
  includeLdcMissingAndExplicit?: boolean;
}): string {
  const lines: string[] = [
    '1^FH^NS1^R^15052026^1^^MUMB12345E^^TaxMasterPro-SL1',
    '2^BH^1^1^26Q^1000^R^^^^^MUMB12345E^K^AABCA1111B^202728^202627^Q1^ACME INFRA PVT LTD^^^^^MAHARASHTRA^400001^accounts@acme.in^^^RAMESH^DIRECTOR^AABPR1234C',
  ];

  let ch1Total = 0;
  let ch2Total = 0;

  const ddLines: string[] = [];
  let lineNo = 5;

  for (let i = 1; i <= rowCount; i++) {
    const useCh2 = i > Math.ceil(rowCount / 2);
    const chSr = useCh2 ? 2 : 1;
    const panSuffix = String(1000 + (i % 9000)).padStart(4, '0');
    const letter = String.fromCharCode(65 + (i % 26));
    let pan = `ABC${letter}E${panSuffix}F`;
    if (options?.includeBadPanAtLast && i === rowCount) {
      pan = 'INVALIDPAN';
    }
    const name = `VENDOR ENTITY ${String(i).padStart(5, '0')}`;

    let sec = '194C';
    let partyCode = '02';
    let rate = 1;
    let amtPaid = 50000;
    let tdsAmt = 500;
    let reasonCode = '';
    let certNo = '';

    if (options?.includeMultiTierRates) {
      if (i % 4 === 1) {
        sec = '194C';
        partyCode = '02';
        rate = 1;
        amtPaid = 50000;
        tdsAmt = 500;
      } else if (i % 4 === 2) {
        sec = '194C';
        partyCode = '01';
        rate = 2;
        amtPaid = 50000;
        tdsAmt = 1000;
      } else if (i % 4 === 3) {
        sec = '194J';
        partyCode = '02';
        rate = 2;
        amtPaid = 50000;
        tdsAmt = 1000;
      } else {
        sec = '194J';
        partyCode = '01';
        rate = 10;
        amtPaid = 50000;
        tdsAmt = 5000;
      }
    }

    if (options?.includePaiseRounding && i <= 10) {
      amtPaid = 10035.4;
      tdsAmt = 100.35;
      sec = '194C';
      rate = 1;
    }

    if (options?.includeLdcMissingAndExplicit) {
      if (i === 1) {
        reasonCode = 'A';
        certNo = '197CERT001';
        rate = 0.5;
        tdsAmt = 250;
      } else if (i === 2) {
        reasonCode = 'A';
        certNo = '';
        rate = 0.5;
        tdsAmt = 250;
      }
    }

    if (useCh2) ch2Total += tdsAmt;
    else ch1Total += tdsAmt;

    const cols = new Array(33).fill('');
    cols[0] = String(lineNo++);
    cols[1] = 'DD';
    cols[2] = '1';
    cols[3] = String(chSr);
    cols[4] = String(i);
    cols[5] = partyCode;
    cols[8] = pan;
    cols[10] = name;
    cols[11] = amtPaid.toFixed(2);
    cols[12] = tdsAmt.toFixed(2);
    cols[13] = '0.00';
    cols[14] = '0.00';
    cols[20] = String(rate);
    cols[21] = tdsAmt.toFixed(2);
    cols[26] = '15052026';
    cols[27] = '15052026';
    cols[28] = '15052026';
    cols[29] = sec;
    cols[30] = reasonCode;
    cols[31] = certNo;
    ddLines.push(cols.join('^'));
  }

  const makeCd = (ln: number, sr: number, count: number, tot: number, bsr: string, chNo: string, sec: string) => {
    const cols = new Array(20).fill('');
    cols[0] = String(ln);
    cols[1] = 'CD';
    cols[2] = '1';
    cols[3] = String(sr);
    cols[4] = String(count);
    cols[5] = '200';
    cols[6] = tot.toFixed(2);
    cols[7] = tot.toFixed(2);
    cols[8] = '0.00';
    cols[9] = '0.00';
    cols[10] = '0.00';
    cols[11] = bsr;
    cols[12] = '07062026';
    cols[13] = chNo;
    cols[14] = sec;
    cols[17] = '0021';
    cols[18] = 'N';
    return cols.join('^');
  };

  const ch1Count = Math.ceil(rowCount / 2);
  const ch2Count = rowCount - ch1Count;
  lines.push(makeCd(3, 1, ch1Count, ch1Total, '0510002', '00123', '194C'));
  if (ch2Count > 0) {
    lines.push(makeCd(4, 2, ch2Count, ch2Total, '0510003', '00456', '194J'));
  }
  return [...lines, ...ddLines].join('\n');
}

function makeUser(role: AppUser['role'], overrides: Partial<AppUser> = {}): AppUser {
  return {
    id: `u-${role.toLowerCase().replace(/\s+/g, '-')}`,
    name: `${role} User`,
    username: role.toLowerCase(),
    email: `${role.toLowerCase().replace(/\s+/g, '')}@firm.in`,
    role,
    active: true,
    allowedClientCodes: [],
    lastLoginAt: '',
    suiteAccess: {
      gst: true,
      incometax: true,
      tds: true,
      utilities: true,
      accounting: true,
      banking: true,
      audit: true,
      payroll: true,
    },
    suitePermissions: {
      tds: getDefaultFeaturePermissionsForRole(role),
      incometax: getDefaultFeaturePermissionsForRole(role),
      gst: getDefaultFeaturePermissionsForRole(role),
    },
    ...overrides,
  };
}

function run() {
  console.log('=== Running FVU 10,000+ / LDC / Unified Challan & Portal Upgrade Tests ===');

  // -------------------------------------------------------------------------
  // 1. PART 1: SCALE PARSING (<1,000 | 1,001-5,000 | 5,001-10,000 | >10,000)
  // -------------------------------------------------------------------------
  for (const count of [250, 1500, 5500, 10500]) {
    const rawText = buildSyntheticNsdlTxt(count, {
      includeMultiTierRates: true,
      includePaiseRounding: count === 250,
      includeBadPanAtLast: count === 10500,
    });
    const parsed = parseAndValidateNsdlTxt(rawText, `26Q_${count}.txt`, '2026-27', 'fy');
    const dd = parsed.parsedDeductees || [];

    assert.equal(dd.length, count, `Expected exact ${count} deductee rows`);
    assert.equal(parsed.reconciliationSummary?.totalSourceDeductees, count);
    assert.equal(parsed.reconciliationSummary?.importedDeductees, count);
    assert.equal(parsed.reconciliationSummary?.displayedDeductees, count);
    assert.equal(parsed.reconciliationSummary?.rejectedCount, 0);
    assert.equal(parsed.reconciliationSummary?.sourceMatchesImported, true);
    assert.equal(parsed.rawText, rawText, 'Original rawText must be preserved verbatim');
    assert.equal(
      parsed.reconciliationSummary?.sourcePreservedChecksum,
      parsed.rawChecksumSha256,
      'Source checksum parity must match'
    );

    const first = dd[0];
    const mid = dd[Math.floor(count / 2) - 1];
    const last = dd[count - 1];
    assert.equal(first.srNo, 1);
    assert.equal(first.name, 'VENDOR ENTITY 00001');
    assert.equal(first.challanSrNo, 1);
    assert.equal(mid.srNo, Math.floor(count / 2));
    assert.equal(mid.name, `VENDOR ENTITY ${String(Math.floor(count / 2)).padStart(5, '0')}`);
    assert.equal(last.srNo, count);
    assert.equal(last.name, `VENDOR ENTITY ${String(count).padStart(5, '0')}`);
    assert.equal(last.challanSrNo, 2);

    if (count === 10500) {
      assert.equal(last.pan, 'INVALIDPAN');
      assert.ok(
        (parsed.sourceDiscrepancies || []).some((d) => d.field === 'Deductee PAN' && d.sourceValue === 'INVALIDPAN'),
        'Genuine source discrepancy (INVALIDPAN) must be captured in sourceDiscrepancies'
      );
    }
  }
  console.log('✓ Scale parity & exact preservation verified for 250, 1,500, 5,500, and 10,500 deductee FVU/TXT files');

  const raw250Clean = buildSyntheticNsdlTxt(250, {
    includeMultiTierRates: true,
    includePaiseRounding: true,
    includeLdcMissingAndExplicit: false,
  });
  const parsed250Clean = parseAndValidateNsdlTxt(raw250Clean, '26Q_CLEAN_250.txt', '2026-27', 'fy');
  parsed250Clean.code = 'C001';

  const stClean: AppState = {
    ...blankState(),
    fvuRecords: [parsed250Clean],
  };
  const recon250 = analyzeTdsWorkspace(stClean, { fy: '2026-27' });
  assert.equal(recon250.deducteeRows.length, 250, 'All 250 deductees appear in Deductee Breakup');
  assert.equal(
    recon250.totals.shortDeductionCount,
    0,
    `Expected 0 false Short Deduction flags on valid multi-tier rates & paise rounding, got ${recon250.totals.shortDeductionCount}`
  );
  assert.equal(
    recon250.totals.duplicateCount,
    0,
    'Rows across distinct challans must not be false-flagged as duplicate'
  );

  // Batch with explicit LDC + missing source LDC (no fabrication)
  const raw250Ldc = buildSyntheticNsdlTxt(250, {
    includeMultiTierRates: true,
    includePaiseRounding: true,
    includeLdcMissingAndExplicit: true,
  });
  const parsed250 = parseAndValidateNsdlTxt(raw250Ldc, '26Q_LDC_250.txt', '2026-27', 'fy');
  parsed250.code = 'C001';
  const st1: AppState = {
    ...blankState(),
    fvuRecords: [parsed250],
  };

  const manualFiling = mkRec({
    code: 'C001',
    fy: '2026-27',
    q: 'Q1',
    form: '140 (26Q)',
    status: 'Filed',
  });
  manualFiling.challans = [
    {
      id: 'c-lz-1',
      section: '194C',
      bsr: '0510002',
      date: '2026-06-07',
      challanNo: '123',
      tdsAmt: '100',
      total: '100',
    },
  ];
  const stWithLeadingZeroChallan: AppState = {
    ...st1,
    records: [manualFiling],
  };
  const reconLz = analyzeTdsWorkspace(stWithLeadingZeroChallan, { fy: '2026-27' });
  assert.ok(reconLz.totals.totalChallanDeposited > 0);

  const raw10500 = buildSyntheticNsdlTxt(10500, { includeMultiTierRates: true });
  const parsed10500 = parseAndValidateNsdlTxt(raw10500, '26Q_10500.txt', '2026-27', 'fy');
  const st10500: AppState = {
    ...blankState(),
    fvuRecords: [parsed10500],
  };
  const t0 = Date.now();
  const recon10500 = analyzeTdsWorkspace(st10500, { fy: '2026-27' });
  const elapsedMs = Date.now() - t0;
  assert.equal(recon10500.deducteeRows.length, 10500, 'All 10,500 rows analyzed cleanly');
  assert.ok(elapsedMs < 5000, `Expected 10,500-row reconciliation <5000ms, took ${elapsedMs}ms`);

  const compactJson = buildCompactLocalCachePayload(st10500);
  assert.ok(compactJson.length < 4_500_000, 'Compact localStorage cache payload must safely reduce size for >1,000 rows');
  assert.equal(st10500.fvuRecords?.[0]?.parsedDeductees?.length, 10500, 'Full in-memory state keeps all 10,500 rows intact');
  console.log(`✓ 10,500-row reconciliation completed in ${elapsedMs}ms; compact cache = ${(compactJson.length / 1024).toFixed(1)} KB`);

  // -------------------------------------------------------------------------
  // 2. PART 2: LOWER DEDUCTION CERTIFICATE (LDC) MODULE
  // -------------------------------------------------------------------------
  const unlinkedRows = extractUnlinkedLdcRowsFromFvu([parsed250]);
  assert.equal(unlinkedRows.length, 1, 'Row 2 with reasonCode A and blank cert must appear as unlinked');
  assert.equal(unlinkedRows[0].ldcStatus, 'Not available in source');
  assert.equal(unlinkedRows[0].certNo, 'Not available in source');

  const row2Raw = parsed250.parsedDeductees![1];
  assert.ok(!row2Raw.certNo, 'Blank certNo must remain absent/empty (never fabricated)');
  assert.equal(row2Raw.ldcStatus, 'Not available in source');

  const candidates = extractExplicitLdcCandidatesFromFvu(parsed250);
  assert.equal(candidates.length, 1, 'Only row 1 with explicit 197CERT001 is extracted as candidate');
  assert.equal(candidates[0].certificateNo, '197CERT001');

  const baseCert: LdcCertificateRecord = {
    id: 'ldc-1',
    code: parsed250.code || 'C001',
    fy: '2026-27',
    quarter: 'ALL',
    deductorTan: parsed250.tan,
    deductorName: parsed250.parsedBatch?.deductorName || 'ACME INFRA PVT LTD',
    deducteeName: row2Raw.name,
    deducteePan: row2Raw.pan,
    certificateNo: '197LINK999',
    certificateType: 'Sec 197 (Lower)',
    issuingAuthority: 'ITO (TDS)',
    applicableSection: '194C',
    applicableSection2025: '394C',
    issueDate: '2026-04-01',
    validFrom: '2026-04-01',
    validTo: '2027-03-31',
    approvedRate: 0.5,
    isNilRate: false,
    hasLimit: true,
    amountLimit: 200000,
    amountUtilised: 0,
    remainingLimit: 200000,
    verificationStatus: 'Pending Verification',
    sourceType: 'Manual Entry',
    createdBy: 'Admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  assert.equal(
    validateLdcApplication(baseCert, {
      deducteePan: row2Raw.pan,
      paymentDate: '2026-05-15',
      section: '194C',
      transactionAmount: 50000,
      today: '2026-06-01',
    }).valid,
    false,
    'Unverified certificate must be blocked'
  );

  assert.equal(
    validateLdcApplication(
      { ...baseCert, verificationStatus: 'Verified', validTo: '2026-04-30' },
      {
        deducteePan: row2Raw.pan,
        paymentDate: '2026-05-15',
        section: '194C',
        transactionAmount: 50000,
        today: '2026-06-01',
      }
    ).valid,
    false,
    'Expired certificate must be blocked'
  );

  assert.equal(
    validateLdcApplication(
      { ...baseCert, verificationStatus: 'Verified', amountLimit: 40000 },
      {
        deducteePan: row2Raw.pan,
        paymentDate: '2026-05-15',
        section: '194C',
        transactionAmount: 50000,
        today: '2026-06-01',
      }
    ).valid,
    false,
    'Limit-exceeded transaction must be blocked'
  );

  const verifiedCert: LdcCertificateRecord = { ...baseCert, verificationStatus: 'Verified' };
  assert.equal(
    validateLdcApplication(verifiedCert, {
      deducteePan: 'ZZZZZ9999Z',
      paymentDate: '2026-05-15',
      section: '194C',
      transactionAmount: 50000,
      today: '2026-06-01',
    }).valid,
    false
  );
  assert.equal(
    validateLdcApplication(verifiedCert, {
      deducteePan: row2Raw.pan,
      paymentDate: '2026-05-15',
      section: '194J',
      transactionAmount: 50000,
      today: '2026-06-01',
    }).valid,
    false
  );
  assert.equal(
    validateLdcApplication(verifiedCert, {
      deducteePan: row2Raw.pan,
      paymentDate: '2026-05-15',
      section: '394C',
      transactionAmount: 50000,
      today: '2026-06-01',
    }).valid,
    true,
    'Dual-act equivalent section 394C must match 194C certificate'
  );

  let ldcState: AppState = {
    ...st1,
    ldcCertificates: [verifiedCert],
  };
  const linkRes = linkLdcToFvuRow(ldcState, {
    fvuId: parsed250.id,
    srNo: row2Raw.srNo,
    lineNo: row2Raw.lineNo,
    pan: row2Raw.pan,
    certId: verifiedCert.id,
    actor: 'Admin User',
  });
  assert.equal(linkRes.error, undefined);
  ldcState = linkRes.nextState;
  assert.equal(ldcState.fvuRecords?.[0]?.rawText, raw250Ldc, 'Linking LDC must not overwrite original rawText');
  assert.equal(ldcState.fvuRecords?.[0]?.parsedDeductees?.[1]?.ldcStatus, 'Linked Certificate');
  assert.equal(ldcState.ldcCertificates![0].amountUtilised, 10035.4);
  assert.equal(ldcState.ldcCertificates![0].remainingLimit, 189964.6);

  const reportTypes: LdcReportType[] = [
    'ldc_register',
    'deductee_ldc',
    'cert_utilisation',
    'expiry_alerts',
    'lower_nil_summary',
  ];
  for (const rt of reportTypes) {
    const rows = buildLdcReportRows(rt, recalculateLdcUtilisation(ldcState.ldcCertificates || [], ldcState), ldcState);
    assert.ok(Array.isArray(rows));
    const wb = buildLdcExcelWorkbook(rt, ldcState.ldcCertificates || [], ldcState);
    assert.ok(wb.SheetNames.length === 1);
    const pdf = buildLdcPdfDocument(rt, ldcState.ldcCertificates || [], ldcState);
    assert.ok(pdf.getNumberOfPages() >= 1);
  }
  console.log('✓ LDC verification, non-fabrication, validation guard, manual linking, and 5 Excel/PDF reports verified');

  // -------------------------------------------------------------------------
  // 3. PART 3, 4 & 5: SHARED CHALLAN + OFFICIAL PORTAL PAYMENT + RBAC
  // -------------------------------------------------------------------------
  const adminUser = makeUser('Admin');
  const staffUser = makeUser('Staff');
  const managerUser = makeUser('Manager');

  assert.equal(hasSuiteFeaturePermission(staffUser, 'tds', 'prepareChallan'), false);
  assert.equal(hasSuiteFeaturePermission(staffUser, 'tds', 'authorizePayment'), false);
  assert.equal(hasSuiteFeaturePermission(staffUser, 'tds', 'manageLdcCertificates'), false);
  assert.equal(hasSuiteFeaturePermission(managerUser, 'tds', 'prepareChallan'), true);
  assert.equal(hasSuiteFeaturePermission(managerUser, 'tds', 'reviewChallan'), true);
  assert.equal(hasSuiteFeaturePermission(managerUser, 'tds', 'authorizePayment'), false);
  assert.equal(hasSuiteFeaturePermission(adminUser, 'tds', 'authorizePayment'), true);

  assert.equal(validateOfficialPortalUrl('http://insecure.gov.in').ok, false);
  assert.equal(validateOfficialPortalUrl('javascript:alert(1)').ok, false);
  assert.equal(validateOfficialPortalUrl('https://eportal.incometax.gov.in/iec/foservices/#/e-pay-tax-prelogin?password=123').ok, false);
  assert.equal(validateOfficialPortalUrl('https://eportal.incometax.gov.in/iec/foservices/#/e-pay-tax-prelogin').ok, true);

  const staffUrlRes = updateOfficialPortalConfigs(blankState(), staffUser, [
    { key: 'it_epay_tax', url: 'https://eportal.incometax.gov.in/' },
  ]);
  assert.ok(staffUrlRes.error, 'Staff must be blocked from updating Admin Official Portal URLs');
  const mgrUrlRes = updateOfficialPortalConfigs(blankState(), managerUser, [
    { key: 'it_epay_tax', url: 'https://eportal.incometax.gov.in/' },
  ]);
  assert.ok(mgrUrlRes.error, 'Manager must be blocked from updating Admin Official Portal URLs');

  const secretDraftCheck = validateUnifiedChallanDraft({
    code: 'C001',
    module: 'Income Tax (Challan 280)',
    pan: 'AAAAA1234A',
    majorHead: '0021',
    minorHead: '300',
    taxAmount: 10000,
    password: 'secret',
  } as any);
  assert.equal(secretDraftCheck.valid, false, 'Challan engine must strictly reject any credential/password field');

  let chState: AppState = {
    ...blankState(),
    clients: [
      {
        clientId: 'CL001',
        code: 'C001',
        name: 'ACME INFRA PVT LTD',
        tradeName: 'ACME INFRA',
        pan: 'AABCA1111B',
        tan: 'MUMB12345E',
        gstin: '27AABCA1111B1Z5',
        constitution: 'Private Limited Company',
        address: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400001',
        contactPerson: 'Ramesh',
        mobile: '9820000001',
        email: 'accounts@acme.in',
        dateOfIncorporation: '2018-04-01',
        category: 'Corporate',
        active: true,
        suitesActive: { gst: true, incometax: true, tds: true },
        createdAt: todayISO(),
        updatedAt: todayISO(),
      },
    ],
  };

  const deniedPrep = prepareOrUpdateUnifiedChallan(chState, staffUser, {
    code: 'C001',
    clientName: 'ACME INFRA PVT LTD',
    module: 'Income Tax (Challan 280)',
    fy: '2026-27',
    ay: '2027-28',
    pan: 'AABCA1111B',
    majorHead: '0021',
    minorHead: '300',
    paymentType: '300 — Self-Assessment Tax',
    taxAmount: 50000,
    surcharge: 0,
    cess: 2000,
    interest: 500,
    fee234eOrLateFee: 0,
    penalty: 0,
    otherAmount: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    status: 'Prepared',
    paymentMode: 'e-Pay Tax Portal',
  });
  assert.ok(deniedPrep.error, 'Least-privilege Staff without prepareChallan must be blocked');

  const prep280 = prepareOrUpdateUnifiedChallan(chState, managerUser, {
    code: 'C001',
    clientName: 'ACME INFRA PVT LTD',
    module: 'Income Tax (Challan 280)',
    fy: '2026-27',
    ay: '2027-28',
    pan: 'AABCA1111B',
    majorHead: '0021',
    minorHead: '300',
    paymentType: '300 — Self-Assessment Tax',
    taxAmount: 50000,
    surcharge: 0,
    cess: 2000,
    interest: 500,
    fee234eOrLateFee: 0,
    penalty: 0,
    otherAmount: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    status: 'Prepared',
    paymentMode: 'e-Pay Tax Portal',
  });
  assert.equal(prep280.error, undefined);
  chState = prep280.nextState;
  const ch280Id = prep280.challan!.id;

  const rev280 = reviewUnifiedChallan(chState, managerUser, ch280Id);
  assert.equal(rev280.error, undefined);
  chState = rev280.nextState;

  const unauthInit = initiateOfficialPortalPayment(chState, managerUser, ch280Id);
  assert.ok(unauthInit.error, 'Manager without authorizePayment must be blocked from initiating portal payment');

  const authInit = initiateOfficialPortalPayment(chState, adminUser, ch280Id);
  assert.equal(authInit.error, undefined);
  assert.ok(authInit.portalUrl?.startsWith('https://'));
  chState = authInit.nextState;
  assert.equal(chState.unifiedChallans![0].status, 'Payment Initiated');
  assert.equal(chState.unifiedChallans![0].reconciledToSuite, false);
  assert.equal((chState.itChallans280 || []).length, 0);

  const missingCinRes = recordOfficialPaymentOutcome(chState, adminUser, {
    challanId: ch280Id,
    outcomeStatus: 'Paid – Verified',
    paymentDate: '2026-06-15',
  });
  assert.ok(missingCinRes.error);

  const pendingConfRes = recordOfficialPaymentOutcome(chState, adminUser, {
    challanId: ch280Id,
    outcomeStatus: 'Payment Pending Confirmation',
    paymentDate: '2026-06-15',
  });
  assert.equal(pendingConfRes.error, undefined);
  chState = pendingConfRes.nextState;
  assert.equal((chState.itChallans280 || []).length, 0);

  const verified280Res = recordOfficialPaymentOutcome(chState, adminUser, {
    challanId: ch280Id,
    outcomeStatus: 'Paid – Verified',
    cin: '26061500099988',
    bsrCode: '0510002',
    challanSerialNo: '00987',
    paymentDate: '2026-06-15',
    sourcePortal: 'Income Tax e-Pay Tax (Challan 280)',
    receiptFileName: 'Challan280_26061500099988.pdf',
  });
  assert.equal(verified280Res.error, undefined);
  chState = verified280Res.nextState;
  assert.equal(chState.unifiedChallans![0].status, 'Paid – Verified');
  assert.equal(chState.unifiedChallans![0].reconciledToSuite, true);
  assert.equal((chState.itChallans280 || []).length, 1);
  assert.equal(chState.itChallans280![0].totalAmount, 52500);
  assert.ok(
    (chState.centralDocuments || []).some((d) => d.subfolderCode === '06' && d.fileName === 'Challan280_26061500099988.pdf'),
    'Verified IT 280 receipt must archive to Client Repository Subfolder 06'
  );

  const prep280Dup = prepareOrUpdateUnifiedChallan(chState, adminUser, {
    code: 'C001',
    clientName: 'ACME INFRA PVT LTD',
    module: 'Income Tax (Challan 280)',
    fy: '2026-27',
    ay: '2027-28',
    pan: 'AABCA1111B',
    majorHead: '0021',
    minorHead: '300',
    paymentType: '300 — Self-Assessment Tax',
    taxAmount: 50000,
    surcharge: 0,
    cess: 2000,
    interest: 500,
    fee234eOrLateFee: 0,
    penalty: 0,
    otherAmount: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    status: 'Prepared',
    paymentMode: 'e-Pay Tax Portal',
  });
  chState = prep280Dup.nextState;
  const dupAttempt = recordOfficialPaymentOutcome(chState, adminUser, {
    challanId: prep280Dup.challan!.id,
    outcomeStatus: 'Paid – Verified',
    cin: '26061500099988',
    paymentDate: '2026-06-15',
  });
  assert.ok(dupAttempt.error && dupAttempt.duplicateMatch?.severity === 'blocking');

  const prepGst = prepareOrUpdateUnifiedChallan(chState, adminUser, {
    code: 'C001',
    clientName: 'ACME INFRA PVT LTD',
    module: 'GST (PMT-06)',
    fy: '2026-27',
    ay: '2027-28',
    taxPeriod: 'May 2026',
    gstin: '27AABCA1111B1Z5',
    majorHead: 'GST',
    minorHead: 'Cash Ledger',
    paymentType: 'Monthly GSTR-3B',
    gstReturnType: 'Monthly GSTR-3B',
    taxAmount: 0,
    surcharge: 0,
    cess: 0,
    interest: 500,
    fee234eOrLateFee: 0,
    penalty: 0,
    otherAmount: 0,
    igst: 18000,
    cgst: 9000,
    sgst: 9000,
    status: 'Prepared',
    paymentMode: 'Net Banking',
  });
  assert.equal(prepGst.error, undefined);
  chState = prepGst.nextState;
  const gstId = prepGst.challan!.id;
  chState = initiateOfficialPortalPayment(chState, adminUser, gstId).nextState;
  const verGst = recordOfficialPaymentOutcome(chState, adminUser, {
    challanId: gstId,
    outcomeStatus: 'Paid – Verified',
    cpin: '2606152700012345',
    cin: '26061500112233',
    paymentDate: '2026-06-18',
    receiptFileName: 'PMT06_2606152700012345.pdf',
  });
  assert.equal(verGst.error, undefined);
  chState = verGst.nextState;
  assert.equal((chState.gstChallans || []).length, 1);
  assert.equal(chState.gstChallans![0].totalAmount, 36500);
  assert.equal(chState.gstLedgers![0].cashIgst, 18000);
  assert.equal(chState.gstLedgers![0].cashCgst, 9000);
  assert.equal(chState.gstLedgers![0].cashSgst, 9000);
  assert.ok(
    (chState.centralDocuments || []).some((d) => d.subfolderCode === '05' && d.fileName === 'PMT06_2606152700012345.pdf')
  );

  const prepTds = prepareOrUpdateUnifiedChallan(chState, adminUser, {
    code: 'C001',
    clientName: 'ACME INFRA PVT LTD',
    module: 'TDS / TCS (Challan 281)',
    fy: '2026-27',
    ay: '2027-28',
    quarter: 'Q1',
    tan: 'MUMB12345E',
    majorHead: '0021',
    minorHead: '200',
    paymentType: 'Regular TDS/TCS',
    section: '194J',
    taxAmount: 25000,
    surcharge: 0,
    cess: 0,
    interest: 375,
    fee234eOrLateFee: 0,
    penalty: 0,
    otherAmount: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    status: 'Prepared',
    paymentMode: 'e-Pay Tax Portal',
  });
  assert.equal(prepTds.error, undefined);
  chState = prepTds.nextState;
  const tdsId = prepTds.challan!.id;
  chState = initiateOfficialPortalPayment(chState, adminUser, tdsId).nextState;
  const verTds = recordOfficialPaymentOutcome(chState, adminUser, {
    challanId: tdsId,
    outcomeStatus: 'Paid – Verified',
    cin: '26062000445566',
    bsrCode: '0510002',
    challanSerialNo: '00555',
    paymentDate: '2026-06-20',
    receiptFileName: 'Challan281_26062000445566.pdf',
  });
  assert.equal(verTds.error, undefined);
  chState = verTds.nextState;
  assert.equal(chState.records.length, 1);
  assert.equal(chState.records[0].challans!.length, 1);
  assert.equal(chState.records[0].challans![0].challanNo, '00555');
  assert.ok(
    (chState.centralDocuments || []).some((d) => d.subfolderCode === '07' && d.fileName === 'Challan281_26062000445566.pdf')
  );
  assert.ok((chState.challanAuditLogs || []).length >= 6);

  const bsrDup = detectDuplicateChallanPayment(
    {
      code: 'C001',
      module: 'TDS / TCS (Challan 281)',
      bsrCode: '510002',
      challanSerialNo: '555',
      paymentDate: '2026-06-20',
      totalAmount: 25375,
    },
    chState.unifiedChallans || []
  );
  assert.ok(bsrDup && bsrDup.severity === 'blocking');

  console.log('✓ Integrated Challan (IT 280, TDS 281, GST PMT-06), official portal handoff, CIN/CPIN verification, vaulting, duplicate checks & RBAC verified');
  console.log('=== ALL FVU / LDC / CHALLAN UPGRADE TESTS PASSED ===');
}

run();
