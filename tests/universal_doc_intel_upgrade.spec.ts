import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  applyBatchManualCorrectionsToDocRecord,
  buildDocumentReconciliations,
  processMultiFileDocumentBatch,
  syncCleanBatchRecordsToState,
  UploadedRawFileInput,
} from '../src/utils/documentIntelligenceEngine';
import { inspectExcelWorkbookComprehensive } from '../src/utils/excelWorkbookInspector';
import {
  buildClientDocumentRequestDraft,
  buildMasterDocumentIntelligenceReport,
  evaluateClientDocumentCompletenessMatrix,
} from '../src/utils/documentDomainVerificationEngine';
import {
  isSafeZipEntryPath,
  MAX_ARCHIVE_ENTRIES,
  unpackSuiteFiles,
} from '../src/utils/suiteUploadKit';
import { blankState } from '../src/utils/tds';
import { AppState, ClientMaster } from '../src/types';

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

async function runTests() {
  // 1. >30-page PDF parsed completely without 25-page cutoff
  await test('Parses 32-page PDF across all pages without 25-page truncation', async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    for (let i = 1; i <= 32; i++) {
      const page = pdfDoc.addPage([595, 842]);
      const line =
        i === 1
          ? 'FORM 26AS ANNUAL TAX STATEMENT PAN ABCDE1234F Assessment Year 2026-27'
          : i === 32
          ? 'PAGE32_FINAL_TRAILER Total TDS Deposited 94500'
          : `Section 194A Interest Credit Entry Page ${i} Amount 1000 TDS 100`;
      page.drawText(line, { x: 40, y: 780, size: 11, font });
    }
    const pdfBytes = await pdfDoc.save();
    const buf = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer;

    const batchRes = await processMultiFileDocumentBatch(
      [{ fileName: '32page_26AS.pdf', mimeType: 'application/pdf', sizeBytes: buf.byteLength, buffer: buf }],
      {
        uploaderName: 'Test CA',
        clients: [],
        existingRecords: [],
      }
    );

    assert.equal(batchRes.newRecords.length, 1);
    const rec = batchRes.newRecords[0];
    assert.ok((rec.qualityReport?.pagesOrSheetsProcessed || 0) >= 32, 'Expected >= 32 pages processed');
  });

  // 2. Multi-sheet Excel inspected via ExcelJS with formulas, evaluated values, cell refs, and hidden rows
  await test('ExcelJS comprehensive inspector preserves multiple sheets, formulas, evaluated values & hidden rows', async () => {
    const wb = new ExcelJS.Workbook();
    const s1 = wb.addWorksheet('Summary');
    s1.addRow(['Account Head', 'Amount']);
    s1.addRow(['Salary Income', 850000]);
    s1.addRow(['Interest Income', 45000]);
    const totalRow = s1.addRow(['Gross Total', { formula: 'SUM(B2:B3)', result: 895000 }]);
    assert.ok(totalRow);

    const s2 = wb.addWorksheet('BankLedger');
    s2.addRow(['Date', 'Particulars', 'Credit', 'Debit']);
    const rHidden = s2.addRow(['2025-05-01', 'SECRET ADJUSTMENT ENTRY', 50000, 0]);
    rHidden.hidden = true;
    s2.addRow(['2025-05-10', 'INTEREST CREDIT SBI', 15000, 0]);

    const rawOut = await wb.xlsx.writeBuffer();
    const ab = rawOut instanceof ArrayBuffer ? rawOut : (rawOut as Uint8Array).buffer.slice((rawOut as Uint8Array).byteOffset, (rawOut as Uint8Array).byteOffset + (rawOut as Uint8Array).byteLength) as ArrayBuffer;

    const inspected = await inspectExcelWorkbookComprehensive(ab);
    assert.equal(inspected.worksheets.length, 2);
    assert.equal(inspected.worksheets[0].name, 'Summary');
    const summaryCells = inspected.worksheets[0].cellRefs.flat();
    const formulaCell = summaryCells.find((c) => c.address === 'B4');
    assert.ok(formulaCell, 'Expected cell B4 metadata');
    assert.ok(formulaCell.formula?.includes('SUM(B2:B3)'), 'Expected Excel formula preserved');
    assert.equal(formulaCell.evaluatedValue, '895000');

    const sheet2 = inspected.worksheets[1];
    assert.equal(sheet2.hiddenRowCount, 1, 'Expected 1 hidden row flagged');
  });

  // 3. >1,500-row CSV & >5,000-row Bank Statement parsed with zero truncation
  await test('Parses >5,000-row Bank Statement CSV without artificial row truncation', async () => {
    const lines = ['Date,Narration,Debit,Credit,Balance'];
    for (let i = 1; i <= 5120; i++) {
      const m = String(((i - 1) % 12) + 1).padStart(2, '0');
      const d = String(((i - 1) % 28) + 1).padStart(2, '0');
      lines.push(`2025-${m}-${d},NEFT TRANSFER REF ${i},0,100,${i * 100}`);
    }
    const csvBuf = new TextEncoder().encode(lines.join('\n')).buffer;
    const batchRes = await processMultiFileDocumentBatch(
      [{ fileName: 'HDFC_5120Rows.csv', mimeType: 'text/csv', sizeBytes: csvBuf.byteLength, buffer: csvBuf }],
      {
        uploaderName: 'Test CA',
        clients: [],
        existingRecords: [],
      }
    );
    const rec = batchRes.newRecords[0];
    assert.ok((rec.interpretedTransactions?.length || 0) >= 5120, `Expected >= 5120 transactions, got ${rec.interpretedTransactions?.length}`);
  });

  // 4. ZIP-slip & ZIP-bomb entry limit enforcement
  await test('Blocks ZIP-slip traversal and enforces MAX_ARCHIVE_ENTRIES cap', async () => {
    assert.equal(isSafeZipEntryPath('../../etc/passwd'), false);
    const bigZip = new JSZip();
    for (let i = 0; i < MAX_ARCHIVE_ENTRIES + 5; i++) {
      bigZip.file(`doc_${i}.csv`, 'a,b\n1,2');
    }
    const zipU8 = await bigZip.generateAsync({ type: 'uint8array' });
    const f = new File([zipU8.slice()], 'bomb.zip', { type: 'application/zip' });
    const unpacked = await unpackSuiteFiles([f], { allowedExtensions: ['csv'], unpackZip: true });
    assert.ok(unpacked.items.length <= MAX_ARCHIVE_ENTRIES);
    assert.ok(unpacked.skipped.some((s) => /ZIP-bomb protection cap|exceeding the/i.test(s.reason)));
  });

  // 5. 5-layer verification, 6-color provenance, manual edit -> YELLOW, completeness auto-recheck, approval-gated requests & DLP scrubbing
  await test('End-to-end 5-layer verification, 6-color provenance, DLP scrubbing, Completeness Matrix & Master Report A-G', async () => {
    const baseState = blankState();
    const client: ClientMaster = {
      clientId: 'CL-CL101',
      code: 'CL101',
      name: 'Arjun Mehta',
      tradeName: 'Arjun Mehta',
      pan: 'ABCDE1234F',
      tan: '',
      gstin: '',
      category: 'Individual / HUF',
      constitution: 'Individual',
      constitutionCategory: 'INDIVIDUAL',
      address: '',
      state: 'Maharashtra',
      pinCode: '',
      contactPerson: 'Arjun Mehta',
      mobile: '',
      email: 'arjun@example.com',
      dateOfIncorporation: '',
      active: true,
      archived: false,
      suitesActive: {
        incometax: true,
        gst: false,
        tds: false,
        accounting: true,
        banking: true,
      } as any,
      updatedAt: new Date().toISOString(),
    };
    const state: AppState = { ...baseState, clients: [client] };

    const aisPayload = JSON.stringify({
      pan: 'ABCDE1234F',
      assesseeName: 'Arjun Mehta',
      assessmentYear: '2026-27',
      apiSecretHint: 'password=SuperSecret123',
      salary: 1200000,
      interestIncome: 38000,
      tdsTotal: 112000,
      tdsTcsDetails: [
        {
          informationCode: 'TDS-192',
          category: 'Salary',
          description: 'Salary u/s 192',
          reportedValue: 1200000,
          tdsAmount: 110000,
        },
        {
          informationCode: 'TDS-194A',
          category: 'Interest',
          description: 'Interest other than securities',
          reportedValue: 38000,
          tdsAmount: 2000,
        },
      ],
    });
    const aisBuf = new TextEncoder().encode(aisPayload).buffer;

    const batchRes = await processMultiFileDocumentBatch(
      [{ fileName: 'AIS_ABCDE1234F_AY2627.json', mimeType: 'application/json', sizeBytes: aisBuf.byteLength, buffer: aisBuf }],
      {
        uploaderName: 'Senior CA',
        clients: state.clients || [],
        existingRecords: [],
      }
    );

    const doc = batchRes.newRecords[0];
    assert.equal(doc.clientCode, 'CL101');
    assert.ok((doc.dlpRedactionsCount || 0) >= 1, 'Expected DLP redaction count >= 1');
    assert.ok(!doc.rawJsonString?.includes('SuperSecret123'), 'Expected plaintext password scrubbed before saving');
    assert.ok(doc.verification5Layer && doc.verification5Layer.layers.length === 5, 'Expected 5 verification layers');
    assert.ok(doc.processingStage16, 'Expected 16-stage processing status');
    assert.equal(doc.fieldProvenance?.salaryIncome?.colorCode, 'BLUE');
    assert.equal(doc.fieldProvenance?.businessIncome?.colorCode, 'GREY');

    // Manual edit marks field YELLOW with editHistory
    const editedRes = applyBatchManualCorrectionsToDocRecord({
      record: doc,
      updates: { salaryIncome: '1250000' },
      editedBy: 'Partner CA',
      reason: 'Matched against signed Form 16 Part B',
      clients: state.clients || [],
    });
    assert.equal(editedRes.updatedRecord.fieldProvenance?.salaryIncome?.colorCode, 'YELLOW');
    assert.ok((editedRes.updatedRecord.fieldProvenance?.salaryIncome?.editHistory?.length || 0) >= 1);

    // Sync into AppState
    let nextState: AppState = {
      ...state,
      documentIntelligenceRecords: [editedRes.updatedRecord],
      documentReconciliations: buildDocumentReconciliations([editedRes.updatedRecord], []),
    };
    nextState = syncCleanBatchRecordsToState({
      state: nextState,
      docIds: [editedRes.updatedRecord.docId],
      actorName: 'Partner CA',
      autoCreateClientFromPan: true,
    }).nextState;

    // Completeness evaluates dynamic triggers (Salary + Interest => Form 16 & Interest Certificate required)
    const matrix = evaluateClientDocumentCompletenessMatrix({
      client,
      state: nextState,
      fy: '2025-26',
    });
    assert.ok(matrix.items.some((i) => i.documentType.includes('Interest Certificate') && i.status === 'Missing'));
    assert.ok(matrix.items.some((i) => i.documentType.includes('AIS / TIS') && i.status !== 'Missing'));

    // Approval-gated draft starts as 'Draft Generated'
    const draft = buildClientDocumentRequestDraft({ matrix, client, actorName: 'Partner CA' });
    assert.equal(draft.status, 'Draft Generated');

    // Master Intelligence Report Sections A-G never claims "100% accurate"
    const report = buildMasterDocumentIntelligenceReport({
      clientCode: 'CL101',
      state: nextState,
      actorName: 'Partner CA',
    });
    assert.ok(report.sectionBInventory.length >= 1);
    assert.ok(report.sectionCExtractedFinancials.length >= 1);
    assert.ok(!/100%\s*accura/i.test(JSON.stringify(report)), 'Report must never claim 100% accuracy');
  });

  console.log(`\nUniversal Document Intelligence Upgrade Tests: ${passed} passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
