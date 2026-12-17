import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  applyBatchManualCorrectionsToDocRecord,
  applyManualCorrectionToDocRecord,
  approveDocumentIntelligenceInState,
  buildDocumentReconciliations,
  formatFinancialValue,
  processMultiFileDocumentBatch,
  retryFailedDocumentRecord,
  syncCleanBatchRecordsToState,
  syncDocumentIntelligenceRecordToPracticeState,
  UploadedRawFileInput,
} from '../src/utils/documentIntelligenceEngine';
import {
  exportCanonicalReturnToJson,
  ingestPrefillToCanonicalReturn,
} from '../src/utils/itrPrefillPipeline';
import { createDefaultMasterWorkbookInput } from '../src/utils/masterTaxWorkbookEngine';
import { computeOldVsNewTax } from '../src/utils/practiceSuites';
import {
  CENTRAL_FEATURE_REGISTRY,
  validateCentralFeatureRegistry,
} from '../src/config/featureRegistry';
import { filterAppStateForUser, createEmptySuiteAccess } from '../src/utils/accessGovernanceEngine';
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

function makePdfBufferFromLines(lines: string[]): ArrayBuffer {
  const escaped = lines.map((l) => `(${l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')}) Tj T*`).join('\n');
  const streamContent = `BT\n/F1 11 Tf\n40 760 Td\n14 TL\n${escaped}\nET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj
4 0 obj << /Length ${streamContent.length} >>
stream
${streamContent}
endstream
endobj
trailer << /Root 1 0 R >>
%%EOF`;
  return new TextEncoder().encode(pdf).buffer;
}

function makeScannedEmptyPdfBuffer(): ArrayBuffer {
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj
4 0 obj << /Length 12 >>
stream
q 100 0 0 100 0 0 cm /Im1 Do Q
endstream
endobj
%%EOF`;
  return new TextEncoder().encode(pdf).buffer;
}

function makeTextBuf(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer;
}

function makeXlsxBuffer(rows: any[][], sheetName = 'BankStatement'): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const u8 = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return u8;
}

function makeMultiSheetXlsxBuffer(sheets: Array<{ name: string; rows: any[][] }>): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

async function makeDocxBuffer(paragraphs: string[], tableRows?: string[][]): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const pXml = paragraphs
    .map((p) => `<w:p><w:r><w:t>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`)
    .join('');
  const tblXml = tableRows
    ? `<w:tbl>${tableRows
        .map(
          (row) =>
            `<w:tr>${row
              .map(
                (cell) =>
                  `<w:tc><w:p><w:r><w:t>${cell.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p></w:tc>`
              )
              .join('')}</w:tr>`
        )
        .join('')}</w:tbl>`
    : '';
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${pXml}${tblXml}</w:body></w:document>`
  );
  return await zip.generateAsync({ type: 'arraybuffer' });
}

function makeMultiPagePdfBuffer(pagesLines: string[][]): ArrayBuffer {
  const objects: string[] = [];
  const kidsRefs = pagesLines.map((_, idx) => `${3 + idx * 2} 0 R`).join(' ');
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
  objects.push(`2 0 obj << /Type /Pages /Kids [${kidsRefs}] /Count ${pagesLines.length} >> endobj`);
  pagesLines.forEach((lines, idx) => {
    const pageId = 3 + idx * 2;
    const contentId = pageId + 1;
    const escaped = lines
      .map((l) => `(${l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')}) Tj T*`)
      .join('\n');
    const streamContent = `BT\n/F1 11 Tf\n40 760 Td\n14 TL\n${escaped}\nET`;
    objects.push(`${pageId} 0 obj << /Type /Page /Parent 2 0 R /Contents ${contentId} 0 R >> endobj`);
    objects.push(`${contentId} 0 obj << /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj`);
  });
  const pdf = `%PDF-1.4\n${objects.join('\n')}\ntrailer << /Root 1 0 R >>\n%%EOF`;
  return new TextEncoder().encode(pdf).buffer;
}

function makeEncryptedMinimalPdfBuffer(): ArrayBuffer {
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj
4 0 obj << /Length 12 >>
stream
BT ET
endstream
endobj
5 0 obj << /Filter /Standard /V 2 /R 3 /Length 128 /P -1340 /O <0000000000000000000000000000000000000000000000000000000000000000> /U <0000000000000000000000000000000000000000000000000000000000000000> >> endobj
trailer << /Root 1 0 R /Encrypt 5 0 R /ID [<0123456789ABCDEF><0123456789ABCDEF>] >>
%%EOF`;
  return new TextEncoder().encode(pdf).buffer;
}

const CLIENT_A: ClientMaster = {
  clientId: 'CL-A',
  code: 'ABC-01',
  name: 'ABC Trading Pvt Ltd',
  tradeName: 'ABC Trading',
  pan: 'AAACA1111A',
  tan: 'DELA11111A',
  gstin: '27AAACA1111A1Z1',
  category: 'Corporate',
  constitution: 'Private Limited Company',
  address: 'Mumbai',
  state: 'Maharashtra',
  pinCode: '400001',
  contactPerson: 'Aarav Shah',
  mobile: '9800000001',
  email: 'abc@firm.local',
  dateOfIncorporation: '2018-04-01',
  itWardCircle: 'Ward 1',
  active: true,
  archived: false,
  updatedAt: '2026-04-01T00:00:00.000Z',
  suitesActive: { incometax: true, gst: true, tds: true },
};

const CLIENT_B: ClientMaster = {
  ...CLIENT_A,
  clientId: 'CL-B',
  code: 'XYZ-02',
  name: 'XYZ Consultants',
  tradeName: 'XYZ Consultants',
  pan: 'BBBCB2222B',
  tan: 'BLRB22222B',
  gstin: '29BBBCB2222B1Z2',
  email: 'xyz@firm.local',
};

const CLIENT_C: ClientMaster = {
  ...CLIENT_A,
  clientId: 'CL-C',
  code: 'PQR-03',
  name: 'PQR Enterprises',
  tradeName: 'PQR Enterprises',
  pan: 'CCCPC3333C',
  tan: 'MUMC33333C',
  gstin: '27CCCPC3333C1Z3',
  email: 'pqr@firm.local',
};

const CLIENTS = [CLIENT_A, CLIENT_B, CLIENT_C];

async function runTests() {
  // SCENARIO 1: 6 mixed-type files uploaded together -> 6 independent records
  await test('Scenario 1: 6 mixed-type files (AIS JSON, 26AS PDF, ITR JSON, Form16 PDF, Bank XLSX, PAN PDF) create 6 independent records', async () => {
    const files: UploadedRawFileInput[] = [
      {
        fileName: 'ABC_AIS.json',
        mimeType: 'application/json',
        buffer: makeTextBuf(
          JSON.stringify({
            aisData: {
              pan: 'AAACA1111A',
              nameOfAssessee: 'ABC Trading Pvt Ltd',
              assessmentYear: '2025-26',
              tdsTcsSummary: { totalTdsDeposited: 92000 },
              sftInformation: [
                { infoCode: 'SFT-016', description: 'Interest from Savings/FD', reportedValue: 45000, tdsAmount: 4500 },
                { infoCode: 'SFT-015', description: 'Dividend Income', reportedValue: 18000, tdsAmount: 1800 },
              ],
            },
          })
        ),
      },
      {
        fileName: 'ABC_26AS.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'FORM 26AS ANNUAL TAX STATEMENT',
          'Name of Assessee: ABC Trading Pvt Ltd',
          'Permanent Account Number (PAN): AAACA1111A Assessment Year: 2025-26',
          'M/s Alpha Tech Ltd DELA98765F 194J 500000 50000 50000',
          'Total TDS Deposited: 50000',
        ]),
      },
      {
        fileName: 'ABC_ITR.json',
        mimeType: 'application/json',
        buffer: makeTextBuf(
          JSON.stringify({
            ITR: {
              ITR3: {
                PartA_GEN1: {
                  PersonalInfo: { AssesseeName: { FirstName: 'ABC Trading Pvt Ltd' }, PAN: 'AAACA1111A' },
                  FilingStatus: { AssessmentYear: '2025-26' },
                },
                PartB_TI: {
                  Salaries: 1200000,
                  IncomeFromHP: 0,
                  ProfitsAndGainsBP: 400000,
                  IncFromOS: 63000,
                  GrossTotalIncome: 1663000,
                  DeductionsUnderVIA: 150000,
                  TotalIncome: 1513000,
                },
                PartB_TTI: {
                  ComputationOfTaxLiability: { TotalTaxPayable: 265000 },
                  TaxPaid: { TaxesPaid: { TDS: 92000, AdvanceTax: 120000 } },
                },
              },
            },
          })
        ),
      },
      {
        fileName: 'ABC_Form16.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'FORM NO. 16 PART B',
          'Certificate No: F16-2025-8812',
          'Employer Name: Apex Corp India',
          'Employee Name: Aarav Shah',
          'PAN of the Employee: AAACA1111A',
          'TAN of the Deductor: DELA55555B',
          'Assessment Year: 2025-26',
          'Gross Salary: 1250000',
          'Standard deduction under section 16(ia): 50000',
          'Income chargeable under the head Salaries: 1200000',
          'Total Tax Deducted: 92000',
        ]),
      },
      {
        fileName: 'ABC_Bank.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: makeXlsxBuffer([
          ['HDFC Bank Statement', 'PAN: AAACA1111A', 'FY 2024-25'],
          ['Date', 'Narration', 'Debit', 'Credit', 'Balance'],
          ['2024-06-01', 'Opening Balance', '', '', 100000],
          ['2024-07-15', 'Interest Paid Quarterly', '', 42000, 142000],
          ['2024-08-20', 'Dividend Credit', '', 18000, 160000],
          ['2024-09-10', 'Office Rent', 30000, '', 130000],
        ]),
      },
      {
        fileName: 'ABC_PAN.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'INCOME TAX DEPARTMENT GOVT. OF INDIA',
          'Permanent Account Number Card',
          'PAN: AAACA1111A',
          'Name: ABC Trading Pvt Ltd',
          'Date of Incorporation: 01/04/2018',
        ]),
      },
    ];

    const res = await processMultiFileDocumentBatch(files, {
      selectedClientCode: 'ABC-01',
      defaultFy: '2024-25',
      uploaderName: 'CA Partner',
      clients: CLIENTS,
    });

    assert.equal(res.batch.totalFiles, 6);
    assert.equal(res.newRecords.length, 6);
    assert.equal(new Set(res.newRecords.map((r) => r.docId)).size, 6);
    assert.deepEqual(
      res.newRecords.map((r) => r.originalFileName),
      ['ABC_AIS.json', 'ABC_26AS.pdf', 'ABC_ITR.json', 'ABC_Form16.pdf', 'ABC_Bank.xlsx', 'ABC_PAN.pdf']
    );
    const categories = Object.fromEntries(res.newRecords.map((r) => [r.originalFileName, r.documentCategory]));
    assert.equal(categories['ABC_AIS.json'], 'AIS');
    assert.equal(categories['ABC_26AS.pdf'], 'Form26AS');
    assert.equal(categories['ABC_ITR.json'], 'PrefilledITR');
    assert.equal(categories['ABC_Form16.pdf'], 'Form16');
    assert.equal(categories['ABC_Bank.xlsx'], 'BankStatement');
    assert.equal(categories['ABC_PAN.pdf'], 'PANCard');
    assert.ok(res.newRecords.every((r) => r.pan === 'AAACA1111A' && !r.panMismatch));
  });

  // SCENARIO 2: 10-file similar filename batch -> 10 independent non-colliding records
  await test('Scenario 2: 10 similar filenames create 10 independent records without collision', async () => {
    const names = [
      'ClientA_Return_2025.json',
      'ClientA_Return_2025 (1).json',
      'Document_1.json',
      'Document_2.json',
      'Document_3.pdf',
      'Document_4.pdf',
      'Document_5.xlsx',
      'Document_6.json',
      'Document_7.json',
      'Document_8.pdf',
    ];
    const inputs: UploadedRawFileInput[] = names.map((name, idx) => {
      if (name.endsWith('.json')) {
        return {
          fileName: name,
          buffer: makeTextBuf(
            JSON.stringify({
              ITR: {
                ITR1: {
                  PartA_GEN1: { PersonalInfo: { PAN: 'AAACA1111A', AssesseeName: { FirstName: 'ABC' } } },
                  ITR1_IncomeDeductions: { GrossSalary: 600000 + idx * 10000, GrossTotIncome: 600000 + idx * 10000 },
                },
              },
            })
          ),
        };
      }
      if (name.endsWith('.xlsx')) {
        return {
          fileName: name,
          buffer: makeXlsxBuffer([
            ['Date', 'Narration', 'Debit', 'Credit', 'Balance'],
            ['2025-01-01', `Interest batch ${idx}`, 0, 1000 + idx, 5000],
          ]),
        };
      }
      return {
        fileName: name,
        buffer: makePdfBufferFromLines([
          `FORM 26AS Document index ${idx}`,
          `PAN: AAACA1111A Assessment Year: 2025-26`,
          `Total TDS Deposited: ${12000 + idx * 100}`,
        ]),
      };
    });

    const res = await processMultiFileDocumentBatch(inputs, {
      defaultFy: '2024-25',
      uploaderName: 'Senior Article',
      clients: CLIENTS,
    });

    assert.equal(res.newRecords.length, 10);
    assert.equal(new Set(res.newRecords.map((r) => r.docId)).size, 10);
    assert.equal(new Set(res.newRecords.map((r) => r.storedFileName)).size, 10);
    assert.deepEqual(res.newRecords.map((r) => r.originalFileName), names);
  });

  // SCENARIO 3: Multi-client batch isolation (A, B, C mixed together)
  await test('Scenario 3: Multi-client batch isolates Client A, B, and C records cleanly', async () => {
    const inputs: UploadedRawFileInput[] = [
      {
        fileName: 'A_AIS.json',
        buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', nameOfAssessee: 'ABC Trading', sftInformation: [{ infoCode: 'SFT-1', description: 'Int', reportedValue: 11111 }] } })),
      },
      {
        fileName: 'B_AIS.json',
        buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'BBBCB2222B', nameOfAssessee: 'XYZ Consultants', sftInformation: [{ infoCode: 'SFT-1', description: 'Int', reportedValue: 22222 }] } })),
      },
      {
        fileName: 'C_AIS.json',
        buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'CCCPC3333C', nameOfAssessee: 'PQR Enterprises', sftInformation: [{ infoCode: 'SFT-1', description: 'Int', reportedValue: 33333 }] } })),
      },
    ];

    const res = await processMultiFileDocumentBatch(inputs, {
      uploaderName: 'CA Admin',
      clients: CLIENTS,
    });

    assert.equal(res.newRecords.length, 3);
    assert.equal(res.newRecords[0].clientCode, 'ABC-01');
    assert.equal(res.newRecords[1].clientCode, 'XYZ-02');
    assert.equal(res.newRecords[2].clientCode, 'PQR-03');
    assert.equal(res.newRecords[0].extractedFinancials.interestIncome, 11111);
    assert.equal(res.newRecords[1].extractedFinancials.interestIncome, 22222);
    assert.equal(res.newRecords[2].extractedFinancials.interestIncome, 33333);
  });

  // SCENARIO 4: PAN mismatch blocking & preventing TaxComputation contamination
  await test('Scenario 4: Wrong PAN uploaded under Client A blocks auto-apply and isolates mismatch record', async () => {
    const inputs: UploadedRawFileInput[] = [
      {
        fileName: 'Wrong_Client_ITR.json',
        buffer: makeTextBuf(
          JSON.stringify({
            ITR: {
              ITR1: {
                PartA_GEN1: { PersonalInfo: { PAN: 'BBBCB2222B', AssesseeName: { FirstName: 'XYZ Consultants' } } },
                ITR1_IncomeDeductions: { GrossTotIncome: 950000 },
              },
            },
          })
        ),
      },
    ];

    const res = await processMultiFileDocumentBatch(inputs, {
      selectedClientCode: 'ABC-01',
      uploaderName: 'CA Staff',
      clients: CLIENTS,
    });

    const doc = res.newRecords[0];
    assert.equal(doc.panMismatch, true);
    assert.equal(doc.reviewStatus, 'PAN Mismatch Blocked');
    assert.equal(doc.validationStatus, 'Failed');
    assert.equal(doc.clientCode, 'PAN_MISMATCH_REVIEW');
    assert.equal(res.errorEntries.length, 1);

    const state = blankState();
    state.clients = CLIENTS;
    state.documentIntelligenceRecords = res.newRecords;
    const gate = approveDocumentIntelligenceInState({
      state,
      docId: doc.docId,
      actorName: 'CA Partner',
      applyToComputation: true,
    });
    assert.equal(gate.applied, false);
    assert.match(String(gate.blockedReason), /PAN Mismatch/i);
    assert.equal((gate.nextState.taxComputations || []).length, 0);
  });

  // SCENARIO 5: SHA-256 Duplicate Detection (non-destructive versioning)
  await test('Scenario 5: Identical bytes trigger non-destructive Duplicate Detected with incremented versionNumber', async () => {
    const payload = makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', sftInformation: [] } }));
    const first = await processMultiFileDocumentBatch(
      [{ fileName: 'ABC_AIS.json', buffer: payload }],
      { uploaderName: 'User1', clients: CLIENTS }
    );
    const second = await processMultiFileDocumentBatch(
      [{ fileName: 'ABC_AIS.json', buffer: payload }],
      { uploaderName: 'User2', clients: CLIENTS, existingRecords: first.newRecords }
    );

    assert.equal(first.newRecords[0].uploadStatus, 'Uploaded');
    assert.equal(second.batch.duplicateCount, 1);
    assert.equal(second.newRecords[0].uploadStatus, 'Duplicate Detected');
    assert.equal(second.newRecords[0].versionNumber, 2);
    assert.notEqual(second.newRecords[0].docId, first.newRecords[0].docId);
  });

  // SCENARIO 6: Partial failure isolation (corrupt JSON + disallowed .exe + healthy files)
  await test('Scenario 6: Corrupt JSON & disallowed executable fail cleanly without harming healthy sibling files', async () => {
    const inputs: UploadedRawFileInput[] = [
      { fileName: 'Healthy_AIS.json', buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', tdsTcsSummary: { totalTdsDeposited: 45000 } } })) },
      { fileName: 'Corrupt_Broken.json', buffer: makeTextBuf('{ bad json syntax ::: ') },
      { fileName: 'Malware.exe', buffer: makeTextBuf('MZ executable') },
      { fileName: 'Healthy_PAN.pdf', buffer: makePdfBufferFromLines(['Permanent Account Number', 'PAN: BBBB2222B'.replace('BBBB', 'BBBCB')]) },
    ];

    const res = await processMultiFileDocumentBatch(inputs, {
      uploaderName: 'CA Operator',
      clients: CLIENTS,
    });

    assert.equal(res.newRecords.length, 4);
    assert.equal(res.batch.extractedCount, 2);
    assert.equal(res.batch.failedCount, 2);
    assert.equal(res.errorEntries.length, 2);
    assert.equal(res.newRecords[0].extractionStatus, 'Extracted');
    assert.equal(res.newRecords[1].extractionStatus, 'Failed');
    assert.equal(res.newRecords[2].extractionStatus, 'Failed');
    assert.equal(res.newRecords[3].extractionStatus, 'Extracted');
  });

  // SCENARIO 7: Cross-source reconciliation (AIS vs TIS vs Form 26AS vs ITR)
  await test('Scenario 7: Cross-source reconciliation flags Amount Variance vs Matched accurately', async () => {
    const inputs: UploadedRawFileInput[] = [
      {
        fileName: 'A_AIS.json',
        buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', assessmentYear: '2025-26', salaryIncome: 1000000, tdsTcsSummary: { totalTdsDeposited: 80000 } } })),
      },
      {
        fileName: 'A_26AS.pdf',
        buffer: makePdfBufferFromLines([
          'FORM 26AS STATEMENT',
          'PAN: AAACA1111A Assessment Year: 2025-26',
          'M/s Alpha Ltd DELA11111A 192 1000000 95000 95000',
        ]),
      },
      {
        fileName: 'A_ITR.json',
        buffer: makeTextBuf(JSON.stringify({ ITR: { ITR1: { PartA_GEN1: { PersonalInfo: { PAN: 'AAACA1111A' }, FilingStatus: { AssessmentYear: '2025-26' } }, ITR1_IncomeDeductions: { GrossSalary: 1000000 } } } })),
      },
    ];

    const res = await processMultiFileDocumentBatch(inputs, {
      clients: CLIENTS,
      uploaderName: 'CA Partner',
    });

    const salaryRecon = res.reconciliations.find((r) => r.metricKey === 'salary_income');
    const tdsRecon = res.reconciliations.find((r) => r.metricKey === 'tds_credit');
    assert.ok(salaryRecon);
    assert.equal(salaryRecon!.status, 'Matched');
    assert.ok(tdsRecon);
    assert.equal(tdsRecon!.status, 'Amount Variance');
    assert.equal(tdsRecon!.varianceAmount, 15000);
  });

  // SCENARIO 8: Manual field edit audit trail + controlled Apply-to-Computation
  await test('Scenario 8: Manual edit preserves previous/new audit trail & Apply updates Computation cleanly', async () => {
    const batch = await processMultiFileDocumentBatch(
      [{
        fileName: 'Unmapped_AIS.json',
        buffer: makeTextBuf(JSON.stringify({ aisData: { salaryIncome: 850000, tdsTcsSummary: { totalTdsDeposited: 55000 } } })),
      }],
      { defaultFy: '2024-25', uploaderName: 'Article 1', clients: CLIENTS }
    );

    let doc = batch.newRecords[0];
    assert.equal(doc.clientCode, 'UNMAPPED');

    doc = applyManualCorrectionToDocRecord({
      record: doc,
      fieldPath: 'pan',
      fieldLabel: 'Taxpayer PAN',
      newValueRaw: 'AAACA1111A',
      editedBy: 'Senior CA',
      reason: 'Confirmed PAN from cover email',
      clients: CLIENTS,
    });
    doc = applyManualCorrectionToDocRecord({
      record: doc,
      fieldPath: 'salaryIncome',
      fieldLabel: 'Salary Income',
      newValueRaw: '900000',
      editedBy: 'Senior CA',
      reason: 'Added bonus per Form 16 Part B',
      clients: CLIENTS,
    });

    assert.equal(doc.manualCorrections.length, 2);
    assert.equal(doc.manualCorrections[0].previousValue, '850000');
    assert.equal(doc.manualCorrections[0].newValue, '900000');
    assert.equal(doc.clientCode, 'ABC-01');

    const state = blankState();
    state.clients = CLIENTS;
    state.documentIntelligenceRecords = [doc];
    const applied = approveDocumentIntelligenceInState({
      state,
      docId: doc.docId,
      actorName: 'Senior CA',
      comments: 'Verified',
      applyToComputation: true,
    });
    assert.equal(applied.applied, true);
    assert.equal((applied.nextState.taxComputations || []).length, 1);
    assert.equal((applied.nextState.taxComputations || [])[0].salaryIncome, 900000);
    assert.equal(applied.nextState.documentIntelligenceRecords?.[0].reviewStatus, 'Applied to Return');
  });

  // SCENARIO 9: Sequential incremental uploads (2 -> +3 -> +4 = 9 independent records)
  await test('Scenario 9: Incremental uploads (2 + 3 + 4 files) preserve all 9 records sequentially', async () => {
    const makeItem = (i: number): UploadedRawFileInput => ({
      fileName: `Seq_Doc_${i}.json`,
      buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', tdsTcsSummary: { totalTdsDeposited: 1000 * i } } })),
    });
    const b1 = await processMultiFileDocumentBatch([makeItem(1), makeItem(2)], { uploaderName: 'U', clients: CLIENTS });
    const b2 = await processMultiFileDocumentBatch([makeItem(3), makeItem(4), makeItem(5)], {
      uploaderName: 'U',
      clients: CLIENTS,
      existingRecords: b1.newRecords,
    });
    const combined12 = [...b2.newRecords, ...b1.newRecords];
    const b3 = await processMultiFileDocumentBatch([makeItem(6), makeItem(7), makeItem(8), makeItem(9)], {
      uploaderName: 'U',
      clients: CLIENTS,
      existingRecords: combined12,
    });
    const total = [...b3.newRecords, ...combined12];
    assert.equal(total.length, 9);
    assert.equal(new Set(total.map((r) => r.docId)).size, 9);
  });

  // SCENARIO 10: Partial failure + single-file retry without affecting sibling files
  await test('Scenario 10: Single failed file retry succeeds independently without touching siblings', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'Good.json', buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', salaryIncome: 500000 } })) },
        { fileName: 'NeedsFix.json', buffer: makeTextBuf('{ broken ') },
      ],
      { uploaderName: 'U', clients: CLIENTS }
    );
    const goodBefore = res.newRecords[0];
    const badBefore = res.newRecords[1];
    assert.equal(badBefore.extractionStatus, 'Failed');

    const retried = await retryFailedDocumentRecord({
      record: badBefore,
      actorName: 'CA Fixer',
      clients: CLIENTS,
      overrideBuffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'BBBCB2222B', salaryIncome: 777000 } })),
    });

    assert.equal(retried.updatedRecord.docId, badBefore.docId);
    assert.equal(retried.updatedRecord.extractionStatus, 'Extracted');
    assert.equal(retried.updatedRecord.retryCount, 1);
    assert.equal(retried.updatedRecord.extractedFinancials.salaryIncome, 777000);
    assert.equal(goodBefore.extractedFinancials.salaryIncome, 500000);
  });

  // SCENARIO 11: Honest "Not Available" vs explicit 0 + Scanned PDF review status
  await test('Scenario 11: Missing figures render as "Not Available" (not 0) & scanned PDF triggers OCR/Review Required', async () => {
    assert.equal(formatFinancialValue(null), 'Not Available');
    assert.equal(formatFinancialValue(undefined), 'Not Available');
    assert.equal(formatFinancialValue(0), '₹ 0');

    const res = await processMultiFileDocumentBatch(
      [{ fileName: 'Scanned_Form16.pdf', mimeType: 'application/pdf', buffer: makeScannedEmptyPdfBuffer() }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const scannedDoc = res.newRecords[0];
    assert.equal(scannedDoc.isScannedOrImage, true);
    assert.equal(scannedDoc.extractionStatus, 'OCR / Review Required');
    assert.equal(scannedDoc.confidenceLevel, 'Low');
    assert.equal(scannedDoc.extractedFinancials.salaryIncome, null);
    assert.equal(formatFinancialValue(scannedDoc.extractedFinancials.salaryIncome), 'Not Available');
  });

  // SCENARIO 12: Multi-entry ZIP unpack + Zip-Slip protection + Feature Registry + Server RBAC Sync
  await test('Scenario 12: Multi-entry ZIP, Zip-Slip defense, Central Feature Registry, and Express server RBAC sync', async () => {
    const regCheck = validateCentralFeatureRegistry();
    assert.equal(regCheck.isValid, true);
    assert.ok(CENTRAL_FEATURE_REGISTRY.some((f) => f.featureId === 'ITR_ACT_1961_ENGINE'));
    assert.ok(CENTRAL_FEATURE_REGISTRY.some((f) => f.featureId === 'ITR_ACT_2025_ENGINE'));

    // Multi-entry ZIP unpack + authentic Zip-Slip entry (`../../evil.txt`, 14 chars matching `AA/BB/evil.txt`)
    const zip = new JSZip();
    zip.file('Inner_AIS.json', JSON.stringify({ aisData: { pan: 'AAACA1111A', tdsTcsSummary: { totalTdsDeposited: 31000 } } }));
    zip.file('Inner_PAN.pdf', new Uint8Array(makePdfBufferFromLines(['Permanent Account Number', 'PAN: BBBCB2222B'])));
    zip.file('AA/BB/evil.txt', 'zip slip attempt');
    const rawZipBytes = await zip.generateAsync({ type: 'uint8array' });
    const needle = Buffer.from('AA/BB/evil.txt', 'ascii');
    const replacement = Buffer.from('../../evil.txt', 'ascii');
    const zipNodeBuf = Buffer.from(rawZipBytes);
    let idx = 0;
    while ((idx = zipNodeBuf.indexOf(needle, idx)) !== -1) {
      replacement.copy(zipNodeBuf, idx);
      idx += replacement.length;
    }
    const zipBuf = zipNodeBuf.buffer.slice(zipNodeBuf.byteOffset, zipNodeBuf.byteOffset + zipNodeBuf.byteLength);

    const zipRes = await processMultiFileDocumentBatch(
      [{ fileName: 'ClientPack.zip', mimeType: 'application/zip', buffer: zipBuf }],
      { uploaderName: 'CA Admin', clients: CLIENTS }
    );

    const extractedNames = zipRes.newRecords.map((r) => r.originalFileName);
    assert.ok(extractedNames.some((n) => n.includes('Inner_AIS.json')));
    assert.ok(extractedNames.some((n) => n.includes('Inner_PAN.pdf')));
    assert.ok(zipRes.errorEntries.some((e) => e.errorCategory === 'Security Blocked'));

    // RBAC isolation check for operator assigned only to ABC-01
    const restrictedOp: AppUser = {
      id: 'usr-op-1',
      name: 'Operator One',
      username: 'op1',
      email: 'op1@firm.local',
      role: 'Staff',
      roleCategory: 'Articles',
      accountStatus: 'Active',
      active: true,
      canLogin: true,
      authVersion: 1,
      suiteAccess: { ...createEmptySuiteAccess(), incometax: true },
      allowedClientCodes: ['ABC-01'],
      clientAllocation: {
        mode: 'selected',
        clientCodes: ['ABC-01'],
        clientGroupIds: [],
        departments: [],
        includeNewClientsInScope: false,
      },
      lastLoginAt: '',
    };

    const fullState = blankState();
    fullState.clients = CLIENTS;
    fullState.documentIntelligenceRecords = zipRes.newRecords.filter((r) => r.extractionStatus === 'Extracted');
    const filtered = filterAppStateForUser(fullState, restrictedOp);
    assert.ok(filtered.documentIntelligenceRecords!.every((r) => r.clientCode === 'ABC-01'));

    // Live Express server round-trip persistence verification
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-docintel-'));
    const { app } = await createTaxMasterApp({ dataDir: tmpDir, attachVite: false });
    const stateFilePath = path.join(tmpDir, 'tds_compliance_state.json');
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;

    try {
      const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123' }),
      });
      const loginJson: any = await loginRes.json();
      assert.equal(loginJson.success, true);
      const sessionToken = loginJson.sessionToken as string;

      const postState = { ...fullState, ui: { ...fullState.ui, client: 'ABC-01' } };
      const saveRes = await fetch(`http://127.0.0.1:${port}/api/tds/state`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(postState),
      });
      const saveJson: any = await saveRes.json();
      assert.equal(saveJson.success, true);

      const getRes = await fetch(`http://127.0.0.1:${port}/api/tds/state`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const getJson: any = await getRes.json();
      assert.equal(getJson.success, true);
      assert.equal(getJson.data.documentIntelligenceRecords.length, fullState.documentIntelligenceRecords.length);
      assert.ok(fs.existsSync(stateFilePath));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // SCENARIO 13: Multi-client clean batch sync across stores while isolating mismatched & unmapped files
  await test('Scenario 13: syncCleanBatchRecordsToState syncs clean matched clients & blocks PAN mismatch / no-PAN UNMAPPED', async () => {
    const inputs: UploadedRawFileInput[] = [
      {
        fileName: 'ABC_ITR1.json',
        buffer: makeTextBuf(
          JSON.stringify({
            ITR: {
              ITR1: {
                PartA_GEN1: {
                  PersonalInfo: { PAN: 'AAACA1111A', AssesseeName: { FirstName: 'ABC', SurNameOrOrgName: 'Trading' } },
                  FilingStatus: { AssessmentYear: '2026-27' },
                },
                ITR1_IncomeDeductions: { GrossSalary: 1200000, TotalIncome: 1125000 },
                ITR1_TaxComputation: { TotalTaxPayable: 85000 },
              },
            },
          })
        ),
      },
      {
        fileName: 'XYZ_26AS.pdf',
        buffer: makePdfBufferFromLines([
          'FORM 26AS ANNUAL TAX STATEMENT',
          'PAN: BBBCB2222B Assessment Year: 2026-27',
          'XYZ Deductor BLRB99999B 194J 500000 50000 50000',
        ]),
      },
      {
        fileName: 'Mismatch_AIS.json',
        buffer: makeTextBuf(
          JSON.stringify({
            aisData: { pan: 'BBBCB2222B', assessmentYear: '2026-27', salaryIncome: 950000 },
          })
        ),
      },
      {
        fileName: 'NoPan_AIS.json',
        buffer: makeTextBuf(
          JSON.stringify({
            aisData: { assessmentYear: '2026-27', salaryIncome: 450000 },
          })
        ),
      },
    ];

    // Upload Mismatch_AIS under selected client ABC-01 while its PAN belongs to BBBCB2222B?
    // Process first 2 + no-PAN without forced client, and mismatch with selectedClientCode ABC-01.
    const cleanAndNoPan = await processMultiFileDocumentBatch([inputs[0], inputs[1], inputs[3]], {
      uploaderName: 'CA Admin',
      clients: CLIENTS,
    });
    const mismatchRes = await processMultiFileDocumentBatch([inputs[2]], {
      uploaderName: 'CA Admin',
      clients: CLIENTS,
      selectedClientCode: 'ABC-01',
    });

    assert.equal(mismatchRes.newRecords[0].panMismatch, true);
    assert.equal(mismatchRes.newRecords[0].clientCode, 'PAN_MISMATCH_REVIEW');

    const allDocs = [...cleanAndNoPan.newRecords, ...mismatchRes.newRecords];
    const baseState = blankState();
    baseState.clients = CLIENTS;
    baseState.documentIntelligenceRecords = allDocs;

    const synced = syncCleanBatchRecordsToState({
      state: baseState,
      docIds: allDocs.map((d) => d.docId),
      actorName: 'CA Admin',
    });

    assert.equal(synced.syncedCount, 2);
    assert.ok((synced.nextState.itrFilings || []).some((f) => f.code === 'ABC-01'));
    assert.ok((synced.nextState.taxComputations || []).some((t) => t.code === 'ABC-01'));
    assert.ok((synced.nextState.taxComputations || []).some((t) => t.code === 'XYZ-02'));
    assert.ok(Object.values(synced.nextState.canonicalItrReturns || {}).some((r) => r.clientCode === 'ABC-01'));
    assert.ok((synced.nextState.documents || []).some((d) => d.code === 'ABC-01'));
    assert.ok((synced.nextState.itImports || []).some((imp) => imp.code === 'XYZ-02'));
    assert.ok(!(synced.nextState.taxComputations || []).some((t) => t.code === 'UNMAPPED' || t.code === 'PAN_MISMATCH_REVIEW'));

    const blockedAttempt = syncDocumentIntelligenceRecordToPracticeState({
      state: synced.nextState,
      docId: mismatchRes.newRecords[0].docId,
      actorName: 'CA Admin',
    });
    assert.equal(blockedAttempt.applied, false);
    assert.ok(blockedAttempt.blockedReason);
  });

  // SCENARIO 14: Batch manual edit + auto-create missing client (without duplicating existing PANs)
  await test('Scenario 14: applyBatchManualCorrectionsToDocRecord + createClientIfMissing creates CLxxx once & syncs', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'NewProspect_Bank.json',
          buffer: makeTextBuf(JSON.stringify({ aisData: { salaryIncome: 650000 } })),
        },
      ],
      { uploaderName: 'Senior CA', clients: CLIENTS }
    );
    let doc = res.newRecords[0];
    assert.equal(doc.clientCode, 'UNMAPPED');

    const batchEdit = applyBatchManualCorrectionsToDocRecord({
      record: doc,
      updates: {
        pan: 'DDDPD4444D',
        extractedTaxpayerName: 'Delta Logistics LLP',
        ay: '2026-27',
        salaryIncome: '920000',
        otherSourcesIncome: '40000',
        tdsAmount: '75000',
      },
      editedBy: 'Senior CA',
      reason: 'Populated verified client & income figures',
      clients: CLIENTS,
    });
    doc = batchEdit.updatedRecord;

    assert.equal(doc.pan, 'DDDPD4444D');
    assert.equal(doc.extractedTaxpayerName, 'Delta Logistics LLP');
    assert.ok(doc.manualCorrections.length >= 5);

    const state = blankState();
    state.clients = CLIENTS;
    state.documentIntelligenceRecords = [doc];

    const firstSync = syncDocumentIntelligenceRecordToPracticeState({
      state,
      docId: doc.docId,
      actorName: 'Senior CA',
      markApproved: true,
      createClientIfMissing: true,
    });

    assert.equal(firstSync.applied, true);
    assert.ok(firstSync.createdClient);
    assert.equal(firstSync.createdClient!.pan, 'DDDPD4444D');
    assert.match(firstSync.syncedClientCode || '', /^CL\d{3}$/);
    const comp = (firstSync.nextState.taxComputations || []).find((c) => c.code === firstSync.syncedClientCode);
    assert.ok(comp);
    assert.equal(comp!.salaryIncome, 920000);
    assert.equal(comp!.otherSources, 40000);
    assert.equal(comp!.tdsAndAdvanceTax, 75000);

    // Second unmapped doc with the SAME PAN DDDPD4444D must reuse existing client, not duplicate
    const res2 = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'Delta_SecondDoc.json',
          buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'DDDPD4444D', tdsTcsSummary: { totalTdsDeposited: 12000 } } })),
        },
      ],
      { uploaderName: 'Senior CA', clients: firstSync.nextState.clients || [] }
    );
    assert.equal(res2.newRecords[0].clientCode, firstSync.syncedClientCode);
    assert.equal((firstSync.nextState.clients || []).filter((c) => c.pan === 'DDDPD4444D').length, 1);
  });

  // SCENARIO 15: ITR-U CBDT JSON ingest & canonical export round-trip
  await test('Scenario 15: ITR-U JSON parses cleanly through Document Intelligence & canonical ITR export round-trip', async () => {
    const itruJson = {
      ITR: {
        ITRU: {
          Form_ITRU: { FormName: 'ITR-U', SchemaVer: 'Ver1.1', AssessmentYear: '2026-27' },
          PartA_GEN1: {
            PersonalInfo: { PAN: 'AAACA1111A', AssesseeName: { FirstName: 'ABC', SurNameOrOrgName: 'Trading Pvt Ltd' } },
            FilingStatus: { AssessmentYear: '2026-27', ReturnFileSec: 21 },
          },
          PartA_139_8A: {
            OrigRetAckNo: '998877665544332',
            OrigRetDate: '2025-07-31',
            UpdatedReturnReason: 'Income not reported earlier',
            WindowSlab: '24-36 months (60%)',
          },
          PartB_ATI: {
            TotalIncome: 1450000,
            AdditionalTax140B: 42000,
            TotalTaxLiability: 220000,
            TaxesPaid: 180000,
          },
          Verification: {
            Declaration: { AssesseeVerName: 'Aarav Shah', AssesseeVerPAN: 'AAACA1111A' },
            Place: 'Mumbai',
          },
        },
      },
    };
    const rawStr = JSON.stringify(itruJson);
    const rawBuf = makeTextBuf(rawStr);

    const diRes = await processMultiFileDocumentBatch(
      [{ fileName: 'ABC_ITRU.json', buffer: rawBuf }],
      { uploaderName: 'CA Partner', clients: CLIENTS }
    );
    assert.equal(diRes.newRecords[0].extractionStatus, 'Extracted');
    assert.equal(diRes.newRecords[0].clientCode, 'ABC-01');
    assert.equal(diRes.newRecords[0].itrExtract?.formType, 'ITR-U');

    const ingested = await ingestPrefillToCanonicalReturn({
      fileName: 'ABC_ITRU.json',
      buffer: rawBuf,
      uploader: 'CA Partner',
      client: CLIENT_A,
    });
    assert.equal(ingested.record.formType, 'ITR-U');
    assert.equal(ingested.record.filing139_8A.applicable, true);
    assert.equal(ingested.record.filing139_8A.originalAckNo, '998877665544332');
    assert.equal(ingested.record.filing139_8A.additionalTax140B, 42000);

    const exported = exportCanonicalReturnToJson({ record: ingested.record });
    assert.ok(exported.jsonObject.ITR?.ITRU);
    assert.equal(exported.jsonObject.ITR.ITRU.PartA_139_8A.OrigRetAckNo, '998877665544332');
    assert.equal(exported.jsonObject.ITR.ITRU.PartB_ATI.AdditionalTax140B, 42000);
  });

  // ============================================================================
  // MANDATORY 22-SCENARIO INTELLIGENCE & FORMAT TEST SUITE (SCENARIOS 16 - 37)
  // ============================================================================

  // SCENARIO 16 (Matrix #1): Form 26AS PDF (Part A TDS, Part B TCS, Part C Challans, Part D Refunds, Part E SFT)
  await test('Scenario 16 (Matrix #1): Form 26AS PDF extracts Part A/B/C/D/E with booking status & amounts', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'ABC_26AS_Complete.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM 26AS ANNUAL TAX STATEMENT UNDER SECTION 203AA',
            'Name of Assessee: ABC Trading Pvt Ltd',
            'PAN: AAACA1111A Assessment Year: 2025-26',
            'PART A - Details of Tax Deducted at Source',
            'Beta Tech Services DELB12345C 194J 15-09-2024 F 250000 25000 25000',
            'PART B - Details of Tax Collected at Source',
            'Gamma Motors Ltd MUMG22222D 206C 20-11-2024 F 800000 8000 8000',
            'PART C - Details of Tax Paid (Other than TDS or TCS)',
            '0210456 15-12-2024 00412 100 Advance Tax 120000',
            'PART D - Details of Paid Refund',
            '2023-24 21-07-2024 Refund Paid 14500',
            'PART E - Details of SFT Transactions',
            'SFT-005 Purchase of Time Deposit HDFC Bank 10-01-2025 1000000',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const rec = res.newRecords[0];
    assert.equal(rec.documentCategory, 'Form26AS');
    assert.equal(rec.pan, 'AAACA1111A');
    assert.equal(rec.ay, '2025-26');
    assert.ok(rec.form26AsExtract);
    assert.equal(rec.form26AsExtract!.partARows.length, 1);
    assert.equal(rec.form26AsExtract!.partARows[0].deductorTan, 'DELB12345C');
    assert.equal(rec.form26AsExtract!.partARows[0].bookingStatus, 'F');
    assert.equal(rec.form26AsExtract!.partBCollectorRows.length, 1);
    assert.equal(rec.form26AsExtract!.partCChallanRows.length, 1);
    assert.equal(rec.form26AsExtract!.partCChallanRows[0].amountDeposited, 120000);
    assert.ok((rec.form26AsExtract!.partDRefunds || []).length >= 1);
    assert.ok((rec.form26AsExtract!.partESftRows || []).length >= 1);
  });

  // SCENARIO 17 (Matrix #2): Form 26AS TRACES caret TXT + HTML portal export
  await test('Scenario 17 (Matrix #2): Form 26AS TRACES caret TXT parses Part A deductors & challans', async () => {
    const tracesTxt = [
      'FORM 26AS^ANNUAL TAX STATEMENT^AY 2025-26^AAACA1111A^ABC Trading Pvt Ltd',
      'PARTA^1^Alpha Advisory Pvt Ltd^DELA44444E^194J^12-10-2024^F^300000^30000^30000',
      'PARTC^1^0510221^14-03-2025^00881^400^45000',
    ].join('\n');
    const res = await processMultiFileDocumentBatch(
      [{ fileName: 'TRACES_26AS_ABC.txt', mimeType: 'text/plain', buffer: makeTextBuf(tracesTxt) }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const rec = res.newRecords[0];
    assert.equal(rec.documentCategory, 'Form26AS');
    assert.equal(rec.pan, 'AAACA1111A');
    assert.ok(rec.form26AsExtract);
    assert.equal(rec.form26AsExtract!.partARows.length, 1);
    assert.equal(rec.form26AsExtract!.partARows[0].deductorTan, 'DELA44444E');
    assert.equal(rec.form26AsExtract!.partARows[0].tdsDeposited, 30000);
    assert.equal(rec.extractedFinancials.tdsAmount, 30000);
    assert.equal(rec.extractedFinancials.advanceSelfTax, 45000);
  });

  // SCENARIO 18 (Matrix #3): AIS JSON & PDF distinguish Reported vs Modified vs Taxpayer Feedback
  await test('Scenario 18 (Matrix #3): AIS keeps Reported vs Modified vs Taxpayer Feedback distinct', async () => {
    const aisJson = {
      aisData: {
        pan: 'AAACA1111A',
        nameOfAssessee: 'ABC Trading Pvt Ltd',
        assessmentYear: '2026-27',
        sftInformation: [
          {
            infoCode: 'SFT-016',
            description: 'Interest from Term Deposit',
            sourceName: 'State Bank of India',
            reportedValue: 112000,
            modifiedValue: 95000,
            taxpayerFeedback: 'Information partially incorrect',
            feedbackStatus: 'Accepted',
            tdsAmount: 11200,
          },
        ],
      },
    };
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'ABC_AIS_Feedback.json', buffer: makeTextBuf(JSON.stringify(aisJson)) },
        {
          fileName: 'ABC_AIS_Statement.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'ANNUAL INFORMATION STATEMENT (AIS)',
            'PAN: AAACA1111A Assessment Year: 2026-27',
            'SFT-015 Dividend Income Infosys Ltd 28000',
            'TDS 194A Interest Income HDFC Bank 32000',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const jsonRec = res.newRecords[0];
    const pdfRec = res.newRecords[1];
    assert.equal(jsonRec.documentCategory, 'AIS');
    assert.equal(jsonRec.aisExtract!.lines[0].reportedAmount, 112000);
    assert.equal(jsonRec.aisExtract!.lines[0].modifiedAmount, 95000);
    assert.equal(jsonRec.aisExtract!.lines[0].taxpayerFeedback, 'Information partially incorrect');
    assert.equal(jsonRec.aisExtract!.lines[0].feedbackStatus, 'Accepted');
    assert.equal(pdfRec.documentCategory, 'AIS');
    assert.equal(pdfRec.ay, '2026-27');
    assert.ok((pdfRec.aisExtract?.lines.length || 0) >= 1);
  });

  // SCENARIO 19 (Matrix #4): TIS JSON & PDF distinguish Processed vs Derived vs Reported vs Accepted from AIS
  await test('Scenario 19 (Matrix #4): TIS preserves Processed vs Derived vs Reported vs Accepted values distinctly', async () => {
    const tisJson = {
      tisSummary: {
        pan: 'BBBCB2222B',
        name: 'XYZ Consultants',
        assessmentYear: '2026-27',
        categories: [
          {
            category: 'Salary',
            processedValue: 1850000,
            derivedValue: 1850000,
            reportedValue: 1850000,
            modifiedValue: 1850000,
            acceptedValue: 1850000,
          },
          {
            category: 'Interest from Deposit',
            processedValue: 72000,
            derivedValue: 68500,
            reportedValue: 72000,
            modifiedValue: 68500,
            acceptedValue: 68500,
          },
        ],
      },
    };
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'XYZ_TIS.json', buffer: makeTextBuf(JSON.stringify(tisJson)) },
        {
          fileName: 'XYZ_TIS_Summary.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'TAXPAYER INFORMATION SUMMARY (TIS)',
            'PAN: BBBCB2222B Assessment Year: 2026-27',
            'Processed Value Derived Value Accepted Value',
            'Interest from Savings Bank 24500 24500 24500',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const jsonRec = res.newRecords[0];
    const pdfRec = res.newRecords[1];
    assert.equal(jsonRec.documentCategory, 'TIS');
    assert.equal(jsonRec.tisExtract!.categories[1].processedValue, 72000);
    assert.equal(jsonRec.tisExtract!.categories[1].derivedValue, 68500);
    assert.equal(jsonRec.tisExtract!.categories[1].acceptedValue, 68500);
    assert.equal(pdfRec.documentCategory, 'TIS');
    assert.equal(pdfRec.pan, 'BBBCB2222B');
  });

  // SCENARIO 20 (Matrix #5): Form 16 Part A + Part B cross-validation & PAN mismatch check
  await test('Scenario 20 (Matrix #5): Form 16 extracts Part A + Part B breakups & flags internal PAN conflict', async () => {
    const cleanRes = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'XYZ_Form16_Complete.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM NO. 16 PART A AND PART B',
            'Certificate No: CERT-16-9001',
            'Name and address of the Employer: Global Fintech Pvt Ltd',
            'TAN of the Deductor: BLRG11223D',
            'PAN of the Employee: BBBCB2222B Assessment Year: 2026-27',
            '1(a) Salary as per provisions contained in section 17(1): 1650000',
            '1(b) Value of perquisites under section 17(2): 85000',
            '2 Less: Allowances exempt under section 10: 60000',
            '4(a) Standard deduction under section 16(ia): 75000',
            '10 Total deductions under Chapter VI-A: 150000',
            '12 Total taxable income: 1450000',
            '15 Health and education cess: 8400',
            '17 Net tax payable: 218400',
            'Total Tax Deducted: 218400',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const cleanDoc = cleanRes.newRecords[0];
    assert.equal(cleanDoc.documentCategory, 'Form16');
    assert.equal(cleanDoc.form16Extract!.partAPresent, true);
    assert.equal(cleanDoc.form16Extract!.partBPresent, true);
    assert.equal(cleanDoc.form16Extract!.grossSalarySec17_1, 1650000);
    assert.equal(cleanDoc.form16Extract!.perquisitesSec17_2, 85000);
    assert.equal(cleanDoc.form16Extract!.standardDeduction16ia, 75000);
    assert.equal(cleanDoc.form16Extract!.healthEducationCess, 8400);
    assert.equal(cleanDoc.form16Extract!.totalTaxDeducted, 218400);

    // Internal Part A vs Part B PAN conflict must block auto-merge & raise warning
    const mismatchRes = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'Bad_Form16_PartAB.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM NO. 16',
            'PART A Certificate No: A-111 PAN of Employee: AAACA1111A TAN: DELA11111A',
            'PART B Annexure PAN of Employee: BBBCB2222B Gross Salary: 900000',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const badDoc = mismatchRes.newRecords[0];
    assert.equal(badDoc.form16Extract!.panCrossCheckStatus, 'Mismatch');
    assert.ok(badDoc.validationWarnings.some((w) => w.toLowerCase().includes('part a') || w.toLowerCase().includes('mismatch')));
  });

  // SCENARIO 21 (Matrix #6): Form 16A Non-Salary TDS Certificate PDF
  await test('Scenario 21 (Matrix #6): Form 16A Non-Salary TDS certificate extracts Deductor/Section/Quarter/Amounts', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'PQR_Form16A_194J.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM NO. 16A Certificate under section 203 for TDS on Non-Salary Payments',
            'Certificate No: F16A-771209 Quarter: Q3',
            'Name and address of the Deductor: Orion Engineering Ltd',
            'TAN of the Deductor: MUMO55443C PAN of Deductor: AAACO1234K',
            'PAN of the Deductee: CCCPC3333C Assessment Year: 2026-27',
            'Section: 194J Fees for Professional Services',
            'Amount paid / credited: 600000',
            'Total Tax Deducted: 60000',
            'Total Tax Deposited: 60000',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const doc = res.newRecords[0];
    assert.equal(doc.documentCategory, 'Form16A');
    assert.equal(doc.pan, 'CCCPC3333C');
    assert.ok(doc.form16AExtract);
    assert.equal(doc.form16AExtract!.deductorTan, 'MUMO55443C');
    assert.equal(doc.form16AExtract!.sectionCode, '194J');
    assert.equal(doc.form16AExtract!.quarter, 'Q3');
    assert.equal(doc.form16AExtract!.totalAmountPaidCredited, 600000);
    assert.equal(doc.form16AExtract!.totalTdsDeposited, 60000);
  });

  // SCENARIO 22 (Matrix #7): Third-party multi-sheet Excel with varied column headers
  await test('Scenario 22 (Matrix #7): Multi-sheet XLSX with varied third-party headers extracts all sheets cleanly', async () => {
    const buf = makeMultiSheetXlsxBuffer([
      {
        name: 'Summary',
        rows: [
          ['Client Statement Export'],
          ['PAN', 'AAACA1111A', 'IFSC', 'ICIC0000222'],
          ['Opening Balance', 100000],
          ['Closing Balance', 214500],
        ],
      },
      {
        name: 'Transactions',
        rows: [
          ['Txn Date', 'Transaction Description', 'Dr Amt', 'Cr Amt', 'Running Balance'],
          ['2025-05-02', 'NEFT/ICIC0009/SALARY CREDIT', 0, 95000, 195000],
          ['2025-06-15', 'SAVINGS INT CREDIT Q1', 0, 24500, 219500],
          ['2025-07-01', 'UPI/RENT EXPENSE', 5000, 0, 214500],
        ],
      },
    ]);
    const res = await processMultiFileDocumentBatch(
      [{ fileName: 'ThirdParty_Bank_MultiSheet.xlsx', buffer: buf }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const doc = res.newRecords[0];
    assert.equal(doc.documentCategory, 'BankStatement');
    assert.equal(doc.pan, 'AAACA1111A');
    assert.equal(doc.extractedTables!.length, 2);
    assert.equal(doc.extractedFinancials.bankCreditsTotal, 119500);
    assert.equal(doc.extractedFinancials.bankDebitsTotal, 5000);
    assert.equal(doc.extractedFinancials.interestIncome, 24500);
    assert.equal(doc.qualityReport!.pagesOrSheetsProcessed, 2);
  });

  // SCENARIO 23 (Matrix #8): CSV with quoted currency values & TSV tab-delimited statement
  await test('Scenario 23 (Matrix #8): Quoted CSV & Tab-delimited TSV parse numeric cells without comma corruption', async () => {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '2025-04-10,"NEFT/ABC/DIVIDEND PAYOUT","0","18,500.00","1,18,500.00"',
      '2025-05-12,"FD INTEREST CREDIT","0","22,000.00","1,40,500.00"',
    ].join('\n');
    const tsv = [
      'Txn Date\tParticulars\tWithdrawal\tDeposit\tClosing Balance',
      '2025-04-15\tRTGS VENDOR PAYMENT\t40000\t0\t60000',
      '2025-04-20\tCLIENT RECEIPT\t0\t125000\t185000',
    ].join('\n');
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'ABC_Bank.csv', buffer: makeTextBuf(csv) },
        { fileName: 'XYZ_Ledger.tsv', buffer: makeTextBuf(tsv) },
      ],
      { selectedClientCode: 'ABC-01', uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    assert.equal(res.newRecords[0].detectedFormat, 'CSV');
    assert.equal(res.newRecords[0].extractedFinancials.bankCreditsTotal, 40500);
    assert.equal(res.newRecords[1].detectedFormat, 'TSV');
    assert.equal(res.newRecords[1].extractedFinancials.bankCreditsTotal, 125000);
    assert.equal(res.newRecords[1].extractedFinancials.bankDebitsTotal, 40000);
  });

  // SCENARIO 24 (Matrix #9): Structured XML extraction + XXE DOCTYPE/ENTITY security block
  await test('Scenario 24 (Matrix #9): Structured XML extracts amounts/records cleanly & blocks XXE DOCTYPE', async () => {
    const cleanXml = `<?xml version="1.0" encoding="UTF-8"?>
<ITR_Extract>
  <PAN>BBBCB2222B</PAN>
  <AssessmentYear>2026-27</AssessmentYear>
  <Deductor>
    <DeductorName>Zenith Cloud Pvt Ltd</DeductorName>
    <TAN>BLRZ99887C</TAN>
    <Section>194J</Section>
    <AmountPaid>420000</AmountPaid>
    <TDSDeposited>42000</TDSDeposited>
  </Deductor>
</ITR_Extract>`;
    const xxeXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>`;
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'XYZ_26AS_Export.xml', buffer: makeTextBuf(cleanXml) },
        { fileName: 'Malicious_XXE.xml', buffer: makeTextBuf(xxeXml) },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const xmlDoc = res.newRecords[0];
    const xxeDoc = res.newRecords[1];
    assert.equal(xmlDoc.detectedFormat, 'XML');
    assert.equal(xmlDoc.pan, 'BBBCB2222B');
    assert.ok((xmlDoc.extractedTables?.length || 0) >= 1);
    assert.equal(xxeDoc.extractionStatus, 'Failed');
    assert.ok(res.errorEntries.some((e) => e.errorCategory === 'Security Blocked'));
  });

  // SCENARIO 25 (Matrix #10): Word .docx with structured tax table + .doc recovery
  await test('Scenario 25 (Matrix #10): Word .docx table & legacy .doc extract structured tax & entity fields', async () => {
    const docxBuf = await makeDocxBuffer(
      [
        'FORM 16A TDS SUMMARY CERTIFICATE',
        'PAN of Deductee: AAACA1111A Assessment Year: 2026-27',
        'Deductor TAN: DELA11111A',
      ],
      [
        ['Deductor', 'Section', 'Payment Date', 'Gross Amount', 'TDS Deposited'],
        ['Acme Legal LLP', '194J', '2025-08-18', '350000', '35000'],
      ]
    );
    const docBuf = makeTextBuf('FORM 26AS STATEMENT PAN AAACA1111A AY 2026-27 Total TDS Deposited: 35000');
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'ABC_Certificate.docx', buffer: docxBuf },
        { fileName: 'ABC_LegacySummary.doc', buffer: docBuf },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const docxRec = res.newRecords[0];
    const docRec = res.newRecords[1];
    assert.equal(docxRec.detectedFormat, 'DOCX');
    assert.equal(docxRec.pan, 'AAACA1111A');
    assert.ok((docxRec.extractedTables?.length || 0) >= 1);
    assert.equal(docxRec.extractedFinancials.tdsAmount, 35000);
    assert.equal(docRec.detectedFormat, 'DOC');
    assert.equal(docRec.pan, 'AAACA1111A');
  });

  // SCENARIO 26 (Matrix #11): HTML portal export with table rows
  await test('Scenario 26 (Matrix #11): HTML portal download extracts clean <table> rows and amounts', async () => {
    const html = `<!DOCTYPE html><html><body>
      <h2>Form 26AS Portal Export</h2>
      <p>PAN: CCCPC3333C | Assessment Year: 2026-27</p>
      <table>
        <thead><tr><th>Deductor</th><th>TAN</th><th>Section</th><th>Amount Paid</th><th>TDS Deposited</th></tr></thead>
        <tbody>
          <tr><td>Kite Infra Ltd</td><td>MUMK11223A</td><td>194C</td><td>900000</td><td>18000</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const res = await processMultiFileDocumentBatch(
      [{ fileName: 'PQR_Portal_26AS.html', mimeType: 'text/html', buffer: makeTextBuf(html) }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const doc = res.newRecords[0];
    assert.equal(doc.detectedFormat, 'HTML');
    assert.equal(doc.documentCategory, 'Form26AS');
    assert.equal(doc.pan, 'CCCPC3333C');
    assert.equal(doc.extractedTables!.length, 1);
    assert.equal(doc.extractedFinancials.tdsAmount, 18000);
  });

  // SCENARIO 27 (Matrix #12): Scanned PDF without OCR -> OCR / Review Required; with OCR -> Extracted
  await test('Scenario 27 (Matrix #12): Scanned PDF without OCR stays OCR/Review Required; with OCR extracts structured profile', async () => {
    const scannedBuf = makeScannedEmptyPdfBuffer();
    const noOcr = await processMultiFileDocumentBatch(
      [{ fileName: 'Scanned_Form16_Raw.pdf', mimeType: 'application/pdf', buffer: scannedBuf }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    assert.equal(noOcr.newRecords[0].extractionStatus, 'OCR / Review Required');
    assert.equal(noOcr.newRecords[0].confidenceLevel, 'Low');

    const withOcr = await processMultiFileDocumentBatch(
      [{ fileName: 'Scanned_Form16_OCR.pdf', mimeType: 'application/pdf', buffer: scannedBuf }],
      {
        uploaderName: 'CA Reviewer',
        clients: CLIENTS,
        ocrFallback: async () => ({
          text: [
            'FORM NO. 16 PART B',
            'PAN of the Employee: AAACA1111A Assessment Year: 2026-27',
            'Employer TAN: DELA11111A',
            'Gross Salary: 1100000',
            'Total Tax Deducted: 88000',
          ].join('\n'),
          detectedPan: 'AAACA1111A',
        }),
      }
    );
    const ocrDoc = withOcr.newRecords[0];
    assert.equal(ocrDoc.documentCategory, 'Form16');
    assert.equal(ocrDoc.pan, 'AAACA1111A');
    assert.equal(ocrDoc.extractedFinancials.salaryIncome, 1100000);
    assert.equal(ocrDoc.extractedFinancials.tdsAmount, 88000);
  });

  // SCENARIO 28 (Matrix #13): Raster Image (PNG) with and without OCR fallback
  await test('Scenario 28 (Matrix #13): Image upload extracts via OCR fallback & flags OCR/Review Required without OCR', async () => {
    const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).buffer;
    const withoutOcr = await processMultiFileDocumentBatch(
      [{ fileName: 'Interest_Slip.png', mimeType: 'image/png', buffer: pngMagic }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    assert.equal(withoutOcr.newRecords[0].detectedFormat, 'IMAGE');
    assert.equal(withoutOcr.newRecords[0].extractionStatus, 'OCR / Review Required');

    const withOcr = await processMultiFileDocumentBatch(
      [{ fileName: 'Interest_Slip_OCR.png', mimeType: 'image/png', buffer: pngMagic }],
      {
        uploaderName: 'CA Reviewer',
        clients: CLIENTS,
        ocrFallback: async () => ({
          text: 'HDFC BANK INTEREST CERTIFICATE\nPAN: BBBCB2222B Assessment Year: 2026-27\nSavings Bank Interest Earned: 34500',
          detectedPan: 'BBBCB2222B',
        }),
      }
    );
    assert.equal(withOcr.newRecords[0].extractionStatus, 'Extracted');
    assert.equal(withOcr.newRecords[0].documentCategory, 'InterestCertificate');
    assert.equal(withOcr.newRecords[0].extractedFinancials.interestIncome, 34500);
  });

  // SCENARIO 29 (Matrix #14): Password-protected PDF state + retry unlock
  await test('Scenario 29 (Matrix #14): Encrypted PDF reports Password Required & resolves cleanly on unlocked retry', async () => {
    const encRes = await processMultiFileDocumentBatch(
      [{ fileName: 'Protected_AIS.pdf', mimeType: 'application/pdf', buffer: makeEncryptedMinimalPdfBuffer() }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const encDoc = encRes.newRecords[0];
    assert.equal(encDoc.extractionStatus, 'Password Required');
    assert.equal(encDoc.isEncryptedPdf, true);
    assert.ok(encRes.errorEntries.some((e) => e.errorCategory === 'Encrypted / Password Required'));

    const unlockedPdf = makePdfBufferFromLines([
      'ANNUAL INFORMATION STATEMENT (AIS)',
      'PAN: AAACA1111A Assessment Year: 2026-27',
      'SFT-016 Interest from Savings/FD HDFC Bank 42000 4200',
    ]);
    const retryRes = await retryFailedDocumentRecord({
      record: encDoc,
      actorName: 'CA Reviewer',
      clients: CLIENTS,
      overrideBuffer: unlockedPdf,
    });
    assert.equal(retryRes.updatedRecord.extractionStatus, 'Extracted');
    assert.equal(retryRes.updatedRecord.pan, 'AAACA1111A');
  });

  // SCENARIO 30 (Matrix #15): Extension-mismatched file (HTML table saved as .xls & PDF saved as .txt)
  await test('Scenario 30 (Matrix #15): Magic-byte sniffer overrides misleading .xls/.txt file extensions', async () => {
    const htmlAsXls = `<html><body><p>PAN: AAACA1111A AY: 2026-27</p><table><tr><th>Date</th><th>Description</th><th>Credit</th></tr><tr><td>2025-05-01</td><td>NEFT INTEREST CREDIT</td><td>19500</td></tr></table></body></html>`;
    const pdfAsTxt = makePdfBufferFromLines([
      'INCOME TAX DEPARTMENT PAN CARD',
      'Permanent Account Number: BBBCB2222B',
      'Name: XYZ Consultants',
    ]);
    const res = await processMultiFileDocumentBatch(
      [
        { fileName: 'Portal_Export_Misnamed.xls', buffer: makeTextBuf(htmlAsXls) },
        { fileName: 'Misnamed_PAN.txt', buffer: pdfAsTxt },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    assert.equal(res.newRecords[0].detectedFormat, 'HTML');
    assert.ok(res.newRecords[0].extensionMismatchNote);
    assert.equal(res.newRecords[1].detectedFormat, 'PDF');
    assert.ok(res.newRecords[1].extensionMismatchNote);
    assert.equal(res.newRecords[1].pan, 'BBBCB2222B');
  });

  // SCENARIO 31 (Matrix #16): Multi-page PDF reads all pages cleanly
  await test('Scenario 31 (Matrix #16): Multi-page PDF extracts figures spanning Page 1, Page 2, and Page 3', async () => {
    const multiPageBuf = makeMultiPagePdfBuffer([
      ['FORM 26AS ANNUAL TAX STATEMENT', 'PAN: AAACA1111A Assessment Year: 2026-27'],
      ['PART A Details of Tax Deducted', 'Alpha Tech Ltd DELA11111A 194J 200000 20000 20000'],
      ['PART C Tax Paid Challan', '0210456 2025-09-15 00123 Advance Tax 80000'],
    ]);
    const res = await processMultiFileDocumentBatch(
      [{ fileName: 'ABC_3Page_26AS.pdf', mimeType: 'application/pdf', buffer: multiPageBuf }],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const doc = res.newRecords[0];
    assert.equal(doc.documentCategory, 'Form26AS');
    assert.ok((doc.qualityReport?.pagesOrSheetsProcessed || 0) >= 3);
    assert.equal(doc.extractedFinancials.tdsAmount, 20000);
    assert.equal(doc.extractedFinancials.advanceSelfTax, 80000);
  });

  // SCENARIO 32 (Matrix #17): Supporting Docs (Interest Cert 24(b), Capital Gains, Challan 280, Salary Slip, 80G Proof, Foreign FTC)
  await test('Scenario 32 (Matrix #17): All supporting tax certificate & schedule categories classify and extract accurately', async () => {
    const docs: UploadedRawFileInput[] = [
      {
        fileName: 'Housing_Interest_Cert_24b.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'HOUSING LOAN INTEREST CERTIFICATE SECTION 24(B)',
          'HDFC Home Finance PAN: AAACA1111A Assessment Year: 2026-27',
          'Housing Loan Interest Paid u/s 24(b): 185000',
          'Principal Repaid u/s 80C: 110000',
        ]),
      },
      {
        fileName: 'Zerodha_Capital_Gains_PL.csv',
        buffer: makeTextBuf('Date,Script,Type,Gain Loss\n2025-07-10,TCS EQ,STCG,64000\n2025-09-12,INFY EQ,LTCG,145000'),
      },
      {
        fileName: 'Challan_280_AdvanceTax.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'CHALLAN NO. ITNS 280',
          'PAN: AAACA1111A Assessment Year: 2026-27',
          'BSR Code: 0210456 Date of Deposit: 15-12-2025',
          'Minor Head: 100 Advance Tax',
          'Total Amount Deposited: 150000',
        ]),
      },
      {
        fileName: 'Salary_Payslip_Mar2026.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'MONTHLY SALARY PAYSLIP',
          'Employee PAN: BBBCB2222B Assessment Year: 2026-27',
          'Basic Pay: 75000 HRA: 25000 Gross Salary: 120000',
          'TDS Deducted: 14000',
        ]),
      },
      {
        fileName: 'Section_80G_Donation_Receipt.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'DONATION RECEIPT UNDER SECTION 80G',
          'Donor PAN: AAACA1111A Assessment Year: 2026-27',
          'Trust Name: Seva Relief Trust',
          'Donation Amount: 50000',
        ]),
      },
      {
        fileName: 'Form_67_Foreign_FTC.pdf',
        mimeType: 'application/pdf',
        buffer: makePdfBufferFromLines([
          'FORM NO. 67 STATEMENT OF FOREIGN INCOME AND FTC',
          'PAN: CCCPC3333C Assessment Year: 2026-27 Country: USA',
          'Foreign Income Offered to Tax: 500000',
          'Foreign Tax Paid: 75000 DTAA Section 90',
        ]),
      },
    ];
    const res = await processMultiFileDocumentBatch(docs, { uploaderName: 'CA Reviewer', clients: CLIENTS });
    assert.equal(res.newRecords.length, 6);
    assert.equal(res.newRecords[0].documentCategory, 'InterestCertificate');
    assert.equal(res.newRecords[0].supportingExtract!.housingLoanInterest24b, 185000);
    assert.equal(res.newRecords[1].documentCategory, 'CapitalGainsStatement');
    assert.ok((res.newRecords[1].extractedFinancials.capitalGainsIncome || 0) >= 209000);
    assert.equal(res.newRecords[2].documentCategory, 'TaxChallan');
    assert.equal(res.newRecords[2].extractedFinancials.advanceSelfTax, 150000);
    assert.equal(res.newRecords[3].documentCategory, 'SalarySlip');
    assert.equal(res.newRecords[3].extractedFinancials.salaryIncome, 120000);
    assert.equal(res.newRecords[4].documentCategory, 'InvestmentProof');
    assert.equal(res.newRecords[4].extractedFinancials.chapterViaDeductions, 50000);
    assert.equal(res.newRecords[5].documentCategory, 'ForeignIncomeFTC');
    assert.equal(res.newRecords[5].supportingExtract!.foreignTaxPaid, 75000);
  });

  // SCENARIO 33 (Matrix #18): Verbatim Original vs Interpreted Transactions table verification
  await test('Scenario 33 (Matrix #18): Interpreted transactions preserve verbatim originalDescription with semantic tax interpretation', async () => {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '2025-05-01,"NEFT/INB/HDFC/INT ON SAVINGS ACC 8812",0,14250,114250',
      '2025-06-10,"ACH/INFOSYS DIV FINAL FY25",0,9800,124050',
    ].join('\n');
    const res = await processMultiFileDocumentBatch(
      [{ fileName: 'ABC_Bank_Interpret.csv', buffer: makeTextBuf(csv) }],
      { selectedClientCode: 'ABC-01', uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const txns = res.newRecords[0].interpretedTransactions || [];
    assert.equal(txns.length, 2);
    assert.equal(txns[0].originalDescription, 'NEFT/INB/HDFC/INT ON SAVINGS ACC 8812');
    assert.notEqual(txns[0].interpretedDescription, txns[0].originalDescription);
    assert.ok(/interest/i.test(txns[0].transactionCategory));
    assert.equal(txns[1].originalDescription, 'ACH/INFOSYS DIV FINAL FY25');
    assert.equal(txns[1].transactionCategory, 'Dividend Income');
  });

  // SCENARIO 34 (Matrix #19): Extraction Quality Report math balance verification
  await test('Scenario 34 (Matrix #19): Quality Report flags 26AS Tax Deducted vs Deposited variance cleanly', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'ABC_26AS_Variance.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM 26AS ANNUAL TAX STATEMENT',
            'PAN: AAACA1111A Assessment Year: 2026-27',
            'Delta Logistics Ltd DELA77777D 194C 500000 10000 6000',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const qr = res.newRecords[0].qualityReport;
    assert.ok(qr);
    assert.equal(qr!.mathValidationResult, 'Variance Detected');
    assert.ok(qr!.mathValidationDetail.includes('4,000') || qr!.mathValidationDetail.includes('Deposited'));
  });

  // SCENARIO 35 (Matrix #20): Strict sync-gating (OCR / Review Required & Password Required never auto-commit to Tax Return)
  await test('Scenario 35 (Matrix #20): Partial, OCR/Review Required, and Password Required docs never auto-commit to Tax Return', async () => {
    const batch = await processMultiFileDocumentBatch(
      [
        { fileName: 'ABC_ScanOnly.pdf', mimeType: 'application/pdf', buffer: makeScannedEmptyPdfBuffer() },
        { fileName: 'ABC_Locked.pdf', mimeType: 'application/pdf', buffer: makeEncryptedMinimalPdfBuffer() },
      ],
      { selectedClientCode: 'ABC-01', uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const st = blankState();
    st.clients = CLIENTS;
    st.documentIntelligenceRecords = batch.newRecords;
    const synced = syncCleanBatchRecordsToState({
      state: st,
      docIds: batch.newRecords.map((r) => r.docId),
      actorName: 'CA Reviewer',
    });
    assert.equal(synced.syncedCount, 0);
    assert.equal((synced.nextState.taxComputations || []).length, 0);
    assert.ok(batch.newRecords.every((r) => (r.qualityReport?.autoPostBlockedReasons.length || 0) > 0));
  });

  // SCENARIO 36 (Matrix #21): Cross-source AIS vs TIS vs 26AS vs Form 16A vs Interest Cert reconciliations
  await test('Scenario 36 (Matrix #21): Cross-source reconciliation evaluates AIS vs TIS vs 26AS vs Form16A/InterestCert', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'ABC_AIS_Recon.json',
          buffer: makeTextBuf(
            JSON.stringify({
              aisData: {
                pan: 'AAACA1111A',
                assessmentYear: '2026-27',
                tdsTcsSummary: { totalTdsDeposited: 60000 },
                sftInformation: [{ infoCode: 'SFT-016', description: 'Interest', reportedValue: 50000, tdsAmount: 5000 }],
              },
            })
          ),
        },
        {
          fileName: 'ABC_26AS_Recon.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM 26AS ANNUAL TAX STATEMENT',
            'PAN: AAACA1111A Assessment Year: 2026-27',
            'Alpha Ltd DELA99999A 194J 500000 50000 50000',
          ]),
        },
        {
          fileName: 'ABC_InterestCert_Recon.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FIXED DEPOSIT INTEREST CERTIFICATE',
            'PAN: AAACA1111A Assessment Year: 2026-27',
            'Total Interest Paid: 50000',
          ]),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: CLIENTS }
    );
    const recons = buildDocumentReconciliations(res.newRecords, []);
    const tdsLine = recons.find((r) => r.metricLabel.includes('TDS'));
    const intLine = recons.find((r) => r.metricLabel.includes('Interest'));
    assert.ok(tdsLine);
    assert.equal(tdsLine!.status, 'Amount Variance');
    assert.equal(tdsLine!.varianceAmount, 10000);
    assert.ok(intLine);
    assert.equal(intLine!.aisAmount, 50000);
    assert.equal(intLine!.form16OrBankAmount, 50000);
    assert.equal(intLine!.status, 'Matched');
  });

  // SCENARIO 37 (Matrix #22): Multi-client + multi-AY batch (Act 1961 AY 2025-26 & Act 2025 TY 2026-27 / AY 2027-28)
  await test('Scenario 37 (Matrix #22): Multi-client & multi-AY batch cleanly isolates Act 1961 (AY 2025-26) vs Act 2025 (TY 2026-27 / AY 2027-28)', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'ClientA_2025_26.json',
          buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'AAACA1111A', assessmentYear: '2025-26', tdsTcsSummary: { totalTdsDeposited: 35000 } } })),
        },
        {
          fileName: 'ClientB_2027_28.json',
          buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'BBBCB2222B', assessmentYear: '2027-28', tdsTcsSummary: { totalTdsDeposited: 88000 } } })),
        },
        {
          fileName: 'ClientC_2026_27_TY.json',
          buffer: makeTextBuf(JSON.stringify({ aisData: { pan: 'CCCPC3333C', taxYear: '2026-27', tdsTcsSummary: { totalTdsDeposited: 12000 } } })),
        },
      ],
      { uploaderName: 'CA Partner', clients: CLIENTS }
    );
    assert.equal(res.newRecords.length, 3);
    assert.equal(res.newRecords[0].clientCode, 'ABC-01');
    assert.equal(res.newRecords[0].governingAct, 'ACT_1961');
    assert.equal(res.newRecords[1].clientCode, 'XYZ-02');
    assert.equal(res.newRecords[1].governingAct, 'ACT_2025');
    assert.equal(res.newRecords[2].clientCode, 'PQR-03');
    assert.equal(res.newRecords[2].governingAct, 'ACT_2025');
    const recons = buildDocumentReconciliations(res.newRecords, []);
    assert.ok(recons.some((r) => r.clientCode === 'ABC-01' && r.ay === '2025-26'));
    assert.ok(recons.some((r) => r.clientCode === 'XYZ-02' && r.ay === '2027-28'));
    assert.ok(recons.some((r) => r.clientCode === 'PQR-03' && r.ay === '2027-28'));
  });

  // SCENARIO 38: Auto-client creation + full ITR/Workbook/Vault sync + Form 16 zero double Sec 16(ia) deduction
  await test('Scenario 38: Auto-creates ClientMaster & syncs full headSchedules, CanonicalItrReturn, Challan 280 & Vault without double Sec 16(ia)', async () => {
    const f16Res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'NewAssessee_Form16_2025_26.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM NO. 16 PART A AND PART B CERTIFICATE u/s 203',
            'Name of Employee: Riya Deshmukh',
            'PAN of Employee: DDDRD4444D',
            'TAN of Deductor: MUMR12345B',
            'Employer: Apex Fintech Pvt Ltd',
            'Assessment Year: 2026-27',
            'Gross Salary Sec 17(1): 1200000',
            'Standard Deduction u/s 16(ia): 75000',
            'Deductions under Chapter VI-A Total: 150000',
            'Total Tax Deducted: 92000',
          ]),
        },
        {
          fileName: 'NewAssessee_26AS_2025_26.pdf',
          mimeType: 'application/pdf',
          buffer: makePdfBufferFromLines([
            'FORM 26AS ANNUAL TAX STATEMENT',
            'Name of Assessee: Riya Deshmukh',
            'PAN: DDDRD4444D Assessment Year: 2026-27',
            'Apex Fintech Pvt Ltd MUMR12345B 192 1200000 92000 92000',
            'Part B TCS Collector: Luxury Motors Ltd MUML99999Z 206C 1500000 15000 15000',
            'Part C Advance Tax BSR 0220145 Date 15-03-2026 Challan 00412 Amount 25000',
          ]),
        },
      ],
      { uploaderName: 'CA Partner', clients: [] }
    );

    const st = blankState();
    st.clients = [];
    st.deductors = [];
    st.documentIntelligenceRecords = f16Res.newRecords;

    const synced = syncCleanBatchRecordsToState({
      state: st,
      docIds: f16Res.newRecords.map((r) => r.docId),
      actorName: 'CA Partner',
      autoCreateClientFromPan: true,
    });

    assert.equal(synced.syncedCount, 2);
    assert.equal(synced.createdClients.length, 1);
    const createdCode = synced.createdClients[0].code;
    assert.equal(synced.nextState.clients?.length, 1);
    assert.equal(synced.nextState.clients?.[0].pan, 'DDDRD4444D');
    assert.ok(synced.nextState.deductors?.some((d) => d.code === createdCode));

    const comp = (synced.nextState.taxComputations || []).find((c) => c.code === createdCode);
    assert.ok(comp);
    // Gross 12,00,000 stored cleanly before Sec 16(ia) so computeOldVsNewTax deducts 75k once (never double-deducted to 10,50,000)
    assert.equal(comp!.salaryIncome, 1200000);
    assert.equal(comp!.headSchedules?.salary?.basicAndAllowances, 1200000);
    const taxEval = computeOldVsNewTax(comp!);
    assert.equal(taxEval.newStandardDeduction, 75000);
    assert.equal(taxEval.newTaxableIncome, 1125000);
    assert.equal(comp!.tcsCollected, 15000);
    assert.ok((comp!.advanceTaxPaid || 0) >= 25000);

    // Canonical ITR Return + ITR Filing + Central Document Vault populated
    const canonKeys = Object.keys(synced.nextState.canonicalItrReturns || {}).filter((k) =>
      k.startsWith(`${createdCode}|`)
    );
    assert.ok(canonKeys.length >= 1);
    const canon = synced.nextState.canonicalItrReturns![canonKeys[0]];
    assert.equal(canon.salary.salary17_1, 1200000);
    assert.ok(canon.tdsRows.length >= 1);
    assert.ok((synced.nextState.itrFilings || []).some((f) => f.code === createdCode));
    assert.ok((synced.nextState.centralDocuments || []).filter((d) => d.clientCode === createdCode && !d.isArchived).length >= 2);
    assert.ok((synced.nextState.documentAuditLogs || []).length >= 2);
  });

  // SCENARIO 39: Master Workbook credits split excludes advance/SA/TCS/FTC from tdsDeducted
  await test('Scenario 39: Master Tax Workbook credits split preserves exact TDS, TCS, Advance Tax, and FTC without double-counting', () => {
    const st = blankState();
    const wb = createDefaultMasterWorkbookInput({
      client: {
        id: 'c-1',
        clientId: 'CLI-SPLIT',
        code: 'CLI-SPLIT',
        name: 'Split Credit Client',
        tradeName: 'Split Credit Client',
        pan: 'EEEEE5555E',
        tan: '',
        gstin: '',
        constitution: 'Individual',
        category: 'Individual / HUF',
        email: '',
        phone: '',
        address: '',
        state: 'Maharashtra',
        stateCode: '27',
        pinCode: '400001',
        active: true,
        suitesActive: { incometax: true, tds: true, gst: false, accounting: false, audit: false, banking: false, payroll: false },
        updatedAt: new Date().toISOString(),
      } as unknown as ClientMaster,
      comp: {
        id: 'cmp-1',
        code: 'CLI-SPLIT',
        fy: '2025-26',
        assesseeName: 'Split Credit Client',
        pan: 'EEEEE5555E',
        category: 'Individual (<60)',
        salaryIncome: 900000,
        housePropertyIncome: 0,
        businessIncome: 0,
        capitalGains: 0,
        otherSources: 20000,
        deductions80C: 150000,
        deductions80D: 25000,
        deductionsOther: 0,
        tdsAndAdvanceTax: 145000, // 80,000 TDS + 15,000 TCS + 30,000 Adv + 10,000 SA + 10,000 FTC
        advanceTaxPaid: 30000,
        selfAssessmentTax: 10000,
        tcsCollected: 15000,
        foreignTaxCredit: 10000,
        interest234A: 0,
        interest234B: 0,
        interest234C: 0,
        recommendedRegime: 'New',
        oldRegimeTax: 85000,
        newRegimeTax: 60000,
        notes: 'Test split credit computation',
        updatedAt: new Date().toISOString(),
      },
      fy: '2025-26',
      ty: '2026-27',
    });
    assert.equal(wb.creditsAndInterest.tdsDeducted, 80000);
    assert.equal(wb.creditsAndInterest.tcsCollected, 15000);
    assert.equal(wb.creditsAndInterest.advanceTaxPaid, 30000);
    assert.equal(wb.creditsAndInterest.selfAssessmentTaxPaid, 10000);
    assert.equal(wb.creditsAndInterest.foreignTaxCreditForm67, 10000);
    void st;
  });

  // SCENARIO 40: Vault-only archiving on unverified/encrypted valid-PAN docs keeps Tax Computations clean & reconciles Vault summary counts
  await test('Scenario 40: Auto-client with encrypted/OCR doc creates Vault Pending Review entry without contaminating Tax Computations', async () => {
    const res = await processMultiFileDocumentBatch(
      [
        {
          fileName: 'FFFRF6666F_Locked_26AS.pdf',
          mimeType: 'application/pdf',
          buffer: makeEncryptedMinimalPdfBuffer(),
        },
      ],
      { uploaderName: 'CA Reviewer', clients: [] }
    );
    // Inject detected PAN metadata on encrypted filename test doc
    res.newRecords[0].pan = 'FFFRF6666F';
    res.newRecords[0].extractedTaxpayerName = 'Vikram Rao';

    const st = blankState();
    st.clients = [];
    st.documentIntelligenceRecords = res.newRecords;
    const synced = syncCleanBatchRecordsToState({
      state: st,
      docIds: [res.newRecords[0].docId],
      actorName: 'CA Reviewer',
      autoCreateClientFromPan: true,
    });
    assert.equal(synced.syncedCount, 0);
    assert.equal((synced.nextState.taxComputations || []).length, 0);
    assert.equal(synced.createdClients.length, 1);
    const activeVault = (synced.nextState.centralDocuments || []).filter((d) => !d.isArchived);
    assert.equal(activeVault.length, 1);
    assert.equal(activeVault[0].approvalStatus, 'Pending Review');

    // Verify Governance Summary reconciliation invariant: active === approved/verified + pending + rejected
    const verified = activeVault.filter((d) => d.approvalStatus === 'Approved').length;
    const rejected = activeVault.filter((d) => d.approvalStatus === 'Rejected').length;
    const pending = activeVault.filter((d) => d.approvalStatus !== 'Approved' && d.approvalStatus !== 'Rejected').length;
    assert.equal(activeVault.length, verified + pending + rejected);
    assert.equal(pending, 1);
  });

  console.log(`\nDOCUMENT INTELLIGENCE MULTI-FILE TESTS: ${passed}/40 passed.`);
  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
}

void runTests();
