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

  console.log(`\nDOCUMENT INTELLIGENCE MULTI-FILE TESTS: ${passed}/15 passed.`);
  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
}

void runTests();
