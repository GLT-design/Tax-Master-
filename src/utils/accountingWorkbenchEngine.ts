import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, HeadingLevel } from 'docx';
import {
  AccountGroup,
  AccountingFinalizationStage,
  AccountingFinalizationState,
  AccountingVoucher,
  AppState,
  CostCentre,
  LedgerAccount,
  LedgerMappingRule,
  LedgerScrutinyFinding,
  Msme43bhItem,
  UniversalAccountingDatasetType,
  UniversalStagedImport,
  WorkbenchAuditArea,
  WorkbenchAuditWorkpaper,
  YearEndAdjustmentCategory,
  YearEndAdjustmentEntry,
} from '../types';
import { FinancialStatementsResult, TrialBalanceRow } from './accountingEngine';
import { deterministicStringHash } from './cloudSyncEngine';
import { uid } from './tds';
import { decodeUploadedTextBuffer, parseAccountingAndFinancialXml } from './xmlFinancialEngine';

export const UNIVERSAL_ACCOUNTING_DATASETS: UniversalAccountingDatasetType[] = [
  'Trial Balance',
  'Chart of Accounts',
  'General Ledger',
  'Day Book',
  'Journal Register',
  'Sales Register',
  'Purchase Register',
  'Cash Book',
  'Bank Book',
  'Bank Statement',
  'Debtors Ledger',
  'Creditors Ledger',
  'Fixed Asset Register',
  'Inventory Closing Stock',
  'GST Register (GSTR-1/2B/3B)',
  'TDS Ledger',
  'Opening Balances',
  'Closing Adjustment Entries',
];

export const YEAR_END_17_CATEGORIES: YearEndAdjustmentCategory[] = [
  'Accrued Income',
  'Prepaid Expenses',
  'Outstanding Expenses',
  'Book Depreciation',
  'Income Tax Act Depreciation',
  'Bad Debts & Provision for Doubtful Debts',
  'Inventory Closing Stock',
  'GST Reconciliation Adjustment',
  'TDS Provision & Reconciliation',
  'Deferred Tax Asset / Liability (DTA/DTL)',
  'Prior Period Items',
  'Related Party Disclosures',
  'Foreign Exchange Gain / Loss',
  'Interest on Capital & Drawings',
  'Partner Remuneration u/s 40(b)',
  'Bonus, Gratuity & Leave Provision',
  'Round Off & Audit Reclassification',
];

export const WORKBENCH_13_AUDIT_AREAS: WorkbenchAuditArea[] = [
  'Cash Verification',
  'Bank Verification & BRS',
  'Debtors & Ageing',
  'Creditors & 43B(h) MSME',
  'Inventory Valuation',
  'Fixed Assets & Depreciation',
  'Loans & Advances',
  'Secured & Unsecured Borrowings',
  'Statutory Dues (GST/TDS/PF/ESI)',
  'Revenue Cutoff & GST Match',
  'Expenses Vouching & 40A(3)/40(a)',
  'TDS Compliance Audit',
  'GST Input & Output Audit',
];

export function buildInitialFinalizationState(clientCode: string, fy: string): AccountingFinalizationState {
  const stageDefs: Array<{ key: AccountingFinalizationStage['key']; title: string }> = [
    { key: 'DATA_IMPORTED', title: '1. Books & Registers Imported (Validated & Deduplicated)' },
    { key: 'LEDGERS_MAPPED', title: '2. Chart of Accounts & Schedule III Mapping Approved' },
    { key: 'SCRUTINY_REVIEWED', title: '3. 18-Check Ledger Scrutiny Cleared / Documented' },
    { key: 'BRS_COMPLETED', title: '4. Bank Reconciliation (BRS) Completed & Matched' },
    { key: 'ADJUSTMENTS_APPROVED', title: '5. Year-End Adjustments Maker-Checker Approved' },
    { key: 'STATUTORY_RECONCILED', title: '6. Cross-Suite GST, Income Tax & TDS Reconciled' },
    { key: 'WORKPAPERS_SIGNED', title: '7. 13-Area Audit Working Papers Signed Off' },
    { key: 'STATEMENTS_GENERATED', title: '8. Extended TB, P&L, Balance Sheet & Cash Flow Verified' },
    { key: 'LOCKED_AND_EXPORTED', title: '9. Books Locked & Exported to Client / ERP / Vault' },
  ];
  return {
    clientCode,
    fy,
    locked: false,
    stages: stageDefs.map((d, idx) => ({
      stageNumber: idx + 1,
      key: d.key,
      title: d.title,
      completed: false,
    })),
  };
}

export async function parseAccountingSpreadsheetUpload(params: {
  file: File;
  clientCode: string;
  fy: string;
  datasetType: UniversalAccountingDatasetType;
  actor: string;
  existingBatchHashes: string[];
}): Promise<{
  staged: UniversalStagedImport;
  isDuplicateFile: boolean;
}> {
  const buf = await params.file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isBinaryOffice =
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf);
  const lowerName = params.file.name.toLowerCase();
  const decodedText = !isBinaryOffice ? decodeUploadedTextBuffer(buf) : '';
  const trimmedText = decodedText.trim();

  let rawRows: Array<Record<string, any>> = [];
  let sourceConnector: UniversalStagedImport['sourceConnector'] = 'excel_csv';

  if (trimmedText.startsWith('<')) {
    const report = parseAccountingAndFinancialXml(decodedText, {
      clientCode: params.clientCode,
      fy: params.fy,
      batchTag: `Workbench XML (${params.file.name})`,
    });
    sourceConnector =
      report.format === 'SAP S/4HANA XML'
        ? 'sap_s4hana'
        : report.format === 'SAP Business One XML'
        ? 'sap_b1'
        : report.format === 'Zoho Books XML'
        ? 'zoho_books'
        : 'tallyprime';
    if (report.vouchers.length > 0 && /day book|journal|sales|purchase|cash|bank|general/i.test(params.datasetType)) {
      rawRows = report.vouchers.flatMap((v) =>
        v.lines.map((ln) => ({
          date: v.voucherDate,
          voucherNo: v.voucherNo,
          voucherType: v.voucherType,
          ledgerName: ln.ledgerName,
          debit: ln.drCr === 'Dr' ? ln.amount : 0,
          credit: ln.drCr === 'Cr' ? ln.amount : 0,
          narration: v.narration,
        }))
      );
    } else if (report.ledgers.length > 0) {
      rawRows = report.ledgers.map((l) => ({
        ledgerName: l.name,
        groupName: l.nature,
        debit: l.openingType === 'Dr' ? l.openingBalance : 0,
        credit: l.openingType === 'Cr' ? l.openingBalance : 0,
      }));
    } else if (report.vouchers.length > 0) {
      rawRows = report.vouchers.map((v) => ({
        date: v.voucherDate,
        voucherNo: v.voucherNo,
        voucherType: v.voucherType,
        debit: v.totalDebit,
        credit: v.totalCredit,
        narration: v.narration,
      }));
    }
  } else if (trimmedText.startsWith('{') || trimmedText.startsWith('[') || lowerName.endsWith('.json')) {
    const parsedJson = JSON.parse(trimmedText);
    const looksLikeSap = Boolean(
      parsedJson?.value ||
        parsedJson?.d?.results ||
        parsedJson?.JournalEntries ||
        parsedJson?.JournalEntryLines ||
        parsedJson?.AccountingDocument
    );
    sourceConnector = looksLikeSap ? 'sap_b1' : 'zoho_books';
    const list = Array.isArray(parsedJson)
      ? parsedJson
      : parsedJson.JournalEntries ||
        parsedJson.ChartOfAccounts ||
        parsedJson.value ||
        parsedJson.d?.results ||
        parsedJson.journals ||
        parsedJson.invoices ||
        parsedJson.bills ||
        parsedJson.expenses ||
        parsedJson.chartofaccounts ||
        parsedJson.accounts ||
        parsedJson.rows ||
        parsedJson.records ||
        [parsedJson];
    rawRows = Array.isArray(list) ? list : [list];
  } else if (!isBinaryOffice && decodedText) {
    const wb = XLSX.read(decodedText, { type: 'string' });
    const sheetName = wb.SheetNames[0];
    rawRows = sheetName ? XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' }) : [];
  } else {
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetName = wb.SheetNames[0];
    rawRows = sheetName ? XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' }) : [];
  }

  const fileHashSha256 = deterministicStringHash(`${params.file.name}:${params.file.size}:${JSON.stringify(rawRows.slice(0, 40))}`);
  const isDuplicateFile = params.existingBatchHashes.includes(fileHashSha256);

  const firstKeys = rawRows[0] ? Object.keys(rawRows[0]) : [];
  const columnMapping: Record<string, string> = {};
  firstKeys.forEach((k) => {
    const lk = k.toLowerCase();
    if (/ledger|account|particular|party/.test(lk)) columnMapping[k] = 'ledgerName';
    else if (/group|head|category/.test(lk)) columnMapping[k] = 'groupName';
    else if (/debit|dr/.test(lk)) columnMapping[k] = 'debit';
    else if (/credit|cr/.test(lk)) columnMapping[k] = 'credit';
    else if (/date/.test(lk)) columnMapping[k] = 'date';
    else if (/voucher|ref|inv/.test(lk)) columnMapping[k] = 'voucherNo';
    else if (/narrat|remark/.test(lk)) columnMapping[k] = 'narration';
    else columnMapping[k] = k;
  });

  const validationErrors: string[] = [];
  if (rawRows.length === 0) {
    validationErrors.push('Uploaded file contains zero structured data rows.');
  }
  const seenRowFingerprints = new Set<string>();
  let duplicateRowsSkipped = 0;
  let validRows = 0;
  const previewRows: Array<Record<string, string | number>> = [];

  rawRows.forEach((r, idx) => {
    const fp = deterministicStringHash(JSON.stringify(r));
    if (seenRowFingerprints.has(fp)) {
      duplicateRowsSkipped++;
      return;
    }
    seenRowFingerprints.add(fp);
    const nonEmptyCount = Object.values(r).filter((v) => String(v ?? '').trim() !== '').length;
    if (nonEmptyCount === 0) {
      validationErrors.push(`Row ${idx + 2}: empty row skipped.`);
      return;
    }
    validRows++;
    if (previewRows.length < 100) {
      const cleanRow: Record<string, string | number> = {};
      Object.entries(r).forEach(([k, v]) => {
        cleanRow[k] = typeof v === 'number' ? v : String(v ?? '');
      });
      previewRows.push(cleanRow);
    }
  });

  return {
    isDuplicateFile,
    staged: {
      id: `imp-${Date.now().toString(36)}`,
      clientCode: params.clientCode,
      fy: params.fy,
      datasetType: params.datasetType,
      sourceConnector,
      fileName: params.file.name,
      fileHashSha256,
      importedAt: new Date().toISOString(),
      importedBy: params.actor,
      totalRows: rawRows.length,
      validRows,
      duplicateRowsSkipped,
      errorRowsCount: validationErrors.length,
      validationErrors,
      columnMapping,
      previewRows,
      status: 'Staged',
    },
  };
}

export function generateDeterministicLedgerMappingSuggestions(params: {
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  existingRules: LedgerMappingRule[];
}): LedgerMappingRule[] {
  const groupMap = new Map(params.groups.map((g) => [g.id, g]));
  const existingSourceSet = new Set(params.existingRules.map((r) => r.sourceLedgerName.toLowerCase()));

  const newRules: LedgerMappingRule[] = [];
  params.ledgers.forEach((l) => {
    if (existingSourceSet.has(l.name.toLowerCase())) return;
    const grp = groupMap.get(l.groupId);
    const s = l.name.toLowerCase();

    let scheduleIIIHead = grp?.scheduleIIIHead || l.nature;
    let gstTag: LedgerMappingRule['gstTag'] = 'N/A';
    let tdsSectionTag = '';
    let itAllowabilityTag: LedgerMappingRule['itAllowabilityTag'] = 'Allowable';

    if (/cgst|sgst|igst|gst input|input gst/.test(s)) {
      scheduleIIIHead = 'Other Current Assets (GST ITC)';
      gstTag = 'ITC Eligible';
    } else if (/output gst|gst payable/.test(s)) {
      scheduleIIIHead = 'Other Current Liabilities (GST Output)';
      gstTag = 'Taxable';
    } else if (/rcm/.test(s)) {
      gstTag = 'RCM';
    } else if (/professional|audit|legal|consult/.test(s)) {
      scheduleIIIHead = 'Other Expenses';
      tdsSectionTag = '194J / Cl. 393';
      itAllowabilityTag = 'Sec 40(a)';
    } else if (/rent/.test(s)) {
      scheduleIIIHead = 'Other Expenses';
      tdsSectionTag = '194I / Cl. 393';
    } else if (/contract|subcontract|labour/.test(s)) {
      tdsSectionTag = '194C / Cl. 393';
    } else if (/salar|wages|bonus/.test(s)) {
      scheduleIIIHead = 'Employee Benefits Expense';
      tdsSectionTag = '192 / Cl. 392';
      itAllowabilityTag = 'Sec 43B';
    } else if (/msme|micro|small/.test(s) || l.isMsmeSupplier) {
      scheduleIIIHead = 'Trade Payables (MSME)';
      itAllowabilityTag = 'Sec 43B(h) MSME';
    } else if (/drawings|personal|club|donation/.test(s)) {
      itAllowabilityTag = 'Sec 37 Disallowable';
    }

    newRules.push({
      id: `map-${deterministicStringHash(`${l.id}:${l.name}`).slice(0, 10)}`,
      sourceLedgerName: l.name,
      sourceGroupName: grp?.name,
      targetLedgerId: l.id,
      targetLedgerName: l.name,
      scheduleIIIHead,
      gstTag,
      tdsSectionTag: tdsSectionTag || undefined,
      itAllowabilityTag,
      suggestionSource: 'Deterministic Rule',
      approvalStatus: 'Pending Approval',
    });
  });

  return newRules;
}

export function run18CheckLedgerScrutiny(params: {
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  vouchers: AccountingVoucher[];
  msmeEntries: Msme43bhItem[];
  financials: FinancialStatementsResult;
  clientCode: string;
  fy: string;
}): LedgerScrutinyFinding[] {
  const findings: LedgerScrutinyFinding[] = [];
  const addFinding = (f: Omit<LedgerScrutinyFinding, 'id' | 'clientCode' | 'fy' | 'reviewerStatus'>) => {
    findings.push({
      id: `scr-${deterministicStringHash(`${params.clientCode}:${params.fy}:${f.checkCode}:${f.ledgerName}:${f.voucherRef || ''}:${f.amount}`).slice(0, 10)}`,
      clientCode: params.clientCode,
      fy: params.fy,
      reviewerStatus: 'Open',
      ...f,
    });
  };

  // 1. Negative Cash / Bank Balance
  params.financials.trialBalance.forEach((tb) => {
    const ldg = params.ledgers.find((l) => l.id === tb.ledgerId);
    const isCashOrBank = Boolean(ldg?.isBankLedger || /cash|bank/i.test(tb.ledgerName));
    if (isCashOrBank && tb.closingCr > 0.01) {
      addFinding({
        checkCode: 'NEG_CASH_BANK',
        checkTitle: '1. Negative Cash / Overdrawn Bank Balance',
        severity: 'High',
        ledgerName: tb.ledgerName,
        amount: tb.closingCr,
        description: `Cash/Bank ledger "${tb.ledgerName}" closed with a Credit balance of ₹${tb.closingCr.toLocaleString('en-IN')}.`,
        statutoryRef: 'SA 500 / Sec 68/69C Cash Verification',
      });
    }
    // 2. Abnormal Debtor Credit Balance
    if (/debtor|receivable/i.test(`${tb.ledgerName} ${tb.groupName}`) && tb.closingCr > 0.01) {
      addFinding({
        checkCode: 'ABNORMAL_DEBTOR_CR',
        checkTitle: '2. Abnormal Debtor Credit Balance',
        severity: 'Medium',
        ledgerName: tb.ledgerName,
        amount: tb.closingCr,
        description: `Debtor ledger carries a Credit balance (advance/unadjusted receipt) of ₹${tb.closingCr.toLocaleString('en-IN')}. Reclassify under Current Liabilities or verify GST on advance.`,
        statutoryRef: 'Schedule III Current Liabilities Reclassification',
      });
    }
    // 3. Abnormal Creditor Debit Balance
    if (/creditor|payable/i.test(`${tb.ledgerName} ${tb.groupName}`) && tb.closingDr > 0.01) {
      addFinding({
        checkCode: 'ABNORMAL_CREDITOR_DR',
        checkTitle: '3. Abnormal Creditor Debit Balance',
        severity: 'Medium',
        ledgerName: tb.ledgerName,
        amount: tb.closingDr,
        description: `Creditor ledger carries a Debit balance (advance to supplier) of ₹${tb.closingDr.toLocaleString('en-IN')}. Reclassify under Loans & Advances.`,
        statutoryRef: 'Schedule III Advances to Suppliers',
      });
    }
    // 4. Suspense / Unclassified Accounts
    if (/suspense|unclassified|clearing|misc/i.test(tb.ledgerName) && (tb.closingDr > 0.01 || tb.closingCr > 0.01)) {
      addFinding({
        checkCode: 'SUSPENSE_UNCLASSIFIED',
        checkTitle: '4. Non-Zero Suspense / Unclassified Account',
        severity: 'High',
        ledgerName: tb.ledgerName,
        amount: Math.max(tb.closingDr, tb.closingCr),
        description: `Suspense account has uncleared closing balance of ₹${Math.max(tb.closingDr, tb.closingCr).toLocaleString('en-IN')}. Must be zero before finalization.`,
        statutoryRef: 'ICAI Finalization Gate',
      });
    }
    // 5. Personal / Non-Business Expense Risk
    if (/personal|drawings|club|family|household|gift/i.test(tb.ledgerName) && tb.closingDr > 0 && tb.nature === 'Expense') {
      addFinding({
        checkCode: 'PERSONAL_EXPENSE_RISK',
        checkTitle: '5. Personal Expense Risk in P&L',
        severity: 'High',
        ledgerName: tb.ledgerName,
        amount: tb.closingDr,
        description: `Expense ledger "${tb.ledgerName}" indicates potential personal expenditure u/s 37(1).`,
        statutoryRef: 'Sec 37(1) / 1961 & Cl. 34 / 2025 Act',
      });
    }
    // 16. Long Outstanding Balances (opening equals closing with zero movement)
    const openBal = tb.openingDr - tb.openingCr;
    const closeBal = tb.closingDr - tb.closingCr;
    if (Math.abs(openBal) > 10000 && tb.periodDr === 0 && tb.periodCr === 0 && Math.abs(openBal - closeBal) < 0.01) {
      addFinding({
        checkCode: 'LONG_OUTSTANDING_BALANCE',
        checkTitle: '16. Dormant / Long-Outstanding Balance',
        severity: 'Low',
        ledgerName: tb.ledgerName,
        amount: Math.abs(closeBal),
        description: `Balance of ₹${Math.abs(closeBal).toLocaleString('en-IN')} remained completely stagnant through FY ${params.fy}.`,
        statutoryRef: 'Sec 41(1) Remission / Provision Review',
      });
    }
  });

  // 17. Opening Balance Difference
  if (Math.abs(params.financials.totalOpeningDr - params.financials.totalOpeningCr) > 0.01) {
    addFinding({
      checkCode: 'OPENING_BALANCE_DIFF',
      checkTitle: '17. Opening Trial Balance Mismatch',
      severity: 'High',
      ledgerName: 'Opening Balances Control',
      amount: Math.abs(params.financials.totalOpeningDr - params.financials.totalOpeningCr),
      description: `Opening Dr (₹${params.financials.totalOpeningDr.toLocaleString('en-IN')}) differs from Opening Cr (₹${params.financials.totalOpeningCr.toLocaleString('en-IN')}).`,
      statutoryRef: 'Double-Entry Opening Continuity',
    });
  }

  // Voucher-level checks (6–15 & 18)
  const voucherFingerprints = new Map<string, AccountingVoucher>();
  const ledgerAmountsMap = new Map<string, number[]>();

  params.vouchers.forEach((v) => {
    if (v.status === 'Cancelled') return;

    // 6. Capital vs Revenue misclassification risk
    v.lines.forEach((ln) => {
      if (/repair|maint|office exp|general exp/i.test(ln.ledgerName) && ln.drCr === 'Dr' && ln.amount >= 50000) {
        addFinding({
          checkCode: 'CAPITAL_VS_REVENUE',
          checkTitle: '6. Capital vs Revenue Threshold Alert',
          severity: 'Medium',
          ledgerName: ln.ledgerName,
          voucherRef: v.voucherNo,
          voucherDate: v.voucherDate,
          amount: ln.amount,
          description: `Single debit of ₹${ln.amount.toLocaleString('en-IN')} under "${ln.ledgerName}" may represent a capital asset addition.`,
          statutoryRef: 'Sec 32 / Fixed Assets Capitalisation',
        });
      }

      // 8. Round Figure Anomaly (>= 50,000 multiple of 10,000)
      if (ln.amount >= 50000 && ln.amount % 10000 === 0 && v.voucherType !== 'Contra' && v.voucherType !== 'Opening Balance') {
        addFinding({
          checkCode: 'ROUND_FIGURE_ANOMALY',
          checkTitle: '8. Large Round-Figure Transaction',
          severity: 'Low',
          ledgerName: ln.ledgerName,
          voucherRef: v.voucherNo,
          voucherDate: v.voucherDate,
          amount: ln.amount,
          description: `Exact round-figure entry of ₹${ln.amount.toLocaleString('en-IN')} in ${v.voucherType} ${v.voucherNo}. Verify invoice/agreement.`,
          statutoryRef: 'SA 240 Analytical Procedures',
        });
      }

      // 15. Related Party Indicators
      if (/director|partner|relative|sister concern|associate|related/i.test(`${ln.ledgerName} ${v.narration}`)) {
        addFinding({
          checkCode: 'RELATED_PARTY_FLAG',
          checkTitle: '15. Related Party Transaction Indicator',
          severity: 'Medium',
          ledgerName: ln.ledgerName,
          voucherRef: v.voucherNo,
          voucherDate: v.voucherDate,
          amount: ln.amount,
          description: `Transaction references related party / director / partner (${v.voucherNo}). Check Sec 40A(2)(b) & AS-18 disclosure.`,
          statutoryRef: 'Sec 40A(2)(b) & AS-18 / Form 3CD Cl. 23',
        });
      }

      const arr = ledgerAmountsMap.get(ln.ledgerName) || [];
      arr.push(ln.amount);
      ledgerAmountsMap.set(ln.ledgerName, arr);
    });

    // 7. Duplicate Voucher (same date + totalDebit + first ledger)
    const primaryLdg = v.lines[0]?.ledgerName || '';
    const fp = `${v.voucherDate}:${v.totalDebit.toFixed(2)}:${primaryLdg.toLowerCase()}`;
    const dup = voucherFingerprints.get(fp);
    if (dup && dup.id !== v.id) {
      addFinding({
        checkCode: 'DUPLICATE_VOUCHER',
        checkTitle: '7. Potential Duplicate Voucher Entry',
        severity: 'High',
        ledgerName: primaryLdg,
        voucherRef: `${v.voucherNo} vs ${dup.voucherNo}`,
        voucherDate: v.voucherDate,
        amount: v.totalDebit,
        description: `Identical date (${v.voucherDate}), primary ledger (${primaryLdg}), and amount ₹${v.totalDebit.toLocaleString('en-IN')}.`,
        statutoryRef: 'Internal Control Duplicate Prevention',
      });
    } else {
      voucherFingerprints.set(fp, v);
    }

    // 9. Weekend / Sunday Entries
    const dt = new Date(`${v.voucherDate}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.getUTCDay() === 0) {
      addFinding({
        checkCode: 'WEEKEND_HOLIDAY_ENTRY',
        checkTitle: '9. Sunday / Holiday Posted Entry',
        severity: 'Low',
        ledgerName: primaryLdg,
        voucherRef: v.voucherNo,
        voucherDate: v.voucherDate,
        amount: v.totalDebit,
        description: `Voucher ${v.voucherNo} was dated on a Sunday (${v.voucherDate}). Confirm operational authenticity.`,
        statutoryRef: 'SA 330 Journal Entry Testing',
      });
    }

    // 10. Backdated / Out-of-FY Entry
    const fyStartYear = Number(params.fy.slice(0, 4));
    if (fyStartYear > 2000 && v.voucherDate) {
      const fyStart = `${fyStartYear}-04-01`;
      const fyEnd = `${fyStartYear + 1}-03-31`;
      if (v.voucherDate < fyStart || v.voucherDate > fyEnd) {
        addFinding({
          checkCode: 'BACKDATED_ENTRY',
          checkTitle: '10. Out-of-Period / Backdated Entry',
          severity: 'High',
          ledgerName: primaryLdg,
          voucherRef: v.voucherNo,
          voucherDate: v.voucherDate,
          amount: v.totalDebit,
          description: `Voucher date ${v.voucherDate} falls outside FY ${params.fy} (${fyStart} to ${fyEnd}).`,
          statutoryRef: 'Cutoff Assertion / AS-5 Prior Period',
        });
      }
    }

    // 11. Missing Narration
    if (!v.narration || v.narration.trim().length < 4) {
      addFinding({
        checkCode: 'MISSING_NARRATION',
        checkTitle: '11. Missing or Inadequate Narration',
        severity: 'Low',
        ledgerName: primaryLdg,
        voucherRef: v.voucherNo,
        voucherDate: v.voucherDate,
        amount: v.totalDebit,
        description: `Voucher ${v.voucherNo} lacks descriptive narration.`,
        statutoryRef: 'Audit Trail & Vouching Standard',
      });
    }

    // 12. Cash Payment > Rs 10,000 Sec 40A(3)
    const hasCashCredit = v.lines.some((l) => l.drCr === 'Cr' && /cash/i.test(l.ledgerName) && l.amount > 10000);
    if (hasCashCredit && v.voucherType !== 'Contra') {
      addFinding({
        checkCode: 'CASH_OVER_10K_40A3',
        checkTitle: '12. Cash Expenditure > ₹10,000 (Sec 40A(3))',
        severity: 'High',
        ledgerName: v.lines.find((l) => l.drCr === 'Dr')?.ledgerName || 'Expense',
        voucherRef: v.voucherNo,
        voucherDate: v.voucherDate,
        amount: v.totalDebit,
        description: `Cash payment of ₹${v.totalDebit.toLocaleString('en-IN')} exceeds ₹10,000 limit; 100% disallowance risk u/s 40A(3).`,
        statutoryRef: 'Sec 40A(3) / Form 3CD Clause 21(d)',
      });
    }

    // 13. TDS Missing Alert on Professional / Rent / Contractor > 30,000
    const hasTdsPayable = v.lines.some((l) => /tds/i.test(l.ledgerName));
    const tdsSectionLine = v.lines.find(
      (l) => l.drCr === 'Dr' && /(professional|legal|audit|consult|rent|contract|commission)/i.test(l.ledgerName) && l.amount >= 30000
    );
    if (tdsSectionLine && !hasTdsPayable) {
      addFinding({
        checkCode: 'TDS_MISSING_OR_LOW',
        checkTitle: '13. Potential Non-Deduction of TDS',
        severity: 'High',
        ledgerName: tdsSectionLine.ledgerName,
        voucherRef: v.voucherNo,
        voucherDate: v.voucherDate,
        amount: tdsSectionLine.amount,
        description: `Expense "${tdsSectionLine.ledgerName}" (₹${tdsSectionLine.amount.toLocaleString('en-IN')}) has no TDS Payable credit line. Check Sec 40(a)(ia) 30% disallowance.`,
        statutoryRef: 'Sec 194C/194I/194J & Sec 40(a)(ia)',
      });
    }

    // 14. GST Missing Alert on Sales/Purchase >= 10,000
    const hasGstLine = v.lines.some((l) => /gst|cgst|sgst|igst/i.test(l.ledgerName));
    if ((v.voucherType === 'Sales' || v.voucherType === 'Purchase') && v.totalDebit >= 10000 && !hasGstLine) {
      addFinding({
        checkCode: 'GST_MISSING_OR_MISMATCH',
        checkTitle: '14. GST Tax Line Absent on Supply Voucher',
        severity: 'Medium',
        ledgerName: primaryLdg,
        voucherRef: v.voucherNo,
        voucherDate: v.voucherDate,
        amount: v.totalDebit,
        description: `${v.voucherType} voucher ${v.voucherNo} (₹${v.totalDebit.toLocaleString('en-IN')}) has no CGST/SGST/IGST line. Confirm exempt/composition applicability.`,
        statutoryRef: 'GSTR-1 / GSTR-3B Supply Matching',
      });
    }
  });

  // 18. Unusual Ledger Spike (> 3x average)
  ledgerAmountsMap.forEach((amounts, ldgName) => {
    if (amounts.length < 3) return;
    const avg = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const maxVal = Math.max(...amounts);
    if (avg > 0 && maxVal > avg * 3 && maxVal >= 50000) {
      addFinding({
        checkCode: 'UNUSUAL_LEDGER_SPIKE',
        checkTitle: '18. Unusual Ledger Transaction Spike',
        severity: 'Medium',
        ledgerName: ldgName,
        amount: maxVal,
        description: `Peak posting ₹${maxVal.toLocaleString('en-IN')} is ${(maxVal / avg).toFixed(1)}× the ledger average (₹${Math.round(avg).toLocaleString('en-IN')}).`,
        statutoryRef: 'Analytical Variance Review (SA 520)',
      });
    }
  });

  return findings;
}

export interface ExtendedTbViews {
  groupWise: Array<{ groupName: string; nature: string; openingNet: number; periodDr: number; periodCr: number; closingDr: number; closingCr: number }>;
  detailedLedgerWise: TrialBalanceRow[];
  comparativeYoY: Array<{ ledgerName: string; currentYearNet: number; priorYearProxyNet: number; variance: number; variancePct: number }>;
  monthlyMovement: Array<{ monthLabel: string; totalDebit: number; totalCredit: number; voucherCount: number }>;
  branchCostCentreWise: Array<{ costCentreName: string; totalDebit: number; totalCredit: number }>;
  consolidated: {
    totalOpeningDr: number;
    totalOpeningCr: number;
    totalPeriodDr: number;
    totalPeriodCr: number;
    totalClosingDr: number;
    totalClosingCr: number;
    isBalanced: boolean;
  };
}

export function buildExtendedTrialBalanceViews(
  financials: FinancialStatementsResult,
  vouchers: AccountingVoucher[],
  costCentres: CostCentre[]
): ExtendedTbViews {
  const grpAgg = new Map<string, { groupName: string; nature: string; openingNet: number; periodDr: number; periodCr: number; closingDr: number; closingCr: number }>();
  financials.trialBalance.forEach((r) => {
    const key = r.groupName;
    const cur = grpAgg.get(key) || {
      groupName: r.groupName,
      nature: r.nature,
      openingNet: 0,
      periodDr: 0,
      periodCr: 0,
      closingDr: 0,
      closingCr: 0,
    };
    cur.openingNet += r.openingDr - r.openingCr;
    cur.periodDr += r.periodDr;
    cur.periodCr += r.periodCr;
    cur.closingDr += r.closingDr;
    cur.closingCr += r.closingCr;
    grpAgg.set(key, cur);
  });

  const comparativeYoY = financials.trialBalance.map((r) => {
    const curNet = r.closingDr - r.closingCr;
    const prevNet = r.openingDr - r.openingCr;
    const variance = curNet - prevNet;
    const variancePct = Math.abs(prevNet) > 0 ? Math.round((variance / Math.abs(prevNet)) * 1000) / 10 : 0;
    return {
      ledgerName: r.ledgerName,
      currentYearNet: curNet,
      priorYearProxyNet: prevNet,
      variance,
      variancePct,
    };
  });

  const monthMap = new Map<string, { monthLabel: string; totalDebit: number; totalCredit: number; voucherCount: number }>();
  vouchers.forEach((v) => {
    if (v.status === 'Cancelled') return;
    const m = (v.voucherDate || '').slice(0, 7) || 'Unknown';
    const cur = monthMap.get(m) || { monthLabel: m, totalDebit: 0, totalCredit: 0, voucherCount: 0 };
    cur.totalDebit += v.totalDebit;
    cur.totalCredit += v.totalCredit;
    cur.voucherCount++;
    monthMap.set(m, cur);
  });

  const ccNameMap = new Map(costCentres.map((c) => [c.id, c.name]));
  const ccAgg = new Map<string, { costCentreName: string; totalDebit: number; totalCredit: number }>();
  vouchers.forEach((v) => {
    if (v.status === 'Cancelled') return;
    v.lines.forEach((l) => {
      const ccName = (l.costCentreId && ccNameMap.get(l.costCentreId)) || 'Head Office / Unallocated';
      const cur = ccAgg.get(ccName) || { costCentreName: ccName, totalDebit: 0, totalCredit: 0 };
      if (l.drCr === 'Dr') cur.totalDebit += l.amount;
      else cur.totalCredit += l.amount;
      ccAgg.set(ccName, cur);
    });
  });

  return {
    groupWise: Array.from(grpAgg.values()),
    detailedLedgerWise: financials.trialBalance,
    comparativeYoY,
    monthlyMovement: Array.from(monthMap.values()).sort((a, b) => a.monthLabel.localeCompare(b.monthLabel)),
    branchCostCentreWise: Array.from(ccAgg.values()),
    consolidated: {
      totalOpeningDr: financials.totalOpeningDr,
      totalOpeningCr: financials.totalOpeningCr,
      totalPeriodDr: financials.totalPeriodDr,
      totalPeriodCr: financials.totalPeriodCr,
      totalClosingDr: financials.totalClosingDr,
      totalClosingCr: financials.totalClosingCr,
      isBalanced: financials.trialBalanced,
    },
  };
}

export function buildApprovedAdjustmentVoucher(
  adj: YearEndAdjustmentEntry,
  ledgers: LedgerAccount[]
): AccountingVoucher {
  if (adj.approvalStatus !== 'Approved & Posted') {
    throw new Error('Adjustment must be Maker-Checker Approved before posting a voucher.');
  }
  const drLdg = ledgers.find((l) => l.name.toLowerCase() === adj.debitLedger.toLowerCase());
  const crLdg = ledgers.find((l) => l.name.toLowerCase() === adj.creditLedger.toLowerCase());
  return {
    id: `vch-adj-${adj.id}`,
    code: adj.clientCode,
    fy: adj.fy,
    voucherNo: `ADJ-${adj.id.slice(-5).toUpperCase()}`,
    voucherType: 'Journal',
    voucherDate: adj.entryDate,
    referenceNo: adj.category,
    narration: `[Year-End Adj: ${adj.category}] ${adj.narration}`,
    lines: [
      {
        id: uid(),
        ledgerId: drLdg?.id || `ldg-adj-${deterministicStringHash(adj.debitLedger).slice(0, 8)}`,
        ledgerName: adj.debitLedger,
        drCr: 'Dr',
        amount: adj.amount,
      },
      {
        id: uid(),
        ledgerId: crLdg?.id || `ldg-adj-${deterministicStringHash(adj.creditLedger).slice(0, 8)}`,
        ledgerName: adj.creditLedger,
        drCr: 'Cr',
        amount: adj.amount,
      },
    ],
    totalDebit: adj.amount,
    totalCredit: adj.amount,
    status: 'Approved',
    createdBy: adj.checkedBy || adj.preparedBy,
    createdAt: adj.checkedAt || adj.preparedAt || new Date().toISOString(),
  };
}

export interface CrossSuiteStatutoryReconSummary {
  gstBooksSales: number;
  gstPortalSales: number;
  gstBooksItc: number;
  gstPortal2bItc: number;
  gstVariance: number;
  tdsBooksPayable: number;
  tdsReturnsDeposited: number;
  tdsVariance: number;
  booksDepreciation: number;
  itActDepreciation: number;
  deferredTaxTimingDiff: number;
  msme43bhAtRisk: number;
  payrollGrossBooked: number;
}

export function computeCrossSuiteStatutoryRecon(
  state: AppState,
  financials: FinancialStatementsResult,
  clientCode: string,
  fy: string
): CrossSuiteStatutoryReconSummary {
  const gstRegs = (state.gstRegisters || []).filter((r) => r.fy === fy && (!clientCode || r.code === clientCode));
  const gstBooksSales = gstRegs.filter((r) => r.registerType === 'Sales').reduce((s, r) => s + r.taxableValue, 0) || financials.totalIncome;
  const gstReturns = (state.gstReturns || []).filter((r) => r.fy === fy && (!clientCode || r.code === clientCode));
  const gstPortalSales = gstReturns.reduce((s, r) => s + (r.taxableValue || 0), 0);
  const gstPortal2bItc = gstReturns.reduce((s, r) => s + (r.itcClaimed || 0), 0);
  const gstBooksItc = financials.trialBalance
    .filter((t) => /input gst|cgst|sgst|igst/i.test(t.ledgerName))
    .reduce((s, t) => s + t.closingDr, 0);

  const tdsBooksPayable = financials.trialBalance
    .filter((t) => /tds/i.test(t.ledgerName))
    .reduce((s, t) => s + t.closingCr, 0);
  const tdsReturnsDeposited = (state.records || [])
    .filter((r) => r.fy === fy && (!clientCode || r.code === clientCode))
    .reduce((s, r) => s + (Number(r.x?.amt || 0) || 0), 0);

  const assets = (state.fixedAssets || []).filter((a) => a.fy === fy && (!clientCode || a.code === clientCode));
  const booksDepreciation = assets.reduce((s, a) => {
    const base = Math.max(0, a.openingWdvBooks + a.additions180Plus + a.additionsUnder180 - a.deletions);
    return s + Math.round((base * a.bookDepRatePct) / 100);
  }, 0);
  const itActDepreciation = assets.reduce((s, a) => {
    const full = Math.max(0, a.openingWdvTax + a.additions180Plus - a.deletions);
    return s + Math.round((full * a.taxDepRatePct) / 100) + Math.round((a.additionsUnder180 * a.taxDepRatePct) / 200);
  }, 0);

  const msme43bhAtRisk = (state.msmeEntries || [])
    .filter((m) => (!clientCode || m.code === clientCode) && (!m.paymentDate || (m.dueDate && m.paymentDate > m.dueDate)))
    .reduce((s, m) => s + m.amount, 0);

  const payrollGrossBooked = (state.payrollRuns || [])
    .filter((p) => p.fy === fy && (!clientCode || p.code === clientCode))
    .reduce((s, p) => s + (p.grossPay || 0), 0);

  return {
    gstBooksSales,
    gstPortalSales,
    gstBooksItc,
    gstPortal2bItc,
    gstVariance: gstBooksSales - gstPortalSales,
    tdsBooksPayable,
    tdsReturnsDeposited,
    tdsVariance: tdsBooksPayable - tdsReturnsDeposited,
    booksDepreciation,
    itActDepreciation,
    deferredTaxTimingDiff: booksDepreciation - itActDepreciation,
    msme43bhAtRisk,
    payrollGrossBooked,
  };
}

export function computeAccountingRatiosAndFundsFlow(financials: FinancialStatementsResult) {
  let currentAssets = 0;
  let currentLiabilities = 0;
  let fixedAssets = 0;
  let borrowings = 0;
  let equity = 0;
  let debtors = 0;
  let creditors = 0;

  financials.trialBalance.forEach((r) => {
    const nm = `${r.ledgerName} ${r.groupName}`.toLowerCase();
    const netDr = Math.max(0, r.closingDr - r.closingCr);
    const netCr = Math.max(0, r.closingCr - r.closingDr);
    if (r.nature === 'Asset') {
      if (/fixed|plant|machinery|furniture|computer|building|equipment/.test(nm)) fixedAssets += netDr;
      else currentAssets += netDr;
      if (/debtor|receivable/.test(nm)) debtors += netDr;
    } else if (r.nature === 'Liability') {
      if (/loan|borrowing|term|secured|unsecured/.test(nm)) borrowings += netCr;
      else currentLiabilities += netCr;
      if (/creditor|payable/.test(nm)) creditors += netCr;
    } else if (r.nature === 'Equity') {
      equity += netCr;
    }
  });

  const effectiveEquity = equity + financials.netProfitLoss;
  const currentRatio = currentLiabilities > 0 ? +(currentAssets / currentLiabilities).toFixed(2) : 0;
  const debtEquityRatio = effectiveEquity > 0 ? +(borrowings / effectiveEquity).toFixed(2) : 0;
  const netProfitMarginPct =
    financials.totalIncome > 0 ? +((financials.netProfitLoss / financials.totalIncome) * 100).toFixed(2) : 0;
  const returnOnEquityPct =
    effectiveEquity > 0 ? +((financials.netProfitLoss / effectiveEquity) * 100).toFixed(2) : 0;
  const workingCapital = currentAssets - currentLiabilities;

  const currentRatioStrict = currentLiabilities > 0 ? +(currentAssets / currentLiabilities).toFixed(2) : null;
  const debtEquityRatioStrict = effectiveEquity > 0 ? +(borrowings / effectiveEquity).toFixed(2) : null;
  const netProfitMarginPctStrict =
    financials.totalIncome > 0 ? +((financials.netProfitLoss / financials.totalIncome) * 100).toFixed(2) : null;
  const grossProfitMarginPctStrict =
    financials.grossSalesRevenue > 0 ? +((financials.grossProfitLoss / financials.grossSalesRevenue) * 100).toFixed(2) : null;
  const returnOnEquityPctStrict =
    effectiveEquity > 0 ? +((financials.netProfitLoss / effectiveEquity) * 100).toFixed(2) : null;
  const returnOnAssetsPctStrict =
    financials.totalAssets > 0 ? +((financials.netProfitLoss / financials.totalAssets) * 100).toFixed(2) : null;
  const debtorsTurnoverStrict =
    debtors > 0 && financials.grossSalesRevenue > 0 ? +(financials.grossSalesRevenue / debtors).toFixed(2) : null;
  const creditorsTurnoverStrict =
    creditors > 0 && financials.purchasesAndDirectCosts > 0
      ? +(financials.purchasesAndDirectCosts / creditors).toFixed(2)
      : null;

  return {
    currentAssets,
    currentLiabilities,
    fixedAssets,
    borrowings,
    effectiveEquity,
    debtors,
    creditors,
    workingCapital,
    currentRatio,
    debtEquityRatio,
    netProfitMarginPct,
    returnOnEquityPct,
    currentRatioStrict,
    debtEquityRatioStrict,
    netProfitMarginPctStrict,
    grossProfitMarginPctStrict,
    returnOnEquityPctStrict,
    returnOnAssetsPctStrict,
    debtorsTurnoverStrict,
    creditorsTurnoverStrict,
    fundsFromOperations: financials.netProfitLoss,
    applicationInWorkingCapital: workingCapital,
  };
}

export function exportWorkbenchXlsx(params: {
  clientName: string;
  fy: string;
  financials: FinancialStatementsResult;
  scrutiny: LedgerScrutinyFinding[];
  adjustments: YearEndAdjustmentEntry[];
}) {
  const wb = XLSX.utils.book_new();
  const tbSheet = XLSX.utils.json_to_sheet(
    params.financials.trialBalance.map((r) => ({
      Ledger: r.ledgerName,
      Group: r.groupName,
      Nature: r.nature,
      'Opening Dr': r.openingDr,
      'Opening Cr': r.openingCr,
      'Period Dr': r.periodDr,
      'Period Cr': r.periodCr,
      'Closing Dr': r.closingDr,
      'Closing Cr': r.closingCr,
    }))
  );
  XLSX.utils.book_append_sheet(wb, tbSheet, 'Trial Balance');

  const scrSheet = XLSX.utils.json_to_sheet(
    params.scrutiny.map((s) => ({
      Check: s.checkTitle,
      Severity: s.severity,
      Ledger: s.ledgerName,
      Voucher: s.voucherRef || '',
      Amount: s.amount,
      Status: s.reviewerStatus,
      StatutoryRef: s.statutoryRef,
      Description: s.description,
    }))
  );
  XLSX.utils.book_append_sheet(wb, scrSheet, 'Ledger Scrutiny (18)');

  const adjSheet = XLSX.utils.json_to_sheet(
    params.adjustments.map((a) => ({
      Category: a.category,
      Date: a.entryDate,
      'Debit Ledger': a.debitLedger,
      'Credit Ledger': a.creditLedger,
      Amount: a.amount,
      Approval: a.approvalStatus,
      PreparedBy: a.preparedBy,
      CheckedBy: a.checkedBy || '',
      Narration: a.narration,
    }))
  );
  XLSX.utils.book_append_sheet(wb, adjSheet, 'Year-End Adjustments');

  XLSX.writeFile(wb, `${params.clientName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Workbench_${params.fy}.xlsx`);
}

export function exportWorkbenchPdf(params: {
  clientName: string;
  fy: string;
  firmName: string;
  financials: FinancialStatementsResult;
  scrutiny: LedgerScrutinyFinding[];
}) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageHeight = pdf.internal.pageSize.getHeight();
  const drawHeader = (title: string, yStart: number): number => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 33, 69);
    pdf.text(params.firmName || 'TaxMaster Pro Practice Hub', 40, yStart);
    pdf.setFontSize(10);
    pdf.setTextColor(136, 19, 55);
    pdf.text(title, 40, yStart + 16);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(51, 65, 85);
    pdf.text(
      `Income: INR ${params.financials.totalIncome.toLocaleString('en-IN')} | Expense: INR ${params.financials.totalExpense.toLocaleString('en-IN')} | Net Profit: INR ${params.financials.netProfitLoss.toLocaleString('en-IN')}`,
      40,
      yStart + 32
    );
    return yStart + 48;
  };

  let y = drawHeader(`Finalization Pack: ${params.clientName} | FY ${params.fy}`, 38);

  const drawTbHeader = (yPos: number) => {
    pdf.setFillColor(15, 33, 69);
    pdf.rect(40, yPos - 10, 515, 16, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(255, 255, 255);
    pdf.text('Ledger Account', 44, yPos);
    pdf.text('Group', 215, yPos);
    pdf.text('Nature', 340, yPos);
    pdf.text('Closing Dr', 425, yPos);
    pdf.text('Closing Cr', 495, yPos);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(15, 23, 42);
    return yPos + 16;
  };

  y = drawTbHeader(y);
  for (const r of params.financials.trialBalance.slice(0, 80)) {
    if (y > pageHeight - 40) {
      pdf.addPage();
      y = drawTbHeader(44);
    }
    pdf.setFontSize(7.5);
    pdf.text(String(r.ledgerName || '').slice(0, 34), 44, y);
    pdf.text(String(r.groupName || '').slice(0, 22), 215, y);
    pdf.text(String(r.nature || '').slice(0, 14), 340, y);
    pdf.text(r.closingDr.toLocaleString('en-IN'), 425, y);
    pdf.text(r.closingCr.toLocaleString('en-IN'), 495, y);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(40, y + 3, 555, y + 3);
    y += 14;
  }

  if (params.scrutiny.length > 0) {
    pdf.addPage();
    y = drawHeader(`Automated 18-Check Ledger Scrutiny Summary (${params.scrutiny.length} Findings)`, 38);
    const drawScrHeader = (yPos: number) => {
      pdf.setFillColor(136, 19, 55);
      pdf.rect(40, yPos - 10, 515, 16, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(255, 255, 255);
      pdf.text('Check', 44, yPos);
      pdf.text('Severity', 225, yPos);
      pdf.text('Ledger', 280, yPos);
      pdf.text('Amount (INR)', 415, yPos);
      pdf.text('Status', 495, yPos);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      return yPos + 16;
    };
    y = drawScrHeader(y);
    for (const s of params.scrutiny.slice(0, 80)) {
      if (y > pageHeight - 40) {
        pdf.addPage();
        y = drawScrHeader(44);
      }
      pdf.setFontSize(7.5);
      pdf.text(String(s.checkTitle || '').slice(0, 36), 44, y);
      pdf.text(String(s.severity || ''), 225, y);
      pdf.text(String(s.ledgerName || '').slice(0, 24), 280, y);
      pdf.text(s.amount.toLocaleString('en-IN'), 415, y);
      pdf.text(String(s.reviewerStatus || '').slice(0, 14), 495, y);
      pdf.setDrawColor(226, 232, 240);
      pdf.line(40, y + 3, 555, y + 3);
      y += 14;
    }
  }

  pdf.save(`${params.clientName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Financial_Pack_${params.fy}.pdf`);
}

export async function exportWorkbenchDocx(params: {
  clientName: string;
  fy: string;
  firmName: string;
  financials: FinancialStatementsResult;
  workpapers: WorkbenchAuditWorkpaper[];
}) {
  const rows = [
    new TableRow({
      children: ['Audit Area', 'Sample Tested', 'Exceptions', 'Sign-Off Status'].map(
        (h) =>
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: h, bold: true })] })],
          })
      ),
    }),
    ...params.workpapers.map(
      (w) =>
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph(w.area)] }),
            new TableCell({ children: [new Paragraph(String(w.sampleTestedCount))] }),
            new TableCell({ children: [new Paragraph(String(w.exceptionsFound))] }),
            new TableCell({ children: [new Paragraph(w.signOffStatus)] }),
          ],
        })
    ),
  ];

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: params.firmName || 'TaxMaster Pro Practice Hub', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ text: `Audit & Accounting Finalization Memo - ${params.clientName} (FY ${params.fy})`, heading: HeadingLevel.HEADING_2 }),
          new Paragraph({
            text: `Total Income: INR ${params.financials.totalIncome.toLocaleString('en-IN')} | Total Expense: INR ${params.financials.totalExpense.toLocaleString('en-IN')} | Net Profit/Loss: INR ${params.financials.netProfitLoss.toLocaleString('en-IN')} | Trial Balance Status: ${params.financials.trialBalanced ? 'Balanced (Dr=Cr)' : 'Imbalanced'}`,
          }),
          new Paragraph({ text: 'Audit Working Papers Summary (13 Areas)', heading: HeadingLevel.HEADING_2 }),
          new Table({ rows }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.clientName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Finalization_Memo_${params.fy}.docx`;
  a.click();
  URL.revokeObjectURL(url);
}
