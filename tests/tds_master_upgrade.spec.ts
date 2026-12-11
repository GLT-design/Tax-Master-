import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { blankState, uid } from '../src/utils/tds';
import {
  buildLdcPdfDocument,
  buildLdcReportRows,
  buildLdcUtilisationChartData,
} from '../src/utils/ldcEngine';
import {
  DEFAULT_STATUTORY_FORM_SCHEMAS,
  classifyFormCodeForPeriod,
  detectMarchApril2026TransitionRule,
  resolveStatutoryPeriodInfo,
} from '../src/utils/tdsStatutoryMaster';
import {
  reconcileCertificateAgainstSystem,
  validateCertificatePeriodLock,
} from '../src/utils/tdsCertificateEngine';
import { processConsolidatedUploadFile } from '../src/utils/tracesConsolidatedEngine';
import {
  processJustificationUploadFile,
  updateJustificationDefaultStage,
} from '../src/utils/justificationReportEngine';
import {
  buildMasterReconTransferBatch,
  buildMasterTaxReconciliationRun,
  approveAndPostTransferBatch,
} from '../src/utils/masterTaxReconciliationEngine';
import {
  classifyDocumentCategoryAdaptive,
  parseForm168Adaptive,
} from '../src/utils/documentProfileParsers';
import {
  createFullSuiteAccess,
  getDefaultFeaturePermissionsForRole,
  hasSuiteFeaturePermission,
} from '../src/utils/accessGovernanceEngine';
import { mergeClientsNonDestructive } from '../src/utils/databaseIntegrity';
import { extractZipArchiveSecurely } from '../src/utils/zipCryptoReader';
import type { LdcCertificateRecord, TdsCertificateRecord } from '../src/types';

// Local CRC32 + PKWARE ZipCrypto builder for testing volatile encrypted-ZIP decryption
const CRC_TBL = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TBL[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipCryptoArchive(entryName: string, plaintext: Uint8Array, password: string): Uint8Array {
  const keys = [0x12345678, 0x23456789, 0x34567890];
  const upd = (b: number) => {
    keys[0] = (CRC_TBL[(keys[0] ^ b) & 0xff] ^ (keys[0] >>> 8)) >>> 0;
    keys[1] = (keys[1] + (keys[0] & 0xff)) >>> 0;
    keys[1] = (Math.imul(keys[1], 134775813) + 1) >>> 0;
    keys[2] = (CRC_TBL[(keys[2] ^ (keys[1] >>> 24)) & 0xff] ^ (keys[2] >>> 8)) >>> 0;
  };
  const keyByte = () => {
    const tmp = (keys[2] | 2) >>> 0;
    return (Math.imul(tmp, tmp ^ 1) >>> 8) & 0xff;
  };
  for (const ch of new TextEncoder().encode(password)) upd(ch);

  const fileCrc = crc32(plaintext);
  const headerPlain = new Uint8Array(12);
  headerPlain[11] = (fileCrc >>> 24) & 0xff;

  const encrypted = new Uint8Array(12 + plaintext.length);
  for (let i = 0; i < 12; i++) {
    const p = headerPlain[i];
    const c = p ^ keyByte();
    upd(p);
    encrypted[i] = c;
  }
  for (let i = 0; i < plaintext.length; i++) {
    const p = plaintext[i];
    const c = p ^ keyByte();
    upd(p);
    encrypted[12 + i] = c;
  }

  const nameBytes = new TextEncoder().encode(entryName);
  const lh = new Uint8Array(30 + nameBytes.length);
  const lhView = new DataView(lh.buffer);
  lhView.setUint32(0, 0x04034b50, true);
  lhView.setUint16(4, 20, true);
  lhView.setUint16(6, 0x0001, true); // encrypted flag
  lhView.setUint16(8, 0, true); // store
  lhView.setUint32(14, fileCrc, true);
  lhView.setUint32(18, encrypted.length, true);
  lhView.setUint32(22, plaintext.length, true);
  lhView.setUint16(26, nameBytes.length, true);
  lh.set(nameBytes, 30);

  const cdOffset = lh.length + encrypted.length;
  const cd = new Uint8Array(46 + nameBytes.length);
  const cdView = new DataView(cd.buffer);
  cdView.setUint32(0, 0x02014b50, true);
  cdView.setUint16(4, 20, true);
  cdView.setUint16(6, 20, true);
  cdView.setUint16(8, 0x0001, true);
  cdView.setUint16(10, 0, true);
  cdView.setUint32(16, fileCrc, true);
  cdView.setUint32(20, encrypted.length, true);
  cdView.setUint32(24, plaintext.length, true);
  cdView.setUint16(28, nameBytes.length, true);
  cdView.setUint32(42, 0, true);
  cd.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, 1, true);
  eocdView.setUint16(10, 1, true);
  eocdView.setUint32(12, cd.length, true);
  eocdView.setUint32(16, cdOffset, true);

  const out = new Uint8Array(lh.length + encrypted.length + cd.length + eocd.length);
  out.set(lh, 0);
  out.set(encrypted, lh.length);
  out.set(cd, lh.length + encrypted.length);
  out.set(eocd, lh.length + encrypted.length + cd.length);
  return out;
}

async function runTests() {
  console.log('=== Running TAXMASTER PRO 13-Part Statutory TDS/TCS Master Upgrade Tests ===');

  // TEST A: Act Period Segregation, Form Classification, Schema Honesty & Transition Rule
  const p1961 = resolveStatutoryPeriodInfo('2025-26', 'fy');
  assert.equal(p1961.governingAct, 'ACT_1961');
  assert.equal(p1961.ayLabel, '2026-27');

  const p2025 = resolveStatutoryPeriodInfo('2026-27', 'ty');
  assert.equal(p2025.governingAct, 'ACT_2025');
  assert.equal(p2025.taxYearLabel, '2026-27');

  assert.equal(classifyFormCodeForPeriod('24Q', '2025-26'), '24Q');
  assert.equal(classifyFormCodeForPeriod('24Q', '2026-27'), '138');
  assert.equal(classifyFormCodeForPeriod('26Q', '2026-27'), '140');
  assert.equal(classifyFormCodeForPeriod('27Q', '2026-27'), '144');
  assert.equal(classifyFormCodeForPeriod('27EQ', '2026-27'), '143');
  assert.equal(classifyFormCodeForPeriod('26QB', '2026-27'), '141');
  assert.equal(classifyFormCodeForPeriod('VDA', '2026-27'), '142');

  const act2025Schemas = DEFAULT_STATUTORY_FORM_SCHEMAS.filter((s) => s.governingAct === 'ACT_2025');
  assert.ok(act2025Schemas.length >= 6);
  assert.ok(
    act2025Schemas.every((s) => s.officialDepartmentSpecAvailable === false),
    'Unpublished TY 2026-27 Protean/TRACES binary specs must honestly flag officialDepartmentSpecAvailable: false'
  );

  const straddle = detectMarchApril2026TransitionRule({
    creditDate: '2026-03-31',
    paymentDate: '2026-04-07',
  });
  assert.equal(straddle.boundaryStatus, 'March-April 2026 Transition Flag');
  assert.equal(straddle.governingAct, 'ACT_1961');
  assert.equal(straddle.requiresProfessionalReview, true);
  console.log('✓ Test A passed: Dual-Act period segregation, forms 138–144 vs 24Q–27EQ, schema honesty & transition check');

  // TEST B: LDC PDF Register, Utilization Chart & Certificates 130–133 + Form 141 Lock
  const state = blankState();
  state.clients = [
    {
      id: 'c1',
      code: 'CL001',
      name: 'Apex Manufacturing Pvt Ltd',
      pan: 'AAACA1234A',
      tan: 'MUMA12345B',
      status: 'Active',
      constitution: 'Company',
      fy: '2026-27',
    } as any,
  ];
  state.deductors = [
    {
      id: 'd1',
      code: 'CL001',
      name: 'Apex Manufacturing Pvt Ltd',
      tan: 'MUMA12345B',
      pan: 'AAACA1234A',
      fy: '2026-27',
    } as any,
  ];

  const sampleLdc: LdcCertificateRecord = {
    id: 'ldc-1',
    code: 'CL001',
    deductorTan: 'MUMA12345B',
    deductorName: 'Apex Manufacturing Pvt Ltd',
    deducteePan: 'BBBBB1111C',
    deducteeName: 'Zenith Logistics LLP',
    certificateNo: '197026270001234',
    certificateType: 'Cl. 395 IT Act 2025',
    issuingAuthority: 'AO (TDS)',
    applicableSection: '194C',
    applicableSection2025: '393(1)(c)',
    issueDate: '2026-04-10',
    validFrom: '2026-04-01',
    validTo: '2027-03-31',
    approvedRate: 0.5,
    hasLimit: true,
    amountLimit: 1000000,
    amountUtilised: 820000,
    remainingLimit: 180000,
    fy: '2026-27',
    quarter: 'Q1',
    verificationStatus: 'Verified',
    sourceType: 'Manual Entry',
    utilisationHistory: [],
    createdBy: 'CA Admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.records = [
    {
      id: 'fil-ldc-1',
      code: 'CL001',
      fy: '2026-27',
      q: 'Q1',
      form: '140 (26Q)',
      due: '2026-07-31',
      dueCustom: false,
      status: 'Filed',
      prep: '2026-07-20',
      filed: '2026-07-22',
      ack: 'ACK991',
      remarks: '',
      notes: '',
      x: {},
      deductees: [
        {
          id: 'ded-ldc-1',
          pan: 'BBBBB1111C',
          name: 'Zenith Logistics LLP',
          section: '194C',
          paymentDate: '2026-05-15',
          amountPaid: '820000',
          rate: '0.5',
          lowerDeductionCert: 'Yes',
          certNo: '197026270001234',
          tdsDeducted: '4100',
          deductionDate: '2026-05-15',
        },
      ],
    },
  ];

  const chartPts = buildLdcUtilisationChartData([sampleLdc], state);
  assert.equal(chartPts.length, 1);
  assert.equal(chartPts[0].utilisationPct, 82);
  assert.equal(chartPts[0].cappedChartPct, 82);

  const ldcRows = buildLdcReportRows('ldc_register', [sampleLdc], state);
  assert.equal(ldcRows.length, 1);
  assert.equal(ldcRows[0]['Utilisation (%)'], 82);
  const ldcPdf = buildLdcPdfDocument('ldc_register', [sampleLdc], state);
  assert.ok(ldcPdf.getNumberOfPages() >= 1);

  assert.equal(validateCertificatePeriodLock('Form 130', '2025-26').valid, false);
  assert.equal(validateCertificatePeriodLock('Form 16A', '2026-27').valid, false);
  assert.equal(validateCertificatePeriodLock('Form 132', '2026-27', '140').valid, false);
  assert.equal(validateCertificatePeriodLock('Form 132', '2026-27', '141').valid, true);

  state.form141Schedules = [
    {
      id: 'f141-1',
      code: 'CL001',
      taxYear: '2026-27',
      challanCumStatementRef: 'F141-2026-0091',
      scheduleCode: 'Schedule II (Rent 194-IB/393)',
      sectionCode: '393(1)',
      deductorTanOrPan: 'AAACA1234A',
      deducteeName: 'Priya Sharma',
      deducteePan: 'CCCCP2222D',
      transactionNature: 'Rent of residential property exceeding Rs 50,000/month',
      paymentDate: '2026-06-15',
      grossAmount: 600000,
      tdsAmount: 12000,
      linkedForm132CertNo: 'F132-001',
      status: 'Filed',
    },
  ];
  const cert132: TdsCertificateRecord = {
    id: 'cert-132',
    code: 'CL001',
    fy: '2026-27',
    q: 'Q1',
    certType: 'Form 132',
    deducteePan: 'CCCCP2222D',
    deducteeName: 'Priya Sharma',
    sectionCode: '393-194IB',
    amountPaid: 600000,
    tdsAmount: 12000,
    certificateNo: 'F132-88441',
    issueDate: '2026-07-05',
    status: 'Generated',
    remarks: '',
    governingAct: 'ACT_2025',
    linkedReturnForm: '141',
    linkedForm141Ref: 'F141-2026-0091',
  };
  assert.equal(reconcileCertificateAgainstSystem(cert132, state).status, 'Matched');
  console.log('✓ Test B passed: LDC chart & PDF register + Forms 130–133 period locks & Form 132<->141 exclusivity');

  // TEST C: Encrypted ZIP Decryption (Volatile Memory Only) + 10,500+ Conso Deductee Parsing
  const lines: string[] = [
    'FH^NS1^1^20260715^1^D^MUMA12345B^1^Apex Manufacturing Pvt Ltd',
    'BH^1^1^26Q^1^MUMA12345B^AAACA1234A^2026-27^Q1^140^1050000^105000',
    'CD^1^1^105000^0^0^105000^0510002^2026-07-07^00412^200',
  ];
  for (let i = 1; i <= 10500; i++) {
    const pan = `PANA${String(i).padStart(4, '0')}Z`;
    lines.push(`DD^1^1^${i}^4^${pan}^Deductee ${i}^194C^2026-06-15^1000^1.00^10^10^^`);
  }
  const consoPlain = lines.join('\n');
  const consoZipBytes = buildZipCryptoArchive('MUMA12345B_Q1_140.txt', new TextEncoder().encode(consoPlain), 'TRACES#2026');

  const noPw = await processConsolidatedUploadFile({
    bytes: consoZipBytes,
    fileName: 'conso_q1.zip',
    defaultClientCode: 'CL001',
    defaultFy: '2026-27',
    actor: 'CA Admin',
    state,
  });
  assert.equal(noPw.ok, false);
  assert.equal(noPw.needsPassword, true);

  const wrongPw = await processConsolidatedUploadFile({
    bytes: consoZipBytes,
    fileName: 'conso_q1.zip',
    volatilePassword: 'WRONG_PASSWORD',
    defaultClientCode: 'CL001',
    defaultFy: '2026-27',
    actor: 'CA Admin',
    state,
  });
  assert.equal(wrongPw.ok, false);

  const okConso = await processConsolidatedUploadFile({
    bytes: consoZipBytes,
    fileName: 'conso_q1.zip',
    volatilePassword: 'TRACES#2026',
    defaultClientCode: 'CL001',
    defaultFy: '2026-27',
    actor: 'CA Admin',
    state,
  });
  assert.equal(okConso.ok, true);
  assert.ok(okConso.record);
  assert.equal(okConso.record.sourceArchiveEncrypted, true);
  assert.equal(okConso.record.deductees.length, 10500);
  assert.equal(okConso.record.summary.deducteeCount, 10500);
  assert.equal(JSON.stringify(okConso.record).includes('TRACES#2026'), false, 'Password MUST NEVER be stored anywhere');
  console.log('✓ Test C passed: Volatile ZipCrypto decryption + zero password persistence + 10,500 deductee Conso scale');

  // TEST D: Justification Defaults (Non-Fabrication) & 9-Stage Resolution Gate
  const justCsv = [
    'PAN,Deductee Name,Default Category,Section,Transaction Date,Due Date,Deposit Date,Amount Paid,Dept Short Deduction,Dept Interest,Dept Late Fee',
    'DDDDD3333E,Delta Consultants,Short Deduction,194J,2026-05-10,2026-06-07,2026-07-07,100000,2000,,200',
  ].join('\n');
  const justRes = await processJustificationUploadFile({
    bytes: new TextEncoder().encode(justCsv),
    fileName: 'JUST_MUMA12345B_Q1_2026-27.csv',
    defaultClientCode: 'CL001',
    defaultFy: '2026-27',
    actor: 'CA Admin',
    state,
  });
  assert.equal(justRes.ok, true);
  assert.ok(justRes.record);
  const firstDef = justRes.record.defaults[0];
  assert.equal(firstDef.departmentalInterest, null, 'Missing departmental interest must remain null, not fabricated as 0');
  assert.ok((firstDef.recalculatedInterest || 0) > 0, 'Independent recalculation computes interest cleanly');

  const blockedGate = updateJustificationDefaultStage({
    record: justRes.record,
    defaultId: firstDef.id,
    nextStage: 'Resolved',
    actor: 'CA Admin',
  });
  assert.equal(blockedGate.ok, false, 'Cannot mark Resolved without Evidence Ref or Verification Note');

  const passedGate = updateJustificationDefaultStage({
    record: justRes.record,
    defaultId: firstDef.id,
    nextStage: 'Resolved',
    evidenceRef: 'CIN 0510002-07072026-00412',
    verificationNote: 'Short deduction & interest paid via C-Correction',
    actor: 'CA Admin',
  });
  assert.equal(passedGate.ok, true);
  assert.equal(passedGate.updated?.rectificationStatus, 'Verified & Resolved');
  console.log('✓ Test D passed: Justification non-fabrication + independent recalculation + evidence-gated resolution');

  // TEST E: Form 168 Document Intel + Master Tax Recon (AIS/TIS anti-double-count, name-similarity rejection, controlled transfer)
  const f168Text = [
    'FORM NO. 168 Annual Tax Statement u/s 395 Income-tax Act, 2025',
    'Tax Year: 2026-27',
    'PAN: AAACA1234A',
    'Name of Assessee: Apex Manufacturing Pvt Ltd',
    'Name of Deductor | TAN | Section | Transaction Date | Amount Paid / Credited | Tax Deducted | TDS Deposited',
    'Sunrise Infra Projects Ltd | MUMS99999Z | 393(1) | 2026-06-20 | 500000 | 50000 | 50000',
  ].join('\n');
  const f168Cat = classifyDocumentCategoryAdaptive({ fileName: 'Form168_2026_27.txt', text: f168Text });
  assert.equal(f168Cat.category, 'Form168');
  const f168Parsed = parseForm168Adaptive({ text: f168Text });
  assert.equal(f168Parsed.form168Extract.taxYear, '2026-27');

  // Inject AIS, TIS, Form 26AS (with Name-Similarity-Only case), Form 132/141, Conso, Justification
  state.tdsCertificates = [
    cert132,
    {
      id: 'cert-sim',
      code: 'CL001',
      fy: '2026-27',
      q: 'Q1',
      certType: 'Form 131',
      deducteePan: 'AAACA1234A',
      deducteeName: 'Apex Manufacturing Pvt Ltd',
      deductorName: 'Sunrise Infrastructure Private Limited',
      deductorTan: 'MUMX00000A', // DIFFERENT TAN -> should NOT match by name similarity!
      sectionCode: '393(1)',
      amountPaid: 500000,
      tdsAmount: 50000,
      certificateNo: 'F131-SIM-1',
      issueDate: '2026-07-05',
      status: 'Generated',
      remarks: '',
      governingAct: 'ACT_2025',
    },
  ];
  state.documentIntelligenceRecords = [
    {
      docId: 'doc-ais',
      batchId: 'b1',
      originalFileName: 'AIS_2026_27.json',
      fileExtension: 'json',
      fileFormat: 'JSON',
      fileSizeBytes: 100,
      sha256Hex: 'a1',
      uploadedAt: new Date().toISOString(),
      uploadedBy: 'CA Admin',
      documentCategory: 'AIS',
      categoryConfidence: 'High',
      clientCode: 'CL001',
      clientName: 'Apex Manufacturing Pvt Ltd',
      pan: 'AAACA1234A',
      ay: '2027-28',
      fy: '2026-27',
      panMismatch: false,
      extractionStatus: 'Extracted',
      validationStatus: 'Passed',
      reviewStatus: 'Approved',
      retryCount: 0,
      versionNumber: 1,
      parserVersion: '4.0',
      extractedFinancials: {
        salaryIncome: null,
        housePropertyIncome: null,
        businessIncome: 1200000,
        capitalGainsIncome: null,
        otherSourcesIncome: null,
        interestIncome: null,
        dividendIncome: null,
        grossTotalIncome: 1200000,
        chapterViaDeductions: null,
        taxableIncome: null,
        tdsAmount: 50000,
        tcsAmount: null,
        advanceSelfTax: null,
        totalTaxPaidOrCredit: 50000,
        totalTaxLiability: null,
        bankCreditsTotal: null,
        bankDebitsTotal: null,
      },
      aisExtract: { sftCount: 1, tdsTcsCount: 1, totalReportedGross: 1200000, categories: [] },
      interpretedTransactions: [],
      extractedTables: [],
      validationIssues: [],
      editHistory: [],
    } as any,
    {
      docId: 'doc-tis',
      batchId: 'b1',
      originalFileName: 'TIS_2026_27.json',
      fileExtension: 'json',
      fileFormat: 'JSON',
      fileSizeBytes: 100,
      sha256Hex: 't1',
      uploadedAt: new Date().toISOString(),
      uploadedBy: 'CA Admin',
      documentCategory: 'TIS',
      categoryConfidence: 'High',
      clientCode: 'CL001',
      clientName: 'Apex Manufacturing Pvt Ltd',
      pan: 'AAACA1234A',
      ay: '2027-28',
      fy: '2026-27',
      panMismatch: false,
      extractionStatus: 'Extracted',
      validationStatus: 'Passed',
      reviewStatus: 'Approved',
      retryCount: 0,
      versionNumber: 1,
      parserVersion: '4.0',
      extractedFinancials: {
        salaryIncome: null,
        housePropertyIncome: null,
        businessIncome: 1200000,
        capitalGainsIncome: null,
        otherSourcesIncome: null,
        interestIncome: null,
        dividendIncome: null,
        grossTotalIncome: 1200000,
        chapterViaDeductions: null,
        taxableIncome: null,
        tdsAmount: null,
        tcsAmount: null,
        advanceSelfTax: null,
        totalTaxPaidOrCredit: null,
        totalTaxLiability: null,
        bankCreditsTotal: null,
        bankDebitsTotal: null,
      },
      tisExtract: { derivedTotalIncome: 1200000, processedTotalIncome: 1200000, categories: [] },
      interpretedTransactions: [],
      extractedTables: [],
      validationIssues: [],
      editHistory: [],
    } as any,
    {
      docId: 'doc-26as',
      batchId: 'b1',
      originalFileName: '26AS.txt',
      fileExtension: 'txt',
      fileFormat: 'TXT',
      fileSizeBytes: 100,
      sha256Hex: '26a',
      uploadedAt: new Date().toISOString(),
      uploadedBy: 'CA Admin',
      documentCategory: 'Form26AS',
      categoryConfidence: 'High',
      clientCode: 'CL001',
      clientName: 'Apex Manufacturing Pvt Ltd',
      pan: 'AAACA1234A',
      ay: '2027-28',
      fy: '2026-27',
      panMismatch: false,
      extractionStatus: 'Extracted',
      validationStatus: 'Passed',
      reviewStatus: 'Approved',
      retryCount: 0,
      versionNumber: 1,
      parserVersion: '4.0',
      extractedFinancials: {
        salaryIncome: null,
        housePropertyIncome: null,
        businessIncome: null,
        capitalGainsIncome: null,
        otherSourcesIncome: null,
        interestIncome: null,
        dividendIncome: null,
        grossTotalIncome: null,
        chapterViaDeductions: null,
        taxableIncome: null,
        tdsAmount: 50000,
        tcsAmount: null,
        advanceSelfTax: null,
        totalTaxPaidOrCredit: 50000,
        totalTaxLiability: null,
        bankCreditsTotal: null,
        bankDebitsTotal: null,
      },
      form26AsExtract: {
        assesseeName: 'Apex Manufacturing Pvt Ltd',
        pan: 'AAACA1234A',
        ay: '2027-28',
        fy: '2026-27',
        partARows: [
          {
            id: 'r1',
            deductorName: 'Sunrise Infra Projects Ltd',
            deductorTan: 'MUMS99999Z',
            sectionCode: '393(1)',
            amountPaidCredited: 500000,
            taxDeducted: 50000,
            tdsDeposited: 50000,
            bookingStatus: 'F',
          },
        ],
        partBCollectorRows: [],
        partCChallanRows: [],
        totalTdsGross: 50000,
        totalTdsDeposited: 50000,
        totalAdvanceSelfTax: null,
      },
      interpretedTransactions: [],
      extractedTables: [],
      validationIssues: [],
      editHistory: [],
    } as any,
    {
      docId: 'doc-168',
      batchId: 'b1',
      originalFileName: 'Form168_2026_27.txt',
      fileExtension: 'txt',
      fileFormat: 'TXT',
      fileSizeBytes: 100,
      sha256Hex: '168a',
      uploadedAt: new Date().toISOString(),
      uploadedBy: 'CA Admin',
      documentCategory: 'Form168',
      categoryConfidence: 'High',
      clientCode: 'CL001',
      clientName: 'Apex Manufacturing Pvt Ltd',
      pan: 'AAACA1234A',
      ay: '2027-28',
      fy: '2026-27',
      panMismatch: false,
      extractionStatus: 'Extracted',
      validationStatus: 'Passed',
      reviewStatus: 'Approved',
      retryCount: 0,
      versionNumber: 1,
      parserVersion: '4.0',
      extractedFinancials: f168Parsed.financials,
      form168Extract: { ...f168Parsed.form168Extract, totalTdsDeposited: 50000 },
      interpretedTransactions: [],
      extractedTables: [],
      validationIssues: [],
      editHistory: [],
    } as any,
  ];
  state.tracesConsolidatedFiles = [okConso.record];
  state.justificationReports = [passedGate.updated!];

  const run = buildMasterTaxReconciliationRun(state, {
    clientCode: 'CL001',
    fy: '2026-27',
    actor: 'CA Admin',
  });
  assert.equal(run.tisAisAntiDoubleCountApplied, true);
  const tisLine = run.lines.find((l) => l.comparisonDomain === 'TIS vs AIS Non-Double-Count');
  assert.ok(tisLine);
  assert.equal(tisLine.status, 'Matched');

  const nameOnlyLine = run.lines.find((l) => l.nameSimilarityOnlyWarning);
  assert.ok(nameOnlyLine, 'Name-similarity-only TAN mismatch must be flagged for review, never auto-confirmed');
  assert.equal(nameOnlyLine.status, 'Awaiting Verification');

  const previewBatch = buildMasterReconTransferBatch({
    run,
    sourceDocType: 'Form 168',
    destinationModule: 'Income Tax – Form 168 / AIS / TIS',
    actor: 'CA Admin',
  });
  assert.equal(previewBatch.status, 'Preview Pending Approval');
  state.masterReconTransfers = [previewBatch];

  const postRes = approveAndPostTransferBatch({
    state,
    batchId: previewBatch.id,
    actor: 'CA Admin',
    run,
  });
  assert.equal(postRes.ok, true);
  assert.ok((postRes.nextState.reconItems || []).length >= 1);

  // Verify RBAC permissions & non-destructive client merge
  const staffPerms = getDefaultFeaturePermissionsForRole('Staff');
  assert.equal(staffPerms.manageConsolidatedFiles, true);
  assert.equal(staffPerms.prepareCorrections, true);
  assert.equal(staffPerms.approveReconciliations, false);
  const restrictedStaffUser = {
    id: 'u-v',
    name: 'Staff Operator',
    email: 'v@firm.in',
    role: 'Staff' as const,
    active: true,
    suiteAccess: { ...createFullSuiteAccess(), tds: true },
    allowedClientCodes: ['CL001'],
    lastLoginAt: new Date().toISOString(),
  };
  assert.equal(hasSuiteFeaturePermission(restrictedStaffUser, 'tds', 'manageStatutorySchemas'), false);

  // Quick JSZip non-encrypted sanity check
  const jz = new JSZip();
  jz.file('sample.txt', 'hello');
  const jzBytes = await jz.generateAsync({ type: 'uint8array' });
  const jzRes = await extractZipArchiveSecurely(jzBytes);
  assert.equal(jzRes.ok, true);

  // Non-destructive client merge check across new collections
  const mergeRes = mergeClientsNonDestructive(
    {
      ...postRes.nextState,
      clients: [
        { ...(state.clients![0]), code: 'CL001' },
        { ...(state.clients![0]), code: 'CL002', name: 'Apex Duplicate' },
      ],
      tracesConsolidatedFiles: [{ ...okConso.record, code: 'CL002' }],
    },
    'CL001',
    'CL002'
  );
  assert.equal(mergeRes.state.tracesConsolidatedFiles?.[0].code, 'CL001');
  console.log('✓ Test E passed: Form 168 + Master Recon anti-double-counting + Name-Similarity flag + Transfer Queue + RBAC & Merge');

  console.log('=== ALL 5 TAXMASTER PRO 13-PART UPGRADE TEST SUITES PASSED ===');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
