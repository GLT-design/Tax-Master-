import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  applyBankStatementUploadMode,
  applyDrCrEntryMapping,
  approveAndPostInvoiceProposal,
  approveAuditFindingProposedJv,
  buildApprovedBankAdjustmentVoucher,
  buildBankReconciliationSnapshot,
  classifyStatementLinesWithClientRules,
  computeAccountingCompletionSummary,
  generateInvoiceVoucherProposalFromUpload,
  mergeDuplicateLedgersSafe,
  parseBankStatementBufferUnified,
  postDrCrMappingToVoucher,
  renameLedgerSafe,
  runAccounting14IssueAudit,
  runEnterpriseBankReconciliation,
  unmapDrCrEntryMapping,
} from '../src/utils/enterpriseAccountingEngine';
import { computeFinancialStatements, seedDefaultChartOfAccounts } from '../src/utils/accountingEngine';
import { blankState, hydrateAppState, mergeStatesNonDestructively } from '../src/utils/tds';
import { AccountingVoucher, BankAccountRecord, ClientLedgerMappingRule } from '../src/types';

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

function strToBuf(str: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(str);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const BANK_ACCT: BankAccountRecord = {
  id: 'bnk-hdfc-1',
  code: 'CL_A',
  accountHolderName: 'Alpha Traders Pvt Ltd',
  bankName: 'HDFC Bank',
  bankCategory: 'Private Sector',
  branchName: 'Fort Mumbai',
  accountNumber: '50200012345678',
  accountType: 'Current',
  ifscCode: 'HDFC0000060',
  openingBalance: 100000,
  openingBalanceDate: '2025-04-01',
  linkedLedgerId: 'ldg-CL_A-bank',
  active: true,
};

async function main() {
  await test('1. High-volume CSV (5,200 rows) parses with zero truncation and valid balance equation', () => {
    const header = 'Txn Date,Narration,Reference No,Debit,Credit,Closing Balance\n';
    const rows: string[] = [];
    let bal = 100000;
    const baseDate = Date.UTC(2025, 3, 1);
    for (let i = 1; i <= 5200; i++) {
      const dt = new Date(baseDate + Math.floor((i - 1) / 15) * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const isCr = i % 3 === 0;
      const amt = 100 + (i % 50);
      bal = isCr ? bal + amt : bal - amt;
      const narr = `NEFT/HDFC/${100000 + i}/PARTNER_${i}`;
      rows.push(
        `${iso},"${narr}",UTR${100000 + i},${isCr ? 0 : amt},${isCr ? amt : 0},${bal.toFixed(2)}`
      );
    }
    const buf = strToBuf(header + rows.join('\n'));
    const res = parseBankStatementBufferUnified({
      buffer: buf,
      fileName: 'hdfc_5200_rows.csv',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'bat-5200',
      existingLines: [],
    });

    assert.equal(res.lines.length, 5200, 'Must extract all 5,200 rows without truncation');
    assert.equal(res.metadata.balanceEquationValid, true);
    assert.equal(res.lines[0].originalNarration, 'NEFT/HDFC/100001/PARTNER_1');
    assert.ok(res.lines[0].aiInterpretation, 'Must keep AI interpretation separate from originalNarration');
  });

  await test('2. Multi-sheet XLSX, OFX, MT940, and TXT extraction preserves sheetName, rowNumber & raw narration', () => {
    // Multi-sheet XLSX with banner rows before headers
    const wb = XLSX.utils.book_new();
    const sheet1 = XLSX.utils.aoa_to_sheet([
      ['HDFC BANK LTD - STATEMENT SUMMARY'],
      ['Account Holder: Alpha Traders Pvt Ltd'],
      ['IFSC: HDFC0000060'],
      ['Txn Date', 'Narration', 'UTR / Ref', 'Withdrawal', 'Deposit', 'Closing Balance'],
      ['2025-04-05', 'UPI/PAYTM/9876543210/VENDOR_A', '9876543210', 2500, 0, 97500],
    ]);
    const sheet2 = XLSX.utils.aoa_to_sheet([
      ['Date', 'Particulars', 'Ref', 'Debit', 'Credit', 'Balance'],
      ['2025-04-06', 'NEFT-CR-ZETA CORP-UTR556677', 'UTR556677', 0, 15000, 112500],
    ]);
    XLSX.utils.book_append_sheet(wb, sheet1, 'Apr_Main');
    XLSX.utils.book_append_sheet(wb, sheet2, 'Apr_Addendum');
    const xlsxArr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const xlsxRes = parseBankStatementBufferUnified({
      buffer: xlsxArr,
      fileName: 'multi_sheet_stmt.xlsx',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'bat-xlsx',
      existingLines: [],
    });
    assert.equal(xlsxRes.lines.length, 2);
    assert.equal(xlsxRes.lines[0].sheetName, 'Apr_Main');
    assert.equal(xlsxRes.lines[0].rowNumber, 5);
    assert.equal(xlsxRes.lines[1].sheetName, 'Apr_Addendum');
    assert.equal(xlsxRes.lines[1].rowNumber, 2);
    assert.equal(xlsxRes.lines[0].originalNarration, 'UPI/PAYTM/9876543210/VENDOR_A');

    // OFX test
    const ofxSample = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20250410<TRNAMT>-1250.00<FITID>OFX001<NAME>BANK CHARGES SMS</STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20250411<TRNAMT>8400.00<FITID>OFX002<NAME>CLIENT REMITTANCE</STMTTRN>
    </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const ofxRes = parseBankStatementBufferUnified({
      buffer: strToBuf(ofxSample),
      fileName: 'stmt.ofx',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'bat-ofx',
      existingLines: [],
    });
    assert.equal(ofxRes.lines.length, 2);
    assert.equal(ofxRes.lines[0].debit, 1250);
    assert.equal(ofxRes.lines[1].credit, 8400);

    // MT940 test
    const mt940Sample = `:20:STMT2025\n:60F:C250401INR100000,00\n:61:2504120412D590,00NTRFREF9988\n:86:IMPS FEE BANK CHARGES\n:61:2504130413C12000,00NTRFUTR4455\n:86:NEFT RECEIPT FROM CUSTOMER\n:62F:C250413INR111410,00`;
    const mtRes = parseBankStatementBufferUnified({
      buffer: strToBuf(mt940Sample),
      fileName: 'swift.mt940',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'bat-mt',
      existingLines: [],
    });
    assert.equal(mtRes.lines.length, 2);
    assert.equal(mtRes.lines[0].debit, 590);
    assert.equal(mtRes.lines[1].credit, 12000);

    // TXT test
    const txtSample = `HDFC Bank Statement\n01/04/2025  NEFT/REF123/RENT PAYMENT   25,000.00 DR   75,000.00\n02/04/2025  BY CREDIT INTEREST PAID    1,450.00 CR    76,450.00`;
    const txtRes = parseBankStatementBufferUnified({
      buffer: strToBuf(txtSample),
      fileName: 'raw_stmt.txt',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'bat-txt',
      existingLines: [],
    });
    assert.equal(txtRes.lines.length, 2);
    assert.equal(txtRes.lines[0].debit, 25000);
    assert.equal(txtRes.lines[1].credit, 1450);
  });

  await test('3. Upload Modes (Merge vs Replace Existing) prevent silent duplicate pollution', () => {
    const csv1 = `Date,Narration,Reference,Debit,Credit,Balance\n2025-04-01,UPI/PAID/ALPHA,UTR1,500,0,99500\n2025-04-02,NEFT/REC/BETA,UTR2,0,2000,101500`;
    const p1 = parseBankStatementBufferUnified({
      buffer: strToBuf(csv1),
      fileName: 'm1.csv',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'b1',
      existingLines: [],
    });

    const csv2 = `Date,Narration,Reference,Debit,Credit,Balance\n2025-04-02,NEFT/REC/BETA,UTR2,0,2000,101500\n2025-04-03,BANK SMS CHARGES,UTR3,118,0,101382`;
    const p2 = parseBankStatementBufferUnified({
      buffer: strToBuf(csv2),
      fileName: 'm2.csv',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'b2',
      existingLines: p1.lines,
    });

    const merged = applyBankStatementUploadMode({
      mode: 'Merge',
      newLines: p2.lines,
      existingLines: p1.lines,
      bankAccountId: BANK_ACCT.id,
      fy: '2025-26',
      clientCode: 'CL_A',
    });
    assert.equal(merged.addedCount, 1);
    assert.equal(merged.skippedDuplicateCount, 1);
    assert.equal(merged.mergedAllLines.length, 3);

    const replaced = applyBankStatementUploadMode({
      mode: 'Replace Existing',
      newLines: p2.lines,
      existingLines: p1.lines,
      bankAccountId: BANK_ACCT.id,
      fy: '2025-26',
      clientCode: 'CL_A',
    });
    assert.equal(replaced.replacedCount, 2);
    assert.equal(replaced.mergedAllLines.length, 2);
  });

  await test('4. 10-Level Bank Reconciliation (Exact, Tolerance, Split 1-to-N, Bank Charges Auto-JV Gate) + Formal BRS Equation', () => {
    const seeded = seedDefaultChartOfAccounts('CL_A');
    const bankLedger = {
      id: 'ldg-CL_A-bank',
      code: 'CL_A',
      name: 'HDFC Bank Account',
      groupId: seeded.groups.find((g) => g.name.includes('Bank'))?.id || seeded.groups[0].id,
      nature: 'Asset' as const,
      openingBalance: 100000,
      openingType: 'Dr' as const,
      isBankLedger: true,
      active: true,
    };
    const expenseLedger = {
      id: 'ldg-CL_A-exp',
      code: 'CL_A',
      name: 'Office Rent & Utilities',
      groupId: seeded.groups.find((g) => g.nature === 'Expense')?.id || seeded.groups[0].id,
      nature: 'Expense' as const,
      openingBalance: 0,
      openingType: 'Dr' as const,
      active: true,
    };
    const bankChgLedger = {
      id: 'ldg-CL_A-bchg',
      code: 'CL_A',
      name: 'Bank Charges & Processing Fees',
      groupId: expenseLedger.groupId,
      nature: 'Expense' as const,
      openingBalance: 0,
      openingType: 'Dr' as const,
      active: true,
    };

    const csv = [
      'Date,Narration,Reference,Debit,Credit,Balance',
      '2025-04-05,NEFT RENT PAYMENT,UTR1001,10000,0,90000', // Exact UTR match
      '2025-04-12,CHQ CLEARED VENDOR,CHQ202,4500,0,85500', // Tolerance match (book date 2025-04-09)
      '2025-04-15,BATCH RECEIPT CUSTOMER,UTR3003,0,7000,92500', // Split 1-to-2 (3000 + 4000)
      '2025-04-20,HDFC BANK SMS & FOLIO CHG,CHG01,236,0,92264', // Bank Charges auto-entry pending
    ].join('\n');

    const parsed = parseBankStatementBufferUnified({
      buffer: strToBuf(csv),
      fileName: 'recon_test.csv',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: BANK_ACCT.id,
      batchId: 'bat-rec',
      existingLines: [],
    });

    const nowIso = new Date().toISOString();
    const vouchers: AccountingVoucher[] = [
      {
        id: 'v1',
        code: 'CL_A',
        fy: '2025-26',
        voucherNo: 'PAY-001',
        voucherType: 'Payment',
        voucherDate: '2025-04-05',
        referenceNo: 'UTR1001',
        narration: 'Rent Payment',
        lines: [
          { id: 'v1l1', ledgerId: expenseLedger.id, ledgerName: expenseLedger.name, drCr: 'Dr', amount: 10000 },
          { id: 'v1l2', ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Cr', amount: 10000 },
        ],
        totalDebit: 10000,
        totalCredit: 10000,
        status: 'Approved',
        createdBy: 'Test',
        createdAt: nowIso,
      },
      {
        id: 'v2',
        code: 'CL_A',
        fy: '2025-26',
        voucherNo: 'PAY-002',
        voucherType: 'Payment',
        voucherDate: '2025-04-09',
        narration: 'Cheque issued to Vendor',
        lines: [
          { id: 'v2l1', ledgerId: expenseLedger.id, ledgerName: expenseLedger.name, drCr: 'Dr', amount: 4500 },
          { id: 'v2l2', ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Cr', amount: 4500 },
        ],
        totalDebit: 4500,
        totalCredit: 4500,
        status: 'Approved',
        createdBy: 'Test',
        createdAt: nowIso,
      },
      {
        id: 'v3a',
        code: 'CL_A',
        fy: '2025-26',
        voucherNo: 'RCP-003A',
        voucherType: 'Receipt',
        voucherDate: '2025-04-14',
        narration: 'Customer Part A',
        lines: [
          { id: 'v3al1', ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Dr', amount: 3000 },
          { id: 'v3al2', ledgerId: expenseLedger.id, ledgerName: expenseLedger.name, drCr: 'Cr', amount: 3000 },
        ],
        totalDebit: 3000,
        totalCredit: 3000,
        status: 'Approved',
        createdBy: 'Test',
        createdAt: nowIso,
      },
      {
        id: 'v3b',
        code: 'CL_A',
        fy: '2025-26',
        voucherNo: 'RCP-003B',
        voucherType: 'Receipt',
        voucherDate: '2025-04-15',
        narration: 'Customer Part B',
        lines: [
          { id: 'v3bl1', ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Dr', amount: 4000 },
          { id: 'v3bl2', ledgerId: expenseLedger.id, ledgerName: expenseLedger.name, drCr: 'Cr', amount: 4000 },
        ],
        totalDebit: 4000,
        totalCredit: 4000,
        status: 'Approved',
        createdBy: 'Test',
        createdAt: nowIso,
      },
      {
        id: 'v_unp',
        code: 'CL_A',
        fy: '2025-26',
        voucherNo: 'PAY-099',
        voucherType: 'Payment',
        voucherDate: '2025-04-28',
        narration: 'Unpresented cheque issued',
        lines: [
          { id: 'v99l1', ledgerId: expenseLedger.id, ledgerName: expenseLedger.name, drCr: 'Dr', amount: 1200 },
          { id: 'v99l2', ledgerId: bankLedger.id, ledgerName: bankLedger.name, drCr: 'Cr', amount: 1200 },
        ],
        totalDebit: 1200,
        totalCredit: 1200,
        status: 'Approved',
        createdBy: 'Test',
        createdAt: nowIso,
      },
    ];

    const recon = runEnterpriseBankReconciliation({
      bankLines: parsed.lines,
      vouchers,
      bankAccount: BANK_ACCT,
      clientCode: 'CL_A',
      fy: '2025-26',
      toleranceDays: 5,
    });

    assert.equal(recon.countsByStatus['Matched (Exact)'], 1);
    assert.equal(recon.countsByStatus['Matched (Tolerance)'], 1);
    assert.equal(recon.countsByStatus['Matched (Split / Multi-Entry)'], 1);
    assert.equal(recon.countsByStatus['Bank Charges (Auto-Entry Pending)'], 1);
    assert.equal(recon.countsByStatus['Timing Difference (Cheque Issued, Not Cleared)'], 1);
    assert.equal(Math.abs(recon.reconciliationDifference) < 0.01, true, 'BRS equation must balance to zero');

    // Approve pending Bank Charge JV and verify voucher & updated bank line
    const chgLine = recon.proposedBankAdjustmentLines[0];
    assert.ok(chgLine);
    const jv = buildApprovedBankAdjustmentVoucher({
      bankLine: chgLine,
      bankAccount: BANK_ACCT,
      ledgers: [bankLedger, expenseLedger, bankChgLedger],
      counterLedgerIdOrName: bankChgLedger.id,
      approverName: 'CA Reviewer',
    });
    assert.equal(jv.voucher.status, 'Approved');
    assert.equal(jv.voucher.totalDebit, 236);
    assert.equal(jv.updatedBankLine.reconStatus14, 'Manually Reconciled');

    const snap = buildBankReconciliationSnapshot({
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccount: BANK_ACCT,
      toleranceDays: 5,
      recon,
      preparedBy: 'CA Reviewer',
    });
    assert.equal(snap.status, 'Reviewed');
  });

  await test('5. Strictly Client-Isolated Mapping Rules + Safe Rename & Duplicate Ledger Merge', () => {
    const base = blankState();
    const seededA = seedDefaultChartOfAccounts('CL_A');
    const seededB = seedDefaultChartOfAccounts('CL_B');
    const expA1 = { ...seededA.ledgers[0], id: 'ldg-a-1', code: 'CL_A', name: 'AWS Cloud Hosting', openingBalance: 1000, openingType: 'Dr' as const };
    const expA2 = { ...seededA.ledgers[0], id: 'ldg-a-2', code: 'CL_A', name: 'Amazon Web Services Dupe', openingBalance: 500, openingType: 'Dr' as const };

    const ruleA: ClientLedgerMappingRule = {
      id: 'rule-a1',
      code: 'CL_A',
      ruleName: 'AWS Cloud Rule',
      pattern: 'AWS CLOUD',
      matchField: 'any',
      txnDirection: 'Debit',
      targetLedgerId: expA1.id,
      targetLedgerName: expA1.name,
      createdBy: 'Partner',
      createdAt: new Date().toISOString(),
      active: true,
    };

    const csv = `Date,Narration,Reference,Debit,Credit,Balance\n2025-05-01,AWS CLOUD BILLING MUMBAI,REF1,3500,0,50000`;
    const linesA = parseBankStatementBufferUnified({
      buffer: strToBuf(csv),
      fileName: 'a.csv',
      clientCode: 'CL_A',
      fy: '2025-26',
      bankAccountId: 'bnk-a',
      batchId: 'b-a',
      existingLines: [],
    }).lines;
    const linesB = parseBankStatementBufferUnified({
      buffer: strToBuf(csv),
      fileName: 'b.csv',
      clientCode: 'CL_B',
      fy: '2025-05',
      bankAccountId: 'bnk-b',
      batchId: 'b-b',
      existingLines: [],
    }).lines.map((l) => ({ ...l, fy: '2025-26' }));

    const classA = classifyStatementLinesWithClientRules({
      lines: linesA,
      rules: [ruleA],
      ledgers: [expA1, expA2],
      clientCode: 'CL_A',
    });
    const classB = classifyStatementLinesWithClientRules({
      lines: linesB,
      rules: [ruleA], // Passed mixed rules array; engine must isolate by clientCode!
      ledgers: seededB.ledgers,
      clientCode: 'CL_B',
    });

    assert.equal(classA.updatedLines[0].suggestedLedger, 'AWS Cloud Hosting');
    assert.equal(classA.updatedLines[0].classificationStatus, 'Automatically Classified – High Confidence');
    assert.notEqual(classB.updatedLines[0].suggestedLedger, 'AWS Cloud Hosting', 'Client A rule must NOT leak to Client B');

    // Rename & Merge safety
    const stateWithLedgers = {
      ...base,
      accountGroups: [...seededA.groups],
      ledgerAccounts: [expA1, expA2],
      clientLedgerMappingRules: [ruleA],
      accountingVouchers: [
        {
          id: 'v-merge',
          code: 'CL_A',
          fy: '2025-26',
          voucherNo: 'PUR-01',
          voucherType: 'Purchase' as const,
          voucherDate: '2025-05-02',
          narration: 'Cloud bill',
          lines: [
            { id: 'ln1', ledgerId: expA2.id, ledgerName: expA2.name, drCr: 'Dr' as const, amount: 2000 },
            { id: 'ln2', ledgerId: expA1.id, ledgerName: expA1.name, drCr: 'Cr' as const, amount: 2000 },
          ],
          totalDebit: 2000,
          totalCredit: 2000,
          status: 'Approved' as const,
          createdBy: 'Test',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const renamed = renameLedgerSafe(stateWithLedgers, {
      clientCode: 'CL_A',
      ledgerId: expA1.id,
      newName: 'Cloud Infrastructure Hosting',
    });
    assert.equal(renamed.clientLedgerMappingRules?.[0]?.targetLedgerName, 'Cloud Infrastructure Hosting');

    const merged = mergeDuplicateLedgersSafe(renamed, {
      clientCode: 'CL_A',
      sourceLedgerId: expA2.id,
      targetLedgerId: expA1.id,
      actor: 'Partner',
    });
    assert.equal(merged.ledgerAccounts?.length, 1);
    assert.equal(merged.ledgerAccounts?.[0]?.openingBalance, 1500, 'Merged opening balance 1000 + 500 = 1500');
    assert.equal(merged.accountingVouchers?.[0]?.lines[0].ledgerId, expA1.id);
    assert.equal(merged.accountingVouchers?.[0]?.lines[0].ledgerName, 'Cloud Infrastructure Hosting');
  });

  await test('6. Dr/Cr Entry Mapper enforces partial tracking, blocks over-allocation, keeps unmap history & posts balanced JV', () => {
    const over = applyDrCrEntryMapping({
      clientCode: 'CL_A',
      fy: '2025-26',
      sourceType: 'Bank Statement Line',
      sourceLineId: 'bsl-1',
      sourceDate: '2025-05-10',
      sourceNarration: 'Payment to Vendor Split',
      totalAmount: 5000,
      sourceDirection: 'Debit',
      mappingMode: '1-to-many',
      allocations: [
        { id: 'a1', ledgerId: 'l1', ledgerName: 'Consultancy Fees', drCr: 'Dr', allocatedAmount: 4000 },
        { id: 'a2', ledgerId: 'l2', ledgerName: 'Software Subscription', drCr: 'Dr', allocatedAmount: 1500 },
      ],
      actor: 'Senior Staff',
    });
    assert.equal(over.ok, false, 'Over-allocation must be blocked');

    const partial = applyDrCrEntryMapping({
      clientCode: 'CL_A',
      fy: '2025-26',
      sourceType: 'Bank Statement Line',
      sourceLineId: 'bsl-1',
      sourceDate: '2025-05-10',
      sourceNarration: 'Payment to Vendor Split',
      totalAmount: 5000,
      sourceDirection: 'Debit',
      mappingMode: 'Partial',
      allocations: [
        { id: 'a1', ledgerId: 'l1', ledgerName: 'Consultancy Fees', drCr: 'Dr', allocatedAmount: 3000 },
      ],
      actor: 'Senior Staff',
    });
    assert.equal(partial.ok, true);
    assert.equal(partial.mapping?.status, 'Partially Mapped');
    assert.equal(partial.mapping?.remainingAmount, 2000);

    const unmapped = unmapDrCrEntryMapping(partial.mapping!, 'Reviewer');
    assert.equal(unmapped.status, 'Unmapped');
    assert.equal(unmapped.history.length, 2);

    const full = applyDrCrEntryMapping({
      existingMapping: unmapped,
      clientCode: 'CL_A',
      fy: '2025-26',
      sourceType: 'Bank Statement Line',
      sourceLineId: 'bsl-1',
      sourceDate: '2025-05-10',
      sourceNarration: 'Payment to Vendor Split',
      totalAmount: 5000,
      sourceDirection: 'Debit',
      mappingMode: '1-to-many',
      allocations: [
        { id: 'a1', ledgerId: 'l1', ledgerName: 'Consultancy Fees', drCr: 'Dr', allocatedAmount: 3000 },
        { id: 'a2', ledgerId: 'l2', ledgerName: 'Software Subscription', drCr: 'Dr', allocatedAmount: 2000 },
      ],
      actor: 'Reviewer',
    });
    assert.equal(full.ok, true);
    const posted = postDrCrMappingToVoucher({
      mapping: full.mapping!,
      counterBankOrCashLedger: { id: 'bnk-1', name: 'HDFC Bank Account' },
      actor: 'CA Partner',
    });
    assert.equal(posted.ok, true);
    assert.equal(posted.voucher?.totalDebit, 5000);
    assert.equal(posted.voucher?.totalCredit, 5000);
    assert.equal(posted.updatedMapping?.status, 'Posted');
  });

  await test('7. Invoice-to-Accounting Proposal extracts GSTIN/PAN/TDS & approvedOnly gate isolates Draft vs Approved Trial Balance', () => {
    const seeded = seedDefaultChartOfAccounts('CL_A');
    const rawInv = [
      'TAX INVOICE',
      'Supplier: Apex Legal Advisory LLP',
      'GSTIN: 27AABCA9999K1Z4',
      'Invoice No: INV-2025-088',
      'Invoice Date: 15-05-2025',
      'Description: Legal and Professional Retainer Consulting',
      'Taxable Value: 50,000.00',
      'CGST @ 9%: 4,500.00',
      'SGST @ 9%: 4,500.00',
      'Grand Total: 59,000.00',
    ].join('\n');

    const proposal = generateInvoiceVoucherProposalFromUpload({
      clientCode: 'CL_A',
      fy: '2025-26',
      sourceDocId: 'doc-inv-88',
      sourceFileName: 'apex_legal_bill.pdf',
      rawText: rawInv,
      invoiceCategory: 'Purchase Bill',
      ledgers: seeded.ledgers,
    });
    assert.equal(proposal.partyGstin, '27AABCA9999K1Z4');
    assert.equal(proposal.partyPan, 'AABCA9999K');
    assert.equal(proposal.tdsApplicable, true);
    assert.equal(proposal.tdsAmount, 5000, '10% u/s 194J on 50,000 = 5,000');

    const posted = approveAndPostInvoiceProposal({ proposal, reviewerName: 'CA Finalizer' });
    assert.equal(posted.ok, true);
    assert.ok(posted.voucher);

    const draftVoucher: AccountingVoucher = {
      ...posted.voucher!,
      id: 'v-draft-only',
      voucherNo: 'DRAFT-999',
      status: 'Draft',
    };

    const stmtsApprovedOnly = computeFinancialStatements({
      ledgers: seeded.ledgers,
      groups: seeded.groups,
      vouchers: [draftVoucher],
      fy: '2025-26',
      clientCode: 'CL_A',
      approvedOnly: true,
    });
    const stmtsWithDraft = computeFinancialStatements({
      ledgers: seeded.ledgers,
      groups: seeded.groups,
      vouchers: [draftVoucher],
      fy: '2025-26',
      clientCode: 'CL_A',
      approvedOnly: false,
    });
    assert.equal(stmtsApprovedOnly.totalPeriodDr, 0, 'Approved-only TB must exclude Draft vouchers');
    assert.ok(stmtsWithDraft.totalPeriodDr > 0, 'Draft preview TB must include Draft vouchers');
  });

  await test('8. 14-Issue AI Accounting Audit Agent detects risks & gates Proposed JV on CA approval', () => {
    const seeded = seedDefaultChartOfAccounts('CL_A');
    const expLedger = seeded.ledgers.find((l) => l.nature === 'Expense') || seeded.ledgers[0];
    const cashLedger = seeded.ledgers.find((l) => /cash/i.test(l.name)) || seeded.ledgers[1];

    const vCash: AccountingVoucher = {
      id: 'v-cash-40a3',
      code: 'CL_A',
      fy: '2025-26',
      voucherNo: 'PAY-40A3',
      voucherType: 'Payment',
      voucherDate: '2025-06-01',
      narration: 'Cash purchase of MacBook Pro Laptop',
      lines: [
        { id: 'c1', ledgerId: expLedger.id, ledgerName: expLedger.name, drCr: 'Dr', amount: 45000 },
        { id: 'c2', ledgerId: cashLedger.id, ledgerName: cashLedger.name, drCr: 'Cr', amount: 45000 },
      ],
      totalDebit: 45000,
      totalCredit: 45000,
      status: 'Approved',
      createdBy: 'Test',
      createdAt: new Date().toISOString(),
    };

    const findings = runAccounting14IssueAudit({
      clientCode: 'CL_A',
      fy: '2025-26',
      vouchers: [vCash],
      ledgers: seeded.ledgers,
      groups: seeded.groups,
      bankLines: [],
    });

    const sec40A3 = findings.find((f) => f.issueClass === 'Sec 40A(3) Cash Threshold');
    const faExp = findings.find((f) => f.issueClass === 'Fixed Asset Expensed');
    assert.ok(sec40A3, 'Must detect Sec 40A(3) cash threshold');
    assert.ok(faExp && faExp.proposedJournalLines?.length === 2, 'Must detect Fixed Asset Expensed with Proposed JV');

    const jvApproved = approveAuditFindingProposedJv({ finding: faExp!, reviewerName: 'Partner CA' });
    assert.equal(jvApproved.ok, true);
    assert.equal(jvApproved.voucher?.status, 'Approved');
    assert.equal(jvApproved.updatedFinding?.approvalStatus, 'Approved & Posted');
  });

  await test('9. Persistence hydrateAppState & mergeStatesNonDestructively retain all 8 new Enterprise Accounting stores', () => {
    const s1 = blankState();
    s1.accountingCompletionMetas = [
      {
        id: 'acm-1',
        code: 'CL_A',
        fy: '2025-26',
        clientSetupComplete: true,
        entityBusinessNature: 'Trading / Retail',
        enableInventory: true,
        fiscalYearStart: '2025-04-01',
        fiscalYearEnd: '2026-03-31',
        signoffStatus: 'Finalized & Locked',
        updatedAt: new Date().toISOString(),
      },
    ];
    s1.inventoryStockItems = [
      {
        id: 'inv-1',
        code: 'CL_A',
        fy: '2025-26',
        itemCode: 'SKU1',
        itemName: 'Laptop Unit',
        unit: 'PCS',
        openingQty: 5,
        openingRate: 40000,
        openingValue: 200000,
        inwardQty: 0,
        inwardValue: 0,
        outwardQty: 2,
        outwardValue: 80000,
        closingQty: 3,
        closingValue: 120000,
        valuationMethod: 'FIFO',
        updatedAt: new Date().toISOString(),
      },
    ];

    const hydrated = hydrateAppState(JSON.parse(JSON.stringify(s1)));
    assert.equal(hydrated.accountingCompletionMetas?.length, 1);
    assert.equal(hydrated.inventoryStockItems?.length, 1);

    const summary = computeAccountingCompletionSummary({
      state: hydrated,
      clientCode: 'CL_A',
      fy: '2025-26',
      trialBalancedApproved: true,
    });
    assert.equal(summary.completionMeta?.signoffStatus, 'Finalized & Locked');

    const s2 = blankState();
    const merged = mergeStatesNonDestructively(s2, hydrated);
    assert.equal(merged.accountingCompletionMetas?.length, 1);
    assert.equal(merged.inventoryStockItems?.length, 1);
  });

  console.log(`\nEnterprise Accounting Upgrade Suite: ${passed}/9 tests passed`);
}

main();
