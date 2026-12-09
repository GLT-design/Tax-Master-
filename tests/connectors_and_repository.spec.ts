import assert from 'node:assert/strict';
import { analyzeRepositoryDocumentFile } from '../src/utils/documentRepositoryEngine';
import {
  analyzeUploadedFileUniversal,
  applyUniversalImportCommit,
  rollbackUniversalImportBatch,
} from '../src/utils/universalImportEngine';
import { extractUniversalDocumentWithAi } from '../server/aiService';
import { blankState } from '../src/utils/tds';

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

function makeBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function makePdfBufferFromLines(lines: string[]): ArrayBuffer {
  const escaped = lines
    .map((l) => `(${l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')}) Tj T*`)
    .join('\n');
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

await test('Repository Analyzer routes ITR JSON with PAN, AY->FY & GTI metrics', () => {
  const itrJson = JSON.stringify({
    ITR: {
      ITR1: {
        PersonalInfo: { PAN: 'ABCDE1234F', AssesseeName: { FirstName: 'Ravi' } },
        PartB_TI: { GrossTotalIncome: 1450000 },
      },
    },
    AssessmentYear: 'AY 2026-27',
  });
  const res = analyzeRepositoryDocumentFile({
    fileName: 'ABCDE1234F_ITR1_AY2026-27.json',
    mimeType: 'application/json',
    bytes: makeBytes(itrJson),
    defaultFy: '2026-27',
  });
  assert.equal(res.suggestedSubfolder, '06');
  assert.equal(res.detectedPan, 'ABCDE1234F');
  assert.equal(res.suggestedFy, '2025-26');
  assert.ok(res.keyMetrics.some((m) => m.includes('14,50,000') || m.includes('1,450,000')));
  assert.ok(res.autoTags.includes('ITR'));
});

await test('Repository Analyzer routes GSTR-2B JSON with GSTIN & supplier group count', () => {
  const gstJson = JSON.stringify({
    gstin: '27AAACA1111A1Z1',
    data: { docdata: { b2b: [{ ctin: '27BBBCB2222B1Z2' }, { ctin: '27CCCCD3333C1Z3' }] } },
    fp: 'FY 2025-26',
  });
  const res = analyzeRepositoryDocumentFile({
    fileName: 'GSTR2B_Mar2026.json',
    mimeType: 'application/json',
    bytes: makeBytes(gstJson),
    defaultFy: '2026-27',
  });
  assert.equal(res.suggestedSubfolder, '05');
  assert.equal(res.detectedGstin, '27AAACA1111A1Z1');
  assert.equal(res.recordCount, 2);
  assert.ok(res.autoTags.includes('GST'));
});

await test('Repository Analyzer inspects Bank Statement CSV rows & FY', () => {
  const csv = [
    'Date,Narration,Debit,Credit,Balance,IFSC',
    '2025-05-12,NEFT VENDOR PAYMENT,45000,0,155000,HDFC0000123',
    '2025-05-14,CLIENT RECEIPT,0,120000,275000,HDFC0000123',
  ].join('\n');
  const res = analyzeRepositoryDocumentFile({
    fileName: 'HDFC_Bank_Statement_FY_2025-26.csv',
    mimeType: 'text/csv',
    bytes: makeBytes(csv),
    defaultFy: '2026-27',
  });
  assert.equal(res.suggestedSubfolder, '10');
  assert.equal(res.suggestedFy, '2025-26');
  assert.equal(res.recordCount, 2);
});

await test('Repository Analyzer inspects KYC PDF text stream for PAN & routes to 02', () => {
  const buf = makePdfBufferFromLines([
    'INCOME TAX DEPARTMENT',
    'Permanent Account Number Card',
    'PAN: AAACP9876K',
  ]);
  const res = analyzeRepositoryDocumentFile({
    fileName: 'PAN_Card_Scan.pdf',
    mimeType: 'application/pdf',
    bytes: new Uint8Array(buf),
    defaultFy: '2026-27',
  });
  assert.equal(res.detectedPan, 'AAACP9876K');
  assert.equal(res.suggestedSubfolder, '02');
});

await test('AI Extractor deterministic fallback works without GEMINI_API_KEY when textSnippet exists', async () => {
  const origKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const out = await extractUniversalDocumentWithAi({
      fileName: 'Acme_Bank_Statement.pdf',
      mimeType: 'application/pdf',
      suiteHint: 'banking',
      textSnippet: [
        'HDFC BANK STATEMENT FY 2025-26 PAN: AAACA4321D',
        '2025-04-10 | NEFT INVOICE RECEIPT | CR 85000 | BAL 185000',
        '2025-04-12 | OFFICE RENT | DR 25000 | BAL 160000',
      ].join('\n'),
    });
    assert.equal(out.targetSuite, 'banking');
    assert.equal(out.detectedPan, 'AAACA4321D');
    assert.ok(out.rows.length >= 2);
    assert.ok(out.extractedText.includes('HDFC BANK STATEMENT'));
  } finally {
    if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
  }
});

await test('Universal Import parses PDF/AI records contract & Banking commit auto-creates BankAccountRecord + lines with rollback', async () => {
  const state = blankState();
  state.clients = [];
  state.bankAccounts = [];
  state.bankStatementLines = [];

  const pdfBuf = makePdfBufferFromLines([
    'HDFC Bank Statement FY 2025-26',
    'Account Holder: Zenith Traders Pvt Ltd',
    'PAN: AAACZ5555B',
    '2025-06-01 NEFT Sales Credit 50000',
  ]);

  const session = await analyzeUploadedFileUniversal({
    fileName: 'Zenith_Bank_Jun2025.pdf',
    buffer: pdfBuf,
    mimeType: 'application/pdf',
    state,
    suiteHint: 'banking',
    clientCode: 'AUTO',
    fy: '2025-26',
    aiExtractFn: async () => ({
      success: true,
      detectedDocType: 'Bank Statement',
      targetSuite: 'banking',
      detectedPan: 'AAACZ5555B',
      detectedPeriod: '2025-26',
      summary: 'Extracted 2 bank rows for AAACZ5555B',
      records: [
        { date: '2025-06-01', narration: 'NEFT Sales', credit: 50000, debit: 0, balance: 50000 },
        { date: '2025-06-05', narration: 'Rent Paid', credit: 0, debit: 12000, balance: 38000 },
      ],
    }),
  });

  assert.equal(session.rows.length, 2);
  assert.ok(session.headers.includes('narration'));
  assert.ok(session.rawTextPreview.includes('AAACZ5555B'));

  const committed = applyUniversalImportCommit(state, session, 'Test CA');

  const committedClients = committed.nextState.clients || [];
  assert.equal(committedClients.length, 1);
  const resolvedCode = committedClients[0].code;
  assert.equal(committedClients[0].pan, 'AAACZ5555B');
  assert.equal((committed.nextState.bankAccounts || []).length, 1);
  assert.equal((committed.nextState.bankAccounts || [])[0].code, resolvedCode);
  assert.equal((committed.nextState.bankStatementLines || []).length, 2);
  assert.ok(
    (committed.nextState.bankStatementLines || []).every(
      (b) => b.code === resolvedCode && b.fy === '2025-26'
    )
  );

  const batchId = committed.batch.id;
  assert.ok(batchId);
  const rolledBack = rollbackUniversalImportBatch(committed.nextState, batchId);
  assert.equal((rolledBack.bankStatementLines || []).length, 0);
  assert.equal((rolledBack.bankAccounts || []).length, 0);
  assert.equal((rolledBack.clients || []).length, 0);
});

console.log(`Connectors & Repository Tests: ${passed} passed.`);
