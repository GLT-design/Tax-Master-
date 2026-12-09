import * as XLSX from 'xlsx';
import {
  AccountGroup,
  AccountingVoucher,
  AppState,
  ErpConnectionConfig,
  ErpConnectorType,
  LedgerAccount,
  TallyDatasetKind,
  VoucherLine,
  VoucherType,
} from '../types';
import { deterministicStringHash } from './cloudSyncEngine';
import { uid } from './tds';
import { decodeUploadedTextBuffer, parseAccountingAndFinancialXml } from './xmlFinancialEngine';

export const TALLY_27_DATASETS: TallyDatasetKind[] = [
  'Company Information',
  'Accounting Periods',
  'Chart of Accounts',
  'Account Groups',
  'Ledgers',
  'Opening Balances',
  'Cost Categories',
  'Cost Centres',
  'Voucher Types',
  'Journal Vouchers',
  'Sales Vouchers',
  'Purchase Vouchers',
  'Payment Vouchers',
  'Receipt Vouchers',
  'Contra Vouchers',
  'Debit Notes',
  'Credit Notes',
  'Cash Book',
  'Bank Book',
  'Day Book',
  'Trial Balance',
  'Profit & Loss Statement',
  'Balance Sheet',
  'GST Classification & Tax Ledgers',
  'TDS Ledgers & Transactions',
  'Receivables & Payables Ageing',
  'Inventory & Fixed Asset Masters',
];

export interface NormalizedErpExtract {
  sourceSoftware: string;
  companyName: string;
  fyDetected?: string;
  detectedDatasets: TallyDatasetKind[];
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
  vouchers: AccountingVoucher[];
  warnings: string[];
}

function inferNatureFromGroupName(name: string): LedgerAccount['nature'] {
  const s = name.toLowerCase();
  if (/(capital|reserve|equity|retained|partner|share)/.test(s)) return 'Equity';
  if (/(sales|revenue|income|interest received|discount received|receipt)/.test(s)) return 'Income';
  if (/(purchase|expense|salary|rent|charges|depreciation|direct|indirect|cost)/.test(s)) return 'Expense';
  if (/(creditor|payable|loan|liability|duties|tax|provision|tds payable|gst payable)/.test(s)) return 'Liability';
  return 'Asset';
}

export function synthesizeGroupsForLedgers(
  ledgers: LedgerAccount[],
  clientCode: string,
  sourcePrefix = 'erp',
  existingGroups: AccountGroup[] = []
): AccountGroup[] {
  const existingIds = new Set(existingGroups.map((g) => g.id));
  const out = [...existingGroups];
  const natureMeta: Record<LedgerAccount['nature'], { name: string; scheduleIIIHead: string }> = {
    Equity: { name: 'Share Capital & Reserves', scheduleIIIHead: 'Shareholders Funds' },
    Asset: { name: 'Current & Non-Current Assets', scheduleIIIHead: 'Current / Non-Current Assets' },
    Liability: { name: 'Borrowings, Creditors & Liabilities', scheduleIIIHead: 'Current / Non-Current Liabilities' },
    Income: { name: 'Revenue & Other Income', scheduleIIIHead: 'Revenue from Operations' },
    Expense: { name: 'Purchases & Operating Expenses', scheduleIIIHead: 'Operating & Admin Expenses' },
  };
  ledgers.forEach((l) => {
    const gid = l.groupId || `grp-${clientCode}-${sourcePrefix}-${l.nature.toLowerCase()}`;
    if (!existingIds.has(gid)) {
      existingIds.add(gid);
      const meta = natureMeta[l.nature] || natureMeta.Asset;
      out.push({
        id: gid,
        code: clientCode,
        name: meta.name,
        nature: l.nature,
        scheduleIIIHead: meta.scheduleIIIHead,
      });
    }
  });
  return out;
}

export function synthesizeMissingLedgersFromVouchers(
  existingLedgers: LedgerAccount[],
  vouchers: AccountingVoucher[],
  clientCode: string,
  sourcePrefix = 'erp'
): LedgerAccount[] {
  const seen = new Set(existingLedgers.map((l) => l.name.toLowerCase()));
  const existingNames = existingLedgers.map((l) => l.name.toLowerCase());
  const out = [...existingLedgers];
  vouchers.forEach((v) => {
    v.lines.forEach((ln) => {
      const cleanName = (ln.ledgerName || '').trim();
      const lowerName = cleanName.toLowerCase();
      if (
        !cleanName ||
        seen.has(lowerName) ||
        existingNames.some((n) => n.startsWith(`${lowerName} - `) || lowerName.startsWith(`${n} - `))
      ) {
        return;
      }
      seen.add(lowerName);
      const nature = inferNatureFromGroupName(cleanName);
      out.push({
        id: `ldg-${sourcePrefix}-${deterministicStringHash(`${clientCode}:${cleanName}`).slice(0, 10)}`,
        code: clientCode,
        name: cleanName,
        groupId: `grp-${clientCode}-${sourcePrefix}-${nature.toLowerCase()}`,
        nature,
        openingBalance: 0,
        openingType: nature === 'Asset' || nature === 'Expense' ? 'Dr' : 'Cr',
        isBankLedger: /\b(bank|cash|current a\/c|savings)\b/i.test(cleanName),
        active: true,
      });
    });
  });
  return out;
}

export function parseTallyXmlToNormalized(
  xmlInput: string | ArrayBuffer,
  clientCode: string,
  fy: string
): NormalizedErpExtract {
  const xmlText = typeof xmlInput === 'string' ? xmlInput : decodeUploadedTextBuffer(xmlInput);
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(xmlText)) {
    throw new Error('Blocked unsafe XML DOCTYPE/ENTITY declaration (XXE security protection).');
  }

  const report = parseAccountingAndFinancialXml(xmlText, {
    clientCode,
    fy,
    batchTag: 'TallyPrime XML Connector',
  });

  const detectedDatasets = new Set<TallyDatasetKind>(['Company Information', 'Accounting Periods']);
  if (report.groups.length > 0) detectedDatasets.add('Account Groups');
  if (report.ledgers.length > 0) {
    detectedDatasets.add('Ledgers');
    detectedDatasets.add('Chart of Accounts');
    if (report.ledgers.some((l) => l.openingBalance > 0)) detectedDatasets.add('Opening Balances');
    if (report.ledgers.some((l) => /gst|cgst|sgst|igst/i.test(l.name))) {
      detectedDatasets.add('GST Classification & Tax Ledgers');
    }
    if (report.ledgers.some((l) => /tds/i.test(l.name))) {
      detectedDatasets.add('TDS Ledgers & Transactions');
    }
    if (report.ledgers.some((l) => l.isBankLedger)) {
      detectedDatasets.add('Bank Book');
    }
  }
  if (report.costCentres.length > 0) detectedDatasets.add('Cost Centres');
  if (report.vouchers.length > 0) {
    detectedDatasets.add('Day Book');
    report.vouchers.forEach((v) => {
      if (v.voucherType === 'Journal') detectedDatasets.add('Journal Vouchers');
      if (v.voucherType === 'Sales') detectedDatasets.add('Sales Vouchers');
      if (v.voucherType === 'Purchase') detectedDatasets.add('Purchase Vouchers');
      if (v.voucherType === 'Payment') detectedDatasets.add('Payment Vouchers');
      if (v.voucherType === 'Receipt') detectedDatasets.add('Receipt Vouchers');
      if (v.voucherType === 'Contra') detectedDatasets.add('Contra Vouchers');
      if (v.voucherType === 'Debit Note') detectedDatasets.add('Debit Notes');
      if (v.voucherType === 'Credit Note') detectedDatasets.add('Credit Notes');
    });
  }
  if (report.reportedTotals.trialBalanceDr > 0 || report.reportedTotals.trialBalanceCr > 0) {
    detectedDatasets.add('Trial Balance');
  }
  if (report.reportedTotals.pnlIncome > 0 || report.reportedTotals.pnlExpense > 0) {
    detectedDatasets.add('Profit & Loss Statement');
  }
  if (report.reportedTotals.bsTotalAssets > 0 || report.reportedTotals.bsTotalLiabilitiesEquity > 0) {
    detectedDatasets.add('Balance Sheet');
  }
  if (report.fixedAssets.length > 0 || report.inventoryItems.length > 0) {
    detectedDatasets.add('Inventory & Fixed Asset Masters');
  }

  return {
    sourceSoftware: report.format === 'TallyPrime XML' ? 'TallyPrime' : report.format,
    companyName: report.companyName === clientCode ? '' : report.companyName,
    fyDetected: report.fyDetected,
    detectedDatasets: Array.from(detectedDatasets),
    groups:
      report.explicitGroupCount && report.explicitGroupCount > 0
        ? report.groups.slice(0, report.explicitGroupCount)
        : report.groups,
    ledgers: synthesizeMissingLedgersFromVouchers(report.ledgers, report.vouchers, clientCode, 'tally'),
    vouchers: report.vouchers,
    warnings: report.validation.warnings,
  };
}

function buildBalancedSingleEntryVoucher(params: {
  idSeed: string;
  clientCode: string;
  fy: string;
  voucherNo: string;
  voucherType: VoucherType;
  voucherDate: string;
  narration: string;
  primaryLedger: string;
  primarySide: 'Dr' | 'Cr';
  counterLedger: string;
  amount: number;
  taxAmount?: number;
  taxLedger?: string;
  actor: string;
}): AccountingVoucher | null {
  const totalAmt = Math.abs(Number(params.amount || 0));
  const taxAmt = Math.min(totalAmt, Math.max(0, Number(params.taxAmount || 0)));
  const baseAmt = Math.max(0, totalAmt - taxAmt);
  if (totalAmt <= 0) return null;

  const counterSide: 'Dr' | 'Cr' = params.primarySide === 'Dr' ? 'Cr' : 'Dr';
  const lines: VoucherLine[] = [
    {
      id: uid(),
      ledgerId: `ldg-zoho-${deterministicStringHash(`${params.clientCode}:${params.primaryLedger}`).slice(0, 10)}`,
      ledgerName: params.primaryLedger,
      drCr: params.primarySide,
      amount: totalAmt,
    },
  ];
  if (baseAmt > 0) {
    lines.push({
      id: uid(),
      ledgerId: `ldg-zoho-${deterministicStringHash(`${params.clientCode}:${params.counterLedger}`).slice(0, 10)}`,
      ledgerName: params.counterLedger,
      drCr: counterSide,
      amount: baseAmt,
    });
  }
  if (taxAmt > 0) {
    const tName = params.taxLedger || (counterSide === 'Cr' ? 'Output GST Payable' : 'Input GST Credit');
    lines.push({
      id: uid(),
      ledgerId: `ldg-zoho-${deterministicStringHash(`${params.clientCode}:${tName}`).slice(0, 10)}`,
      ledgerName: tName,
      drCr: counterSide,
      amount: taxAmt,
    });
  }
  const totalDebit = lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
  const totalCredit = lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
  return {
    id: `vch-zoho-${deterministicStringHash(`${params.clientCode}:${params.idSeed}:${totalDebit}`).slice(0, 12)}`,
    code: params.clientCode,
    fy: params.fy,
    voucherNo: params.voucherNo,
    voucherType: params.voucherType,
    voucherDate: params.voucherDate,
    narration: params.narration,
    lines,
    totalDebit,
    totalCredit,
    status: Math.abs(totalDebit - totalCredit) <= 0.01 ? 'Approved' : 'Draft',
    createdBy: params.actor,
    createdAt: new Date().toISOString(),
  };
}

export function parseZohoPayloadToNormalized(
  rawInput: string | ArrayBuffer,
  clientCode: string,
  fy: string
): NormalizedErpExtract {
  const isBinaryBuffer =
    rawInput instanceof ArrayBuffer &&
    (() => {
      const b = new Uint8Array(rawInput);
      return (b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b) || (b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf);
    })();

  const rawText = !isBinaryBuffer
    ? (typeof rawInput === 'string' ? rawInput : decodeUploadedTextBuffer(rawInput)).trim()
    : '';

  if (rawText.startsWith('<')) {
    const zReport = parseAccountingAndFinancialXml(rawText, {
      clientCode,
      fy,
      batchTag: 'Zoho Books XML Connector',
    });
    return {
      sourceSoftware: zReport.format === 'TallyPrime XML' ? 'TallyPrime XML' : 'Zoho Books XML',
      companyName: zReport.companyName === clientCode ? '' : zReport.companyName,
      fyDetected: zReport.fyDetected,
      detectedDatasets: ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
      groups:
        zReport.explicitGroupCount && zReport.explicitGroupCount > 0
          ? zReport.groups.slice(0, zReport.explicitGroupCount)
          : zReport.groups,
      ledgers: synthesizeMissingLedgersFromVouchers(zReport.ledgers, zReport.vouchers, clientCode, 'zoho'),
      vouchers: zReport.vouchers,
      warnings: zReport.validation.warnings,
    };
  }

  const ledgers: LedgerAccount[] = [];
  const vouchers: AccountingVoucher[] = [];
  const warnings: string[] = [];
  let orgName = '';

  if (rawText && (rawText.startsWith('{') || rawText.startsWith('['))) {
    const parsed = JSON.parse(rawText);
    orgName =
      parsed?.organization?.name ||
      parsed?.company_name ||
      parsed?.organization_name ||
      parsed?.journals?.[0]?.organization_name ||
      '';

    const coaList = Array.isArray(parsed?.chartofaccounts)
      ? parsed.chartofaccounts
      : Array.isArray(parsed?.accounts)
      ? parsed.accounts
      : [];
    coaList.forEach((acc: any) => {
      const name = String(acc.account_name || acc.name || '').trim();
      if (!name) return;
      const typeStr = String(acc.account_type || '');
      const nature = inferNatureFromGroupName(typeStr || name);
      ledgers.push({
        id: `ldg-zoho-${deterministicStringHash(`${clientCode}:${acc.account_id || name}`).slice(0, 10)}`,
        code: clientCode,
        name,
        groupId: `grp-${clientCode}-zoho-${nature.toLowerCase()}`,
        nature,
        openingBalance: Math.abs(Number(acc.opening_balance || acc.current_balance || 0)),
        openingType: nature === 'Asset' || nature === 'Expense' ? 'Dr' : 'Cr',
        isBankLedger: /bank|cash/i.test(typeStr || name),
        active: acc.is_active !== false,
      });
    });

    const journalList = Array.isArray(parsed?.journals)
      ? parsed.journals
      : Array.isArray(parsed) && (parsed[0]?.line_items || parsed[0]?.journal_date)
      ? parsed
      : [];
    journalList.forEach((j: any, idx: number) => {
      const rawLines = Array.isArray(j.line_items) ? j.line_items : [];
      const lines: VoucherLine[] = rawLines
        .map((li: any) => {
          const amt = Math.abs(Number(li.amount || 0));
          if (!amt) return null;
          const lName = String(li.account_name || 'Zoho Account').trim();
          return {
            id: uid(),
            ledgerId: `ldg-zoho-${deterministicStringHash(`${clientCode}:${li.account_id || lName}`).slice(0, 10)}`,
            ledgerName: lName,
            drCr: String(li.debit_or_credit || '').toLowerCase() === 'debit' ? 'Dr' : 'Cr',
            amount: amt,
          } as VoucherLine;
        })
        .filter(Boolean) as VoucherLine[];

      const totalDebit = lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
      const totalCredit = lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
      if (lines.length >= 2) {
        vouchers.push({
          id: `vch-zoho-${deterministicStringHash(`${clientCode}:${j.journal_id || idx}:${totalDebit}`).slice(0, 12)}`,
          code: clientCode,
          fy,
          voucherNo: String(j.journal_number || j.reference_number || `ZOHO-${idx + 1}`),
          voucherType: 'Journal',
          voucherDate: String(j.journal_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
          narration: String(j.notes || 'Synced from Zoho Books'),
          lines,
          totalDebit,
          totalCredit,
          status: Math.abs(totalDebit - totalCredit) <= 0.01 ? 'Approved' : 'Draft',
          createdBy: 'Zoho Books Connector',
          createdAt: new Date().toISOString(),
        });
      } else if (rawLines.length > 0) {
        warnings.push(`Skipped Zoho journal #${j.journal_number || idx + 1}: imbalanced or incomplete lines.`);
      }
    });

    const invoices = Array.isArray(parsed?.invoices) ? parsed.invoices : [];
    invoices.forEach((inv: any, idx: number) => {
      const v = buildBalancedSingleEntryVoucher({
        idSeed: String(inv.invoice_id || inv.invoice_number || `INV-${idx + 1}`),
        clientCode,
        fy,
        voucherNo: String(inv.invoice_number || `ZINV-${idx + 1}`),
        voucherType: 'Sales',
        voucherDate: String(inv.date || inv.invoice_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        narration: String(inv.notes || `Zoho Invoice - ${inv.customer_name || 'Customer'}`),
        primaryLedger: String(inv.customer_name || 'Sundry Debtors Control'),
        primarySide: 'Dr',
        counterLedger: String(inv.line_items?.[0]?.account_name || 'Sales Revenue'),
        amount: Number(inv.total || inv.sub_total || 0),
        taxAmount: Number(inv.tax_total || 0),
        taxLedger: 'Output GST Payable',
        actor: 'Zoho Books Connector',
      });
      if (v) vouchers.push(v);
    });

    const bills = Array.isArray(parsed?.bills) ? parsed.bills : [];
    bills.forEach((bill: any, idx: number) => {
      const v = buildBalancedSingleEntryVoucher({
        idSeed: String(bill.bill_id || bill.bill_number || `BILL-${idx + 1}`),
        clientCode,
        fy,
        voucherNo: String(bill.bill_number || `ZBILL-${idx + 1}`),
        voucherType: 'Purchase',
        voucherDate: String(bill.date || bill.bill_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        narration: String(bill.notes || `Zoho Bill - ${bill.vendor_name || 'Vendor'}`),
        primaryLedger: String(bill.vendor_name || 'Sundry Creditors Control'),
        primarySide: 'Cr',
        counterLedger: String(bill.line_items?.[0]?.account_name || 'Purchases & Direct Cost'),
        amount: Number(bill.total || bill.sub_total || 0),
        taxAmount: Number(bill.tax_total || 0),
        taxLedger: 'Input GST Credit',
        actor: 'Zoho Books Connector',
      });
      if (v) vouchers.push(v);
    });

    const expenses = Array.isArray(parsed?.expenses) ? parsed.expenses : [];
    expenses.forEach((exp: any, idx: number) => {
      const v = buildBalancedSingleEntryVoucher({
        idSeed: String(exp.expense_id || exp.reference_number || `EXP-${idx + 1}`),
        clientCode,
        fy,
        voucherNo: String(exp.reference_number || `ZEXP-${idx + 1}`),
        voucherType: 'Payment',
        voucherDate: String(exp.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        narration: String(exp.description || exp.notes || `Zoho Expense - ${exp.account_name || 'Expense'}`),
        primaryLedger: String(exp.paid_through_account_name || 'Main Current Bank Account'),
        primarySide: 'Cr',
        counterLedger: String(exp.account_name || 'Office & Admin Expenses'),
        amount: Number(exp.total || exp.amount || 0),
        taxAmount: Number(exp.tax_amount || 0),
        taxLedger: 'Input GST Credit',
        actor: 'Zoho Books Connector',
      });
      if (v) vouchers.push(v);
    });

    const finalZohoJsonLedgers = synthesizeMissingLedgersFromVouchers(ledgers, vouchers, clientCode, 'zoho');
    return {
      sourceSoftware: 'Zoho Books',
      companyName: orgName,
      fyDetected: fy,
      detectedDatasets: ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
      groups: synthesizeGroupsForLedgers(finalZohoJsonLedgers, clientCode, 'zoho'),
      ledgers: finalZohoJsonLedgers,
      vouchers,
      warnings,
    };
  }

  // CSV / TSV / Excel Zoho Export
  const wb = isBinaryBuffer
    ? XLSX.read(new Uint8Array(rawInput as ArrayBuffer), { type: 'array' })
    : XLSX.read(rawText, { type: 'string' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = sheet ? (XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[]) : [];

  const pickCol = (row: Record<string, any>, patterns: RegExp[]) => {
    for (const k of Object.keys(row)) {
      if (patterns.some((p) => p.test(k.trim())) && row[k] !== undefined && row[k] !== '') {
        return row[k];
      }
    }
    return '';
  };

  if (rows.length > 0 && rows.some((r) => pickCol(r, [/account\s*type/i, /opening\s*balance/i]) !== '') && !rows.some((r) => pickCol(r, [/debit/i, /credit/i, /invoice\s*number/i, /bill\s*number/i]) !== '')) {
    rows.forEach((r) => {
      const name = String(pickCol(r, [/^account\s*name$/i, /^account\s*head$/i, /^head\s*of\s*account$/i, /^sub[- ]?ledger$/i, /^ledger\s*name$/i, /^account$/i, /^ledger$/i, /^particulars$/i, /^name$/i])).trim();
      if (!name) return;
      const typeStr = String(pickCol(r, [/account\s*type/i, /type/i, /group/i]));
      const bal = Number(String(pickCol(r, [/opening/i, /balance/i])).replace(/[^0-9.-]/g, '')) || 0;
      const nature = inferNatureFromGroupName(typeStr || name);
      ledgers.push({
        id: `ldg-zoho-${deterministicStringHash(`${clientCode}:${name}`).slice(0, 10)}`,
        code: clientCode,
        name,
        groupId: `grp-${clientCode}-zoho-${nature.toLowerCase()}`,
        nature,
        openingBalance: Math.abs(bal),
        openingType: bal < 0 ? 'Cr' : nature === 'Asset' || nature === 'Expense' ? 'Dr' : 'Cr',
        isBankLedger: /bank|cash/i.test(typeStr || name),
        active: true,
      });
    });
  } else {
    const grouped = new Map<string, Record<string, any>[]>();
    rows.forEach((r, idx) => {
      const key = String(
        pickCol(r, [
          /journal\s*number/i,
          /invoice\s*number/i,
          /bill\s*number/i,
          /reference\s*number/i,
          /voucher\s*no/i,
          /entry\s*number/i,
        ]) || `ZROW-${idx + 1}`
      ).trim();
      grouped.set(key, [...(grouped.get(key) || []), r]);
    });

    grouped.forEach((grpRows, key) => {
      const first = grpRows[0];
      const orgHint = String(pickCol(first, [/organization/i, /company/i])).trim();
      if (orgHint && !orgName) orgName = orgHint;
      const dt = String(pickCol(first, [/journal\s*date/i, /invoice\s*date/i, /bill\s*date/i, /^date$/i]) || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const notes = String(pickCol(first, [/notes/i, /description/i, /narration/i, /particulars/i]) || 'Imported from Zoho Books CSV/Excel');

      const drCrLines: VoucherLine[] = grpRows
        .map((r) => {
          const dr = Math.abs(Number(String(pickCol(r, [/^debit$/i, /\bdr\b/i])).replace(/[^0-9.-]/g, '')) || 0);
          const cr = Math.abs(Number(String(pickCol(r, [/^credit$/i, /\bcr\b/i])).replace(/[^0-9.-]/g, '')) || 0);
          const amt = dr > 0 ? dr : cr;
          if (amt <= 0) return null;
          const lName = String(pickCol(r, [/account\s*name/i, /account\s*head/i, /head\s*of\s*account/i, /sub[- ]?ledger/i, /ledger\s*name/i, /^account$/i, /ledger/i, /particulars/i]) || 'Zoho Account').trim();
          return {
            id: uid(),
            ledgerId: `ldg-zoho-${deterministicStringHash(`${clientCode}:${lName}`).slice(0, 10)}`,
            ledgerName: lName,
            drCr: (dr > 0 ? 'Dr' : 'Cr') as 'Dr' | 'Cr',
            amount: amt,
          };
        })
        .filter(Boolean) as VoucherLine[];

      if (drCrLines.length >= 2) {
        const totalDebit = drCrLines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
        const totalCredit = drCrLines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
        vouchers.push({
          id: `vch-zoho-csv-${deterministicStringHash(`${clientCode}:${key}:${totalDebit}`).slice(0, 12)}`,
          code: clientCode,
          fy,
          voucherNo: key,
          voucherType: 'Journal',
          voucherDate: dt,
          narration: notes,
          lines: drCrLines,
          totalDebit,
          totalCredit,
          status: Math.abs(totalDebit - totalCredit) <= 0.01 ? 'Approved' : 'Draft',
          createdBy: 'Zoho Books CSV/Excel',
          createdAt: new Date().toISOString(),
        });
      } else {
        // Check Zoho Invoices / Bills / Expenses single-row tabular export
        const customer = String(pickCol(first, [/customer\s*name/i, /customer/i])).trim();
        const vendor = String(pickCol(first, [/vendor\s*name/i, /vendor/i, /supplier/i])).trim();
        const total = Math.abs(Number(String(pickCol(first, [/^total$/i, /invoice\s*total/i, /bill\s*total/i, /amount/i])).replace(/[^0-9.-]/g, '')) || 0);
        const tax = Math.abs(Number(String(pickCol(first, [/tax\s*total/i, /tax\s*amount/i, /gst/i])).replace(/[^0-9.-]/g, '')) || 0);
        if (total > 0 && (customer || vendor)) {
          const v = buildBalancedSingleEntryVoucher({
            idSeed: key,
            clientCode,
            fy,
            voucherNo: key,
            voucherType: customer ? 'Sales' : 'Purchase',
            voucherDate: dt,
            narration: notes,
            primaryLedger: customer || vendor,
            primarySide: customer ? 'Dr' : 'Cr',
            counterLedger: String(pickCol(first, [/account\s*name/i, /^account$/i]) || (customer ? 'Sales Revenue' : 'Purchases & Direct Cost')),
            amount: total,
            taxAmount: tax,
            taxLedger: customer ? 'Output GST Payable' : 'Input GST Credit',
            actor: 'Zoho Books CSV/Excel',
          });
          if (v) vouchers.push(v);
        }
      }
    });
  }

  const finalZohoCsvLedgers = synthesizeMissingLedgersFromVouchers(ledgers, vouchers, clientCode, 'zoho');
  return {
    sourceSoftware: 'Zoho Books',
    companyName: orgName,
    fyDetected: fy,
    detectedDatasets: ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
    groups: synthesizeGroupsForLedgers(finalZohoCsvLedgers, clientCode, 'zoho'),
    ledgers: finalZohoCsvLedgers,
    vouchers,
    warnings,
  };
}

export function parseSapOdataPayloadToNormalized(
  rawInput: string | ArrayBuffer,
  product: 'SAP Business One' | 'SAP S/4HANA',
  clientCode: string,
  fy: string
): NormalizedErpExtract {
  const isBinaryBuffer =
    rawInput instanceof ArrayBuffer &&
    (() => {
      const b = new Uint8Array(rawInput);
      return (b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b) || (b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf);
    })();
  const rawText = !isBinaryBuffer
    ? (typeof rawInput === 'string' ? rawInput : decodeUploadedTextBuffer(rawInput)).trim()
    : '';

  if (rawText.startsWith('<')) {
    const sapReport = parseAccountingAndFinancialXml(rawText, {
      clientCode,
      fy,
      batchTag: `${product} XML Connector`,
    });
    return {
      sourceSoftware:
        sapReport.format === 'SAP S/4HANA XML' || sapReport.format === 'SAP Business One XML'
          ? sapReport.format
          : `${product} XML`,
      companyName: sapReport.companyName === clientCode ? '' : sapReport.companyName,
      fyDetected: sapReport.fyDetected,
      detectedDatasets: ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
      groups:
        sapReport.explicitGroupCount && sapReport.explicitGroupCount > 0
          ? sapReport.groups.slice(0, sapReport.explicitGroupCount)
          : sapReport.groups,
      ledgers: synthesizeMissingLedgersFromVouchers(sapReport.ledgers, sapReport.vouchers, clientCode, 'sap'),
      vouchers: sapReport.vouchers,
      warnings: sapReport.validation.warnings,
    };
  }

  const ledgers: LedgerAccount[] = [];
  const vouchers: AccountingVoucher[] = [];
  const warnings: string[] = [];
  let companyHint = '';

  if (rawText && (rawText.startsWith('{') || rawText.startsWith('['))) {
    const parsed = JSON.parse(rawText);
    companyHint =
      parsed?.CompanyName ||
      parsed?.companyName ||
      parsed?.CompanyDB ||
      parsed?.company_name ||
      '';

    const coaRows = Array.isArray(parsed?.ChartOfAccounts) ? parsed.ChartOfAccounts : [];
    const journalRows = Array.isArray(parsed?.JournalEntries) ? parsed.JournalEntries : [];
    const rows: any[] = [
      ...coaRows,
      ...journalRows,
      ...(Array.isArray(parsed?.value)
        ? parsed.value
        : Array.isArray(parsed?.d?.results)
        ? parsed.d.results
        : Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && coaRows.length === 0 && journalRows.length === 0
        ? [parsed]
        : []),
    ];

    rows.forEach((row: any, idx: number) => {
      // ChartOfAccounts rows (SAP B1 Code/Name/AccountType or S/4 GLAccount/GLAccountLongName)
      if (row.Code && row.Name && !row.JournalEntryLines && !row.Items) {
        const nature = inferNatureFromGroupName(String(row.AccountType || row.Name));
        ledgers.push({
          id: `ldg-sap-${deterministicStringHash(`${clientCode}:${row.Code}`).slice(0, 10)}`,
          code: clientCode,
          name: `${row.Code} - ${row.Name}`,
          groupId: `grp-${clientCode}-sap-${nature.toLowerCase()}`,
          nature,
          openingBalance: Math.abs(Number(row.Balance || 0)),
          openingType: Number(row.Balance || 0) >= 0 ? 'Dr' : 'Cr',
          active: row.ActiveAccount !== 'tNO',
        });
        return;
      }
      if (row.GLAccount && (row.GLAccountLongName || row.GLAccountName) && !row.DebitCreditCode && !row.Items) {
        const name = String(row.GLAccountLongName || row.GLAccountName);
        const nature = inferNatureFromGroupName(String(row.GLAccountType || name));
        ledgers.push({
          id: `ldg-sap4-${deterministicStringHash(`${clientCode}:${row.GLAccount}`).slice(0, 10)}`,
          code: clientCode,
          name: `${row.GLAccount} - ${name}`,
          groupId: `grp-${clientCode}-sap-${nature.toLowerCase()}`,
          nature,
          openingBalance: 0,
          openingType: nature === 'Asset' || nature === 'Expense' ? 'Dr' : 'Cr',
          active: true,
        });
        return;
      }

      // SAP B1 JournalEntries (`JournalEntryLines`) or S/4HANA Journal Entry (`Items`)
      const jeLinesRaw = Array.isArray(row.JournalEntryLines)
        ? row.JournalEntryLines
        : Array.isArray(row.Items)
        ? row.Items
        : [];
      if (jeLinesRaw.length > 0) {
        const lines: VoucherLine[] = [];
        jeLinesRaw.forEach((jl: any) => {
          const drExplicit = Math.abs(Number(jl.Debit || jl.AmountInCompanyCodeCurrencyDebit || 0));
          const crExplicit = Math.abs(Number(jl.Credit || jl.AmountInCompanyCodeCurrencyCredit || 0));
          const rawTxnAmt = Number(jl.AmountInCompanyCodeCurrency ?? jl.AmountInTransactionCurrency ?? jl.Amount ?? 0);
          const dcCode = String(jl.DebitCreditCode || jl.DrCr || '').toUpperCase();
          const acctCode = String(jl.AccountCode || jl.GLAccount || jl.ShortName || '').trim();
          const acctName = String(jl.GLAccountName || jl.GLAccountLongName || jl.AccountName || '').trim();
          const acct =
            acctCode && acctName && !acctName.startsWith(acctCode)
              ? `${acctCode} - ${acctName}`
              : acctName || acctCode || 'SAP GL';
          if (drExplicit > 0) {
            lines.push({
              id: uid(),
              ledgerId: `ldg-sap-${deterministicStringHash(`${clientCode}:${acct}`).slice(0, 10)}`,
              ledgerName: acct,
              drCr: 'Dr',
              amount: drExplicit,
            });
          }
          if (crExplicit > 0) {
            lines.push({
              id: uid(),
              ledgerId: `ldg-sap-${deterministicStringHash(`${clientCode}:${acct}`).slice(0, 10)}`,
              ledgerName: acct,
              drCr: 'Cr',
              amount: crExplicit,
            });
          }
          if (drExplicit === 0 && crExplicit === 0 && rawTxnAmt !== 0) {
            const isDr =
              dcCode === 'S' || dcCode === 'D' || dcCode === 'DR'
                ? true
                : dcCode === 'H' || dcCode === 'C' || dcCode === 'CR'
                ? false
                : rawTxnAmt >= 0;
            lines.push({
              id: uid(),
              ledgerId: `ldg-sap-${deterministicStringHash(`${clientCode}:${acct}`).slice(0, 10)}`,
              ledgerName: acct,
              drCr: isDr ? 'Dr' : 'Cr',
              amount: Math.abs(rawTxnAmt),
            });
          }
        });
        const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
        const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
        if (lines.length >= 2) {
          vouchers.push({
            id: `vch-sap-${deterministicStringHash(`${clientCode}:${row.JdtNum || row.AccountingDocument || idx}:${totalDebit}`).slice(0, 12)}`,
            code: clientCode,
            fy,
            voucherNo: String(row.Number || row.AccountingDocument || row.JdtNum || `SAP-${idx + 1}`),
            voucherType: 'Journal',
            voucherDate: String(row.ReferenceDate || row.PostingDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
            narration: String(row.Memo || row.DocumentHeaderText || `Imported from ${product}`),
            lines,
            totalDebit,
            totalCredit,
            status: Math.abs(totalDebit - totalCredit) <= 0.05 ? 'Approved' : 'Draft',
            createdBy: `${product} Connector`,
            createdAt: new Date().toISOString(),
          });
        } else {
          warnings.push(`Skipped SAP journal #${row.Number || row.AccountingDocument || idx + 1}: incomplete Dr/Cr lines.`);
        }
      }
    });

    const finalSapJsonLedgers = synthesizeMissingLedgersFromVouchers(ledgers, vouchers, clientCode, 'sap');
    return {
      sourceSoftware: product,
      companyName: companyHint,
      fyDetected: fy,
      detectedDatasets: ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
      groups: synthesizeGroupsForLedgers(finalSapJsonLedgers, clientCode, 'sap'),
      ledgers: finalSapJsonLedgers,
      vouchers,
      warnings,
    };
  }

  // SAP CSV / Excel Export
  const wb = isBinaryBuffer
    ? XLSX.read(new Uint8Array(rawInput as ArrayBuffer), { type: 'array' })
    : XLSX.read(rawText, { type: 'string' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const sheetRows = sheet ? (XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[]) : [];
  const pickSapCol = (row: Record<string, any>, patterns: RegExp[]) => {
    for (const k of Object.keys(row)) {
      if (patterns.some((p) => p.test(k.trim())) && row[k] !== undefined && row[k] !== '') {
        return row[k];
      }
    }
    return '';
  };

  if (
    sheetRows.length > 0 &&
    sheetRows.some((r) => pickSapCol(r, [/^code$/i, /^gl\s*account$/i]) !== '') &&
    !sheetRows.some((r) => pickSapCol(r, [/^debit$/i, /^credit$/i, /debit\s*credit\s*code/i]) !== '')
  ) {
    sheetRows.forEach((r) => {
      const code = String(pickSapCol(r, [/^code$/i, /gl\s*account$/i])).trim();
      const name = String(pickSapCol(r, [/^name$/i, /gl\s*account.*name/i, /^account\s*name$/i])).trim();
      if (!code && !name) return;
      const fullName = code && name ? `${code} - ${name}` : name || code;
      const acctType = String(pickSapCol(r, [/account\s*type/i, /^type$/i]));
      const bal = Number(String(pickSapCol(r, [/balance/i, /opening/i])).replace(/[^0-9.-]/g, '')) || 0;
      const nature = inferNatureFromGroupName(`${acctType} ${fullName}`);
      ledgers.push({
        id: `ldg-sap-${deterministicStringHash(`${clientCode}:${fullName}`).slice(0, 10)}`,
        code: clientCode,
        name: fullName,
        groupId: `grp-${clientCode}-sap-${nature.toLowerCase()}`,
        nature,
        openingBalance: Math.abs(bal),
        openingType: bal >= 0 ? 'Dr' : 'Cr',
        active: true,
      });
    });
  } else {
    const grouped = new Map<string, Record<string, any>[]>();
    sheetRows.forEach((r, idx) => {
      const docKey = String(
        pickSapCol(r, [/jdt\s*num/i, /accounting\s*document/i, /document\s*no/i, /^number$/i, /voucher/i, /ref/i]) ||
          `SAPROW-${idx + 1}`
      ).trim();
      grouped.set(docKey, [...(grouped.get(docKey) || []), r]);
    });
    grouped.forEach((grpRows, key) => {
      const first = grpRows[0];
      const dt = String(pickSapCol(first, [/ref\s*date/i, /posting\s*date/i, /^date$/i]) || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const memo = String(pickSapCol(first, [/memo/i, /header\s*text/i, /narration/i, /description/i]) || `Imported from ${product}`);
      const lines: VoucherLine[] = grpRows
        .map((r) => {
          const acct = String(
            pickSapCol(r, [/account\s*code/i, /gl\s*account/i, /account\s*name/i, /^account$/i, /short\s*name/i]) ||
              'SAP GL'
          ).trim();
          const dr = Math.abs(Number(String(pickSapCol(r, [/^debit$/i, /\bdr\b/i])).replace(/[^0-9.-]/g, '')) || 0);
          const cr = Math.abs(Number(String(pickSapCol(r, [/^credit$/i, /\bcr\b/i])).replace(/[^0-9.-]/g, '')) || 0);
          const dc = String(pickSapCol(r, [/debit\s*credit/i, /drcr/i])).toUpperCase();
          const amtRaw = Number(String(pickSapCol(r, [/amount/i])).replace(/[^0-9.-]/g, '')) || 0;
          const drCr: 'Dr' | 'Cr' =
            dr > 0 ? 'Dr' : cr > 0 ? 'Cr' : dc === 'H' || dc === 'C' || dc === 'CR' || amtRaw < 0 ? 'Cr' : 'Dr';
          const amt = dr > 0 ? dr : cr > 0 ? cr : Math.abs(amtRaw);
          if (amt <= 0) return null;
          return {
            id: uid(),
            ledgerId: `ldg-sap-${deterministicStringHash(`${clientCode}:${acct}`).slice(0, 10)}`,
            ledgerName: acct,
            drCr,
            amount: amt,
          } as VoucherLine;
        })
        .filter(Boolean) as VoucherLine[];
      if (lines.length >= 2) {
        const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
        const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
        vouchers.push({
          id: `vch-sap-csv-${deterministicStringHash(`${clientCode}:${key}:${totalDebit}`).slice(0, 12)}`,
          code: clientCode,
          fy,
          voucherNo: key,
          voucherType: 'Journal',
          voucherDate: dt,
          narration: memo,
          lines,
          totalDebit,
          totalCredit,
          status: Math.abs(totalDebit - totalCredit) <= 0.05 ? 'Approved' : 'Draft',
          createdBy: `${product} Spreadsheet`,
          createdAt: new Date().toISOString(),
        });
      }
    });
  }

  const finalSapCsvLedgers = synthesizeMissingLedgersFromVouchers(ledgers, vouchers, clientCode, 'sap');
  return {
    sourceSoftware: product,
    companyName: companyHint,
    fyDetected: fy,
    detectedDatasets: ['Chart of Accounts', 'Ledgers', 'Journal Vouchers'],
    groups: synthesizeGroupsForLedgers(finalSapCsvLedgers, clientCode, 'sap'),
    ledgers: finalSapCsvLedgers,
    vouchers,
    warnings,
  };
}

export function exportNormalizedVouchersToErpJson(params: {
  vouchers: AccountingVoucher[];
  targetErp: 'zoho_books' | 'sap_b1' | 'sap_s4hana';
  clientCode: string;
  fy: string;
}): string {
  const approvedOnly = params.vouchers.filter((v) => v.status !== 'Cancelled' && Math.abs(v.totalDebit - v.totalCredit) <= 0.01);
  if (params.targetErp === 'zoho_books') {
    return JSON.stringify(
      {
        exportSchema: 'ZohoBooks.v3.Journals',
        clientCode: params.clientCode,
        fy: params.fy,
        journals: approvedOnly.map((v) => ({
          journal_date: v.voucherDate,
          reference_number: v.voucherNo,
          notes: v.narration,
          line_items: v.lines.map((l) => ({
            account_name: l.ledgerName,
            debit_or_credit: l.drCr === 'Dr' ? 'debit' : 'credit',
            amount: l.amount,
          })),
        })),
      },
      null,
      2
    );
  }
  if (params.targetErp === 'sap_b1') {
    return JSON.stringify(
      {
        exportSchema: 'SAPBusinessOne.ServiceLayer.v2.JournalEntries',
        clientCode: params.clientCode,
        fy: params.fy,
        value: approvedOnly.map((v) => ({
          ReferenceDate: v.voucherDate,
          Memo: `${v.voucherNo} - ${v.narration}`,
          JournalEntryLines: v.lines.map((l) => ({
            AccountCode: l.ledgerName,
            Debit: l.drCr === 'Dr' ? l.amount : 0,
            Credit: l.drCr === 'Cr' ? l.amount : 0,
          })),
        })),
      },
      null,
      2
    );
  }
  return JSON.stringify(
    {
      exportSchema: 'SAPS4HANA.API_JOURNALENTRY_SRV.v4',
      clientCode: params.clientCode,
      fy: params.fy,
      JournalEntries: approvedOnly.map((v) => ({
        PostingDate: v.voucherDate,
        AccountingDocumentType: 'SA',
        DocumentHeaderText: `${v.voucherNo} - ${v.narration}`.slice(0, 25),
        Items: v.lines.map((l, idx) => ({
          ReferenceDocumentItem: String(idx + 1).padStart(4, '0'),
          GLAccount: l.ledgerName,
          DebitCreditCode: l.drCr === 'Dr' ? 'S' : 'H',
          AmountInTransactionCurrency: l.amount,
          TransactionCurrency: 'INR',
        })),
      })),
    },
    null,
    2
  );
}

export function buildUniversalConnectorCatalog(
  state: AppState,
  firebaseEmail?: string | null,
  googleWorkspaceEmail?: string | null
): ErpConnectionConfig[] {
  const existingMap = new Map(
    (state.erpConnectors || []).map((c) => [c.connectorType, c])
  );
  const m365 = state.microsoft365State;
  const tally = state.tallyAgentStatus;
  const zohoList = state.zohoOrgMappings || [];
  const sapList = state.sapConnectionMetas || [];
  const sapB1 = sapList.find((s) => s.product === 'SAP Business One');
  const sapS4 = sapList.find((s) => s.product === 'SAP S/4HANA');

  const defaults: Array<{
    connectorType: ErpConnectorType;
    displayName: string;
    category: ErpConnectionConfig['category'];
    status: ErpConnectionConfig['status'];
    organizationName?: string;
    endpointOrTenant?: string;
    capabilities: string[];
  }> = [
    {
      connectorType: 'firebase',
      displayName: 'Firebase Cloud Infrastructure',
      category: 'Cloud Platform',
      status: firebaseEmail ? 'Connected' : 'Disconnected',
      organizationName: firebaseEmail || 'halogen-exchange-9bwbv',
      endpointOrTenant: 'Firestore + Storage + Auth + Rules',
      capabilities: ['Real-time Sync', 'Offline Persistence', 'Cloud Storage Vault', 'Conflict Queue'],
    },
    {
      connectorType: 'google_sheets',
      displayName: 'Google Sheets (Sheets API v4)',
      category: 'Google Workspace',
      status: googleWorkspaceEmail ? 'Connected' : 'Disconnected',
      organizationName: googleWorkspaceEmail || 'Sign in with Google',
      endpointOrTenant: 'sheets.googleapis.com/v4',
      capabilities: ['Live Sheet Read/Write', 'Create CA Workbooks', 'Import to Books', 'Explicit Write Confirm'],
    },
    {
      connectorType: 'microsoft_account',
      displayName: 'Microsoft Account / Entra ID',
      category: 'Microsoft 365',
      status: m365?.accountConnected ? 'Connected' : 'Disconnected',
      organizationName: m365?.userEmail || m365?.displayName || 'Sign in with Microsoft',
      endpointOrTenant: m365?.tenantId || 'common',
      capabilities: ['Microsoft Popup Login', 'Tenant Scoping', 'Graph OAuth 2.0'],
    },
    {
      connectorType: 'onedrive',
      displayName: 'Microsoft OneDrive Sync',
      category: 'Microsoft 365',
      status: m365?.accountConnected ? 'Connected' : 'Not Configured',
      organizationName: m365?.oneDriveRootFolder || '/TaxMasterPro',
      endpointOrTenant: 'Client / FY / Suite Hierarchy',
      capabilities: ['Upload & Download', 'Client/FY Folder Tree', 'SHA-256 Duplicate Guard'],
    },
    {
      connectorType: 'sharepoint',
      displayName: 'Microsoft SharePoint Libraries',
      category: 'Microsoft 365',
      status: m365?.sharePointSiteName ? 'Connected' : 'Not Configured',
      organizationName: m365?.sharePointSiteName || 'Firm Compliance Site',
      endpointOrTenant: m365?.sharePointLibraryName || 'Shared Documents',
      capabilities: ['Team Library Mapping', 'Approval History', 'Audit Working Papers'],
    },
    {
      connectorType: 'tallyprime',
      displayName: 'TallyPrime (Desktop Agent + XML)',
      category: 'Accounting ERP',
      status: tally?.paired ? 'Connected' : 'Not Configured',
      organizationName: tally?.tallyCompanyName || 'Local TallyPrime (Port 9000)',
      endpointOrTenant: tally?.paired ? `Agent ${tally.agentId}` : 'Outbound Desktop Agent Ready',
      capabilities: ['27 Tally Datasets', 'Outbound Desktop Agent', 'Safe XML Import & Push'],
    },
    {
      connectorType: 'zoho_books',
      displayName: 'Zoho Books (API v3 + JSON/CSV)',
      category: 'Accounting ERP',
      status: zohoList.some((z) => z.status === 'Connected') ? 'Connected' : 'Not Configured',
      organizationName: zohoList[0]?.zohoOrganizationName || 'Zoho Books India/Global',
      endpointOrTenant: 'Official API v3 + Webhooks',
      capabilities: ['OAuth 2.0 API v3', 'Org-to-Client Mapping', 'Webhook Idempotency'],
    },
    {
      connectorType: 'sap_b1',
      displayName: 'SAP Business One (Service Layer)',
      category: 'Accounting ERP',
      status: sapB1?.status || 'Not Configured',
      organizationName: sapB1?.companyDbOrClient || 'CompanyDB Not Configured',
      endpointOrTenant: sapB1?.serviceLayerOrOdataUrl || 'OData v4 / b1s/v2',
      capabilities: ['Server Credential Vault', 'COA & Journal Sync', 'Partner & Item Masters'],
    },
    {
      connectorType: 'sap_s4hana',
      displayName: 'SAP S/4HANA (Released OData)',
      category: 'Accounting ERP',
      status: sapS4?.status || 'Not Configured',
      organizationName: sapS4?.companyDbOrClient || 'System / Client Not Configured',
      endpointOrTenant: sapS4?.serviceLayerOrOdataUrl || 'Cloud / On-Prem OData API',
      capabilities: ['Released OData Checklist', 'GL & Journal Pull', 'Audit Trail Export'],
    },
    {
      connectorType: 'excel_csv',
      displayName: 'Excel & CSV Universal Exchange',
      category: 'File Exchange',
      status: 'Connected',
      organizationName: '18 Accounting Datasets',
      endpointOrTenant: 'XLSX · CSV · Financial XML',
      capabilities: ['18 Ledger/Register Types', 'Column Mapper', 'SHA-256 Deduplication'],
    },
  ];

  return defaults.map((d) => {
    const prev = existingMap.get(d.connectorType);
    return {
      id: prev?.id || `conn-${d.connectorType}`,
      connectorType: d.connectorType,
      displayName: d.displayName,
      category: d.category,
      status: d.status,
      clientCode: prev?.clientCode || state.ui?.client || '',
      fy: prev?.fy || state.ui?.fy || '2026-27',
      organizationName: d.organizationName,
      endpointOrTenant: d.endpointOrTenant,
      lastTestedAt: prev?.lastTestedAt,
      lastSyncedAt: prev?.lastSyncedAt,
      autoSyncEnabled: prev?.autoSyncEnabled ?? false,
      errorMessage: prev?.errorMessage,
      capabilities: d.capabilities,
      configSummary: prev?.configSummary || {},
    };
  });
}
