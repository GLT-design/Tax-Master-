import assert from 'node:assert/strict';
import {
  isEditableEventTarget,
  matchLockWorkspaceShortcut,
  matchShortcutsHelpShortcut,
  matchSuiteShortcutSlot,
  buildKeyboardShortcutsCatalog,
} from '../src/utils/keyboardShortcuts';
import {
  CENTRAL_REPO_SUBFOLDERS,
  legacyComplianceDocToCentral,
  mapSuiteAndDocToSubfolder,
  syncSuiteDocToCentralRepo,
} from '../src/utils/documentRepositoryEngine';
import { INDIAN_BANK_DIRECTORY } from '../src/utils/indianBankDirectory';
import { BANK_NAMES, blankState, uid } from '../src/utils/tds';
import {
  parseSapOdataPayloadToNormalized,
  parseZohoPayloadToNormalized,
  synthesizeGroupsForLedgers,
} from '../src/utils/erpConnectorsEngine';
import {
  commitErpPayloadAtomic,
  parseErpFileUnified,
} from '../src/utils/erpUnifiedUploader';
import {
  buildScheduleIIIPresentation,
  computeFinancialStatements,
} from '../src/utils/accountingEngine';
import { parseAccountingAndFinancialXml } from '../src/utils/xmlFinancialEngine';
import { AccountGroup, ComplianceDocument, LedgerAccount } from '../src/types';

let passed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function makeFakeKeyEvent(overrides: Partial<{
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  target: any;
}> = {}): KeyboardEvent {
  return {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    target: null,
    ...overrides,
  } as unknown as KeyboardEvent;
}

async function runAuditRectificationTests() {
  console.log('=== TaxMaster Pro Master System Audit & Rectification Verification ===');

  await test('1. Keyboard shortcuts: Ctrl/Cmd+Shift+L lock, Ctrl/Cmd+/ & ? & F1 help, Ctrl+Alt+1..9, and editable suppression', () => {
    // Lock shortcut
    assert.equal(
      matchLockWorkspaceShortcut(makeFakeKeyEvent({ ctrlKey: true, shiftKey: true, key: 'L', code: 'KeyL' })),
      true
    );
    assert.equal(
      matchLockWorkspaceShortcut(makeFakeKeyEvent({ metaKey: true, shiftKey: true, key: 'l', code: 'KeyL' })),
      true
    );
    assert.equal(
      matchLockWorkspaceShortcut(makeFakeKeyEvent({ ctrlKey: true, shiftKey: false, key: 'l', code: 'KeyL' })),
      false
    );

    // Shortcuts Help
    assert.equal(
      matchShortcutsHelpShortcut(makeFakeKeyEvent({ ctrlKey: true, key: '/', code: 'Slash' })),
      true
    );
    assert.equal(
      matchShortcutsHelpShortcut(makeFakeKeyEvent({ metaKey: true, key: '/', code: 'Slash' })),
      true
    );
    assert.equal(
      matchShortcutsHelpShortcut(makeFakeKeyEvent({ shiftKey: true, key: '?', code: 'Slash' })),
      true
    );
    assert.equal(
      matchShortcutsHelpShortcut(makeFakeKeyEvent({ key: 'F1', code: 'F1' })),
      true
    );

    // Suite slot
    assert.equal(
      matchSuiteShortcutSlot(makeFakeKeyEvent({ ctrlKey: true, altKey: true, key: '3', code: 'Digit3' })),
      3
    );

    // Simulate HTMLElement for editable suppression check
    class MockHTMLElement {
      tagName: string;
      isContentEditable: boolean;
      constructor(tag: string, ce = false) {
        this.tagName = tag;
        this.isContentEditable = ce;
      }
      closest() {
        return null;
      }
    }
    const prevHtmlEl = (globalThis as any).HTMLElement;
    (globalThis as any).HTMLElement = MockHTMLElement;
    try {
      const inputEl = new MockHTMLElement('INPUT');
      const textareaEl = new MockHTMLElement('TEXTAREA');
      const selectEl = new MockHTMLElement('SELECT');
      const divEl = new MockHTMLElement('DIV');

      assert.equal(isEditableEventTarget(inputEl as unknown as EventTarget), true);
      assert.equal(isEditableEventTarget(textareaEl as unknown as EventTarget), true);
      assert.equal(isEditableEventTarget(selectEl as unknown as EventTarget), true);
      assert.equal(isEditableEventTarget(divEl as unknown as EventTarget), false);

      // '?' and 'F1' must be suppressed when focus is inside INPUT
      assert.equal(
        matchShortcutsHelpShortcut(makeFakeKeyEvent({ shiftKey: true, key: '?', target: inputEl })),
        false
      );
      assert.equal(
        matchShortcutsHelpShortcut(makeFakeKeyEvent({ key: 'F1', target: textareaEl })),
        false
      );
      // Ctrl+/ still works even if input focused (non-printable modifier chord)
      assert.equal(
        matchShortcutsHelpShortcut(makeFakeKeyEvent({ ctrlKey: true, key: '/', code: 'Slash', target: inputEl })),
        true
      );
    } finally {
      (globalThis as any).HTMLElement = prevHtmlEl;
    }

    const catalog = buildKeyboardShortcutsCatalog(null);
    assert.ok(catalog.some((i) => i.id === 'global-shortcuts-help'));
    assert.ok(catalog.some((i) => i.id === 'global-lock-workspace'));
    assert.ok(catalog.some((i) => i.id === 'global-search-toggle'));
  });

  await test('2. Document Repository: 18 organized subfolders (01..18), auto-classification, serverFileId & version history', () => {
    assert.equal(CENTRAL_REPO_SUBFOLDERS.length, 18);
    const codes = CENTRAL_REPO_SUBFOLDERS.map((s) => s.code);
    for (let i = 1; i <= 18; i++) {
      const expected = String(i).padStart(2, '0');
      assert.ok(codes.includes(expected as any), `Missing subfolder code ${expected}`);
    }

    const labelsText = CENTRAL_REPO_SUBFOLDERS.map((s) => s.name).join(' | ');
    for (const requiredPhrase of [
      'Client Master Documents',
      'PAN & Aadhaar',
      'GST Registration & Returns',
      'Income Tax Returns',
      'TDS & TCS',
      'ROC & MCA Compliance',
      'Audit & Financial Statements',
      'Bank Statements',
      'Agreements & Legal Documents',
      'Invoices & Bills',
      'Payroll & Employee Records',
      'Notices & Correspondence',
      'Other Supporting Documents',
    ]) {
      assert.ok(labelsText.includes(requiredPhrase), `Subfolder set missing "${requiredPhrase}"`);
    }

    assert.equal(mapSuiteAndDocToSubfolder('Common', 'KYC', 'PAN Card Copy').subfolderCode, '02');
    assert.equal(mapSuiteAndDocToSubfolder('GST', 'Return', 'GSTR-3B').subfolderCode, '05');
    assert.equal(mapSuiteAndDocToSubfolder('Income Tax', 'Return', 'ITR-6').subfolderCode, '06');
    assert.equal(mapSuiteAndDocToSubfolder('TDS', 'Return', '26Q').subfolderCode, '07');
    assert.equal(mapSuiteAndDocToSubfolder('Banking', 'Bank Statement', 'HDFC Apr').subfolderCode, '10');

    // Syncing suite doc preserves serverFileId and bumps version on new upload for linked doc
    let st = blankState();
    st.clients = [
      {
        clientId: 'CL-C01',
        code: 'C01',
        name: 'Alpha Infra Pvt Ltd',
        tradeName: 'Alpha Infra',
        pan: 'AABCA1234F',
        tan: 'MUMA12345B',
        gstin: '27AABCA1234F1Z5',
        category: 'Corporate',
        constitution: 'Private Limited Company',
        address: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400001',
        contactPerson: 'Raj',
        mobile: '9876543210',
        email: 'raj@alpha.in',
        dateOfIncorporation: '2020-01-01',
        itWardCircle: 'Ward 1',
        active: true,
        archived: false,
        updatedAt: '2026-04-01T00:00:00.000Z',
        suitesActive: { gst: true, incometax: true, tds: true },
      },
    ];
    const docV1: ComplianceDocument = {
      id: 'doc-vault-1',
      code: 'C01',
      fy: '2026-27',
      q: 'Annual',
      form: 'ITR-6',
      refNo: 'ACK-2026-01',
      suite: 'Income Tax',
      category: 'ITR JSON / Ack',
      title: 'ITR-6 Signed Copy',
      fileName: 'itr6_v1.pdf',
      serverFileId: 'vault-uuid-1',
      status: 'Issued / Filed',
      version: 1,
      docDate: '2026-07-01',
      remarks: 'Initial upload',
      updatedAt: '2026-07-01T00:00:00.000Z',
    };
    const central1 = legacyComplianceDocToCentral(docV1, st.clients[0]);
    assert.equal(central1.serverFileId, 'vault-uuid-1');

    st = syncSuiteDocToCentralRepo(st, docV1, 'Partner');
    assert.equal((st.centralDocuments || []).length, 1);
    assert.equal(st.centralDocuments![0].serverFileId, 'vault-uuid-1');

    const docV2: ComplianceDocument = {
      ...docV1,
      fileName: 'itr6_v2_revised.pdf',
      serverFileId: 'vault-uuid-2',
      remarks: 'Revised signed copy',
    };
    st = syncSuiteDocToCentralRepo(st, docV2, 'Partner');
    assert.equal(st.centralDocuments![0].versionNumber, 2);
    assert.equal(st.centralDocuments![0].versionHistory?.length, 2);
    assert.equal(st.centralDocuments![0].serverFileId, 'vault-uuid-2');
  });

  await test('3. Indian Bank Directory: exact 38 banks with valid HTTPS URLs synced to tds.ts BANK_NAMES', () => {
    assert.equal(INDIAN_BANK_DIRECTORY.length, 38, 'INDIAN_BANK_DIRECTORY must contain all 38 banks');
    assert.equal(BANK_NAMES.length, 38, 'BANK_NAMES in tds.ts must stay synced at 38 banks');

    for (const bank of INDIAN_BANK_DIRECTORY) {
      assert.match(bank.retailUrl, /^https:\/\/.+/, `${bank.bankName} retail URL invalid`);
      assert.match(bank.corporateUrl, /^https:\/\/.+/, `${bank.bankName} corporate URL invalid`);
      assert.ok(BANK_NAMES.includes(bank.bankName), `BANK_NAMES missing ${bank.bankName}`);
    }
  });

  await test('4. ERP Connectors & Unified Uploader: zero orphan groupIds on Zoho/SAP/Voucher-synthesized ledgers + column detection', async () => {
    // Zoho CSV with "Account Head" / "Sub-Ledger" style headers
    const zohoCsv = [
      'Journal Number,Journal Date,Account Head,Debit,Credit,Narration',
      'JRN-101,2026-04-15,HDFC Current A/c,125000,0,Client receipt',
      'JRN-101,2026-04-15,Professional Fee Revenue,0,125000,Advisory billing',
    ].join('\n');
    const zohoCsvNorm = parseZohoPayloadToNormalized(zohoCsv, 'CL01', '2026-27');
    assert.equal(zohoCsvNorm.vouchers.length, 1);
    assert.ok(zohoCsvNorm.ledgers.some((l) => l.name === 'HDFC Current A/c'));
    assert.ok(zohoCsvNorm.ledgers.some((l) => l.name === 'Professional Fee Revenue'));
    assert.ok(zohoCsvNorm.groups.length > 0, 'Zoho CSV must synthesize real AccountGroup entries');
    const zohoGroupIds = new Set(zohoCsvNorm.groups.map((g) => g.id));
    for (const l of zohoCsvNorm.ledgers) {
      assert.ok(zohoGroupIds.has(l.groupId), `Orphan groupId ${l.groupId} on Zoho ledger ${l.name}`);
    }

    // Zoho JSON with COA + voucher referencing ledger missing from COA
    const zohoJson = JSON.stringify({
      organization_name: 'Zenith Advisory LLP',
      chartofaccounts: [
        { account_id: 'a1', account_name: 'ICICI Bank A/c', account_type: 'Bank', balance: 50000 },
      ],
      journals: [
        {
          journal_id: 'j1',
          journal_number: 'JV-01',
          journal_date: '2026-05-01',
          line_items: [
            { account_name: 'ICICI Bank A/c', debit_or_credit: 'debit', amount: 25000 },
            { account_name: 'Audit Retainer Income', debit_or_credit: 'credit', amount: 25000 },
          ],
        },
      ],
    });
    const zohoJsonNorm = parseZohoPayloadToNormalized(zohoJson, 'CL01', '2026-27');
    assert.ok(zohoJsonNorm.ledgers.some((l) => l.name === 'Audit Retainer Income'), 'Missing voucher ledger must be synthesized');
    const zjGroupIds = new Set(zohoJsonNorm.groups.map((g) => g.id));
    for (const l of zohoJsonNorm.ledgers) {
      assert.ok(zjGroupIds.has(l.groupId), `Orphan groupId on Zoho JSON ledger ${l.name}`);
    }

    // SAP S/4HANA JSON OData (Items array)
    const sapJson = JSON.stringify({
      d: {
        results: [
          {
            AccountingDocument: 'SAP-001',
            PostingDate: '2026-06-10',
            DocumentHeaderText: 'S4 Advisory Entry',
            Items: [
              { GLAccount: '100100', GLAccountName: 'SBI Corporate Bank', AmountInCompanyCodeCurrencyDebit: 80000, AmountInCompanyCodeCurrencyCredit: 0 },
              { GLAccount: '400100', GLAccountName: 'IT Consulting Revenue', AmountInCompanyCodeCurrencyDebit: 0, AmountInCompanyCodeCurrencyCredit: 80000 },
            ],
          },
        ],
      },
    });
    const sapNorm = parseSapOdataPayloadToNormalized(sapJson, 'SAP S/4HANA', 'CL01', '2026-27');
    assert.ok(sapNorm.groups.length > 0, 'SAP JSON must synthesize real AccountGroup entries');
    assert.equal(sapNorm.vouchers.length, 1);
    const sapGroupIds = new Set(sapNorm.groups.map((g) => g.id));
    for (const l of sapNorm.ledgers) {
      assert.ok(sapGroupIds.has(l.groupId), `Orphan groupId on SAP ledger ${l.name}`);
    }

    // synthesizeGroupsForLedgers guarantees completeness
    const extraGroups = synthesizeGroupsForLedgers(
      [
        { id: 'lx', code: 'C9', name: 'Capital A/c', groupId: 'grp-custom-eq', nature: 'Equity', openingBalance: 100, openingType: 'Cr', active: true },
      ],
      'C9'
    );
    assert.ok(extraGroups.some((g) => g.id === 'grp-custom-eq'));

    // Unified upload commit resolves client and commits without orphan groupIds
    const fileMock = {
      name: 'zoho_books_export.csv',
      size: zohoCsv.length,
      arrayBuffer: async () => new TextEncoder().encode(zohoCsv).buffer,
    };
    const parsedUnified = await parseErpFileUnified({
      file: fileMock,
      preferredKind: 'zoho',
      clientCodeHint: 'CL_NEW',
      fyHint: '2026-27',
    });
    const base = blankState();
    const committed = commitErpPayloadAtomic(base, {
      parsed: parsedUnified,
      preferredClientCode: 'CL_NEW',
      actor: 'Audit Test',
    });
    const committedGroupIds = new Set((committed.nextState.accountGroups || []).map((g) => g.id));
    for (const l of committed.nextState.ledgerAccounts || []) {
      assert.ok(committedGroupIds.has(l.groupId), `Committed ledger ${l.name} has orphan groupId ${l.groupId}`);
    }
    assert.ok(committed.ledgersAdded >= 2);
    assert.equal(committed.vouchersAdded, 1);
  });

  await test('5. AccountingEngine & Schedule III: case-insensitive single matching, unmapped detection & full note ledger details', () => {
    const groups: AccountGroup[] = [
      { id: 'g-cash', code: 'C1', name: 'Bank Accounts', nature: 'Asset', scheduleIIIHead: 'Current Assets' },
      { id: 'g-rev', code: 'C1', name: 'Revenue from Operations', nature: 'Income', scheduleIIIHead: 'Revenue' },
    ];
    const ledgers: LedgerAccount[] = [
      { id: 'l-hdfc', code: 'C1', name: 'HDFC Bank Main A/c', groupId: 'g-cash', nature: 'Asset', openingBalance: 100000, openingType: 'Dr', isBankLedger: true, active: true },
      { id: 'l-icici', code: 'C1', name: 'ICICI Bank Treasury A/c', groupId: 'g-cash', nature: 'Asset', openingBalance: 50000, openingType: 'Dr', isBankLedger: true, active: true },
      { id: 'l-fee', code: 'C1', name: 'Statutory Audit Fees', groupId: 'g-rev', nature: 'Income', openingBalance: 0, openingType: 'Cr', active: true },
      { id: 'l-susp', code: 'C1', name: 'Suspense / Unclassified Clearing', groupId: 'missing-grp', nature: 'Liability', openingBalance: 5000, openingType: 'Cr', active: true },
    ];
    const fsRes = computeFinancialStatements({
      groups,
      ledgers,
      clientCode: 'C1',
      fy: '2026-27',
      vouchers: [
        {
          id: 'v1',
          code: 'C1',
          fy: '2026-27',
          voucherNo: 'RCP-01',
          voucherType: 'Receipt',
          voucherDate: '2026-05-10',
          narration: 'Case-insensitive match check',
          lines: [
            // Intentionally mismatched ledgerId + lowercase whitespace ledgerName
            { id: 'ln1', ledgerId: 'wrong-id', ledgerName: '  hdfc bank main a/c  ', drCr: 'Dr', amount: 40000 },
            { id: 'ln2', ledgerId: 'wrong-id-2', ledgerName: 'STATUTORY AUDIT FEES', drCr: 'Cr', amount: 40000 },
          ],
          totalDebit: 40000,
          totalCredit: 40000,
          status: 'Approved',
          createdBy: 'Test',
          createdAt: '2026-05-10T00:00:00.000Z',
        },
        {
          id: 'v2',
          code: 'C1',
          fy: '2026-27',
          voucherNo: 'JV-UNMAP',
          voucherType: 'Journal',
          voucherDate: '2026-05-12',
          narration: 'Missing ledger test',
          lines: [
            { id: 'ln3', ledgerId: 'no-such-id', ledgerName: 'Unregistered Ghost Ledger', drCr: 'Dr', amount: 1200 },
          ],
          totalDebit: 1200,
          totalCredit: 0,
          status: 'Draft',
          createdBy: 'Test',
          createdAt: '2026-05-12T00:00:00.000Z',
        },
      ],
    });

    const hdfcRow = fsRes.trialBalance.find((r) => r.ledgerId === 'l-hdfc')!;
    assert.equal(hdfcRow.periodDr, 40000);
    assert.equal(hdfcRow.closingDr, 140000);
    assert.equal(fsRes.totalIncome, 40000);
    assert.equal(fsRes.suspenseLedgersCount, 1);
    assert.equal(fsRes.unmappedVoucherLines?.length, 1);
    assert.equal(fsRes.unmappedVoucherLines?.[0].ledgerName, 'Unregistered Ghost Ledger');

    const sch3 = buildScheduleIIIPresentation(fsRes);
    const cashNote = sch3.bsAssets.find((n) => n.noteNo === 10)!;
    assert.equal(cashNote.hasMultipleDetails, true);
    assert.deepEqual(
      cashNote.items.map((i) => i.ledgerName),
      ['HDFC Bank Main A/c', 'ICICI Bank Treasury A/c']
    );
  });

  await test('6. XML Financial Engine: Tally LANGUAGENAME.LIST extraction ignores BILLALLOCATIONS.LIST and preserves nested names', () => {
    const tallyXml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <STATICVARIABLES><SVCURRENTCOMPANY>Apex Precision Pvt Ltd</SVCURRENTCOMPANY></STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE>
          <LEDGER ACTION="Create">
            <LANGUAGENAME.LIST><NAME.LIST><NAME>Apex Axis Bank A/c</NAME></NAME.LIST></LANGUAGENAME.LIST>
            <PARENT><LANGUAGENAME.LIST><NAME.LIST><NAME>Bank Accounts</NAME></NAME.LIST></LANGUAGENAME.LIST></PARENT>
            <OPENINGBALANCE>-150000</OPENINGBALANCE>
          </LEDGER>
        </TALLYMESSAGE>
        <TALLYMESSAGE>
          <LEDGER NAME="Sharma Hardware Suppliers" ACTION="Create">
            <PARENT>Sundry Creditors</PARENT>
            <OPENINGBALANCE>50000</OPENINGBALANCE>
          </LEDGER>
        </TALLYMESSAGE>
        <TALLYMESSAGE>
          <VOUCHER VCHTYPE="Payment" ACTION="Create">
            <DATE>20260418</DATE>
            <VOUCHERNUMBER>PMT-009</VOUCHERNUMBER>
            <NARRATION>Vendor payment against bill</NARRATION>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Sharma Hardware Suppliers</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-25000</AMOUNT>
              <BILLALLOCATIONS.LIST>
                <NAME>BILL-INV-889</NAME>
                <AMOUNT>-25000</AMOUNT>
              </BILLALLOCATIONS.LIST>
            </ALLLEDGERENTRIES.LIST>
            <ALLLEDGERENTRIES.LIST>
              <LANGUAGENAME.LIST><NAME.LIST><NAME>Apex Axis Bank A/c</NAME></NAME.LIST></LANGUAGENAME.LIST>
              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
              <AMOUNT>25000</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

    const parsed = parseAccountingAndFinancialXml(tallyXml, { clientCode: 'APX1', fy: '2026-27' });
    assert.equal(parsed.format, 'TallyPrime XML');
    assert.equal(parsed.companyName, 'Apex Precision Pvt Ltd');
    assert.ok(parsed.ledgers.some((l) => l.name === 'Apex Axis Bank A/c'), 'Nested LANGUAGENAME.LIST ledger name must be extracted');
    assert.ok(parsed.ledgers.some((l) => l.name === 'Sharma Hardware Suppliers'));
    assert.equal(parsed.vouchers.length, 1);
    const vLines = parsed.vouchers[0].lines.map((ln) => ln.ledgerName);
    assert.ok(vLines.includes('Sharma Hardware Suppliers'));
    assert.ok(vLines.includes('Apex Axis Bank A/c'), 'Voucher entry nested LANGUAGENAME.LIST ledger name must be extracted');
    assert.ok(!vLines.includes('BILL-INV-889'), 'Must NOT misread BILLALLOCATIONS.LIST bill name as ledger name');
  });

  await test('7. uid() CSPRNG collision resistance (1000 rapid calls produce 1000 distinct IDs)', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      ids.add(uid());
    }
    assert.equal(ids.size, 1000);
  });

  console.log(`\nCompleted: ${passed}/7 audit rectification test groups passed.`);
  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
}

runAuditRectificationTests();
