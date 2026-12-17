/**
 * Accounting & Bank Reconciliation Engine
 * - Schedule III / ICAI Default Chart of Accounts seeder
 * - Double-entry Ledger Statement with running Dr/Cr balances
 * - Trial Balance, P&L Account, Balance Sheet, Cash Flow & Funds Flow
 * - Receivables/Payables Ageing with MSME Sec 43B(h) 15/45-day compliance check
 * - TallyPrime XML & Zoho Books JSON/CSV Import/Export
 * - Bank Statement CSV/Excel Parser, Duplicate Detector & BRS Auto-Match
 */

import * as XLSX from 'xlsx';
import {
  AccountGroup,
  AccountingVoucher,
  BankAccountRecord,
  BankStatementLine,
  LedgerAccount,
} from '../types';
import { uid } from './tds';
import { decodeUploadedTextBuffer, parseAccountingAndFinancialXml } from './xmlFinancialEngine';

export function seedDefaultChartOfAccounts(clientCode: string): {
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
} {
  const gFixed = `grp-${clientCode}-fa`;
  const gBank = `grp-${clientCode}-bank`;
  const gCash = `grp-${clientCode}-cash`;
  const gDebtors = `grp-${clientCode}-dr`;
  const gGstInput = `grp-${clientCode}-gstin`;
  const gCapital = `grp-${clientCode}-cap`;
  const gCreditors = `grp-${clientCode}-cr`;
  const gDuties = `grp-${clientCode}-tax`;
  const gSales = `grp-${clientCode}-rev`;
  const gOtherInc = `grp-${clientCode}-oinc`;
  const gPurchase = `grp-${clientCode}-cogs`;
  const gAdmin = `grp-${clientCode}-admin`;
  const gFinance = `grp-${clientCode}-fin`;

  const groups: AccountGroup[] = [
    { id: gCapital, code: clientCode, name: 'Capital & Reserves', nature: 'Equity', scheduleIIIHead: 'Shareholders Funds' },
    { id: gFixed, code: clientCode, name: 'Property, Plant & Equipment', nature: 'Asset', scheduleIIIHead: 'Non-Current Assets' },
    { id: gDebtors, code: clientCode, name: 'Trade Receivables (Sundry Debtors)', nature: 'Asset', scheduleIIIHead: 'Current Assets' },
    { id: gBank, code: clientCode, name: 'Bank Accounts', nature: 'Asset', scheduleIIIHead: 'Cash & Cash Equivalents' },
    { id: gCash, code: clientCode, name: 'Cash-in-Hand', nature: 'Asset', scheduleIIIHead: 'Cash & Cash Equivalents' },
    { id: gGstInput, code: clientCode, name: 'GST Input & Tax Credits', nature: 'Asset', scheduleIIIHead: 'Other Current Assets' },
    { id: gCreditors, code: clientCode, name: 'Trade Payables (Sundry Creditors)', nature: 'Liability', scheduleIIIHead: 'Current Liabilities' },
    { id: gDuties, code: clientCode, name: 'Duties & Statutory Taxes Payable', nature: 'Liability', scheduleIIIHead: 'Other Current Liabilities' },
    { id: gSales, code: clientCode, name: 'Revenue from Operations', nature: 'Income', scheduleIIIHead: 'Revenue from Operations' },
    { id: gOtherInc, code: clientCode, name: 'Other Income & Bank Interest', nature: 'Income', scheduleIIIHead: 'Other Income' },
    { id: gPurchase, code: clientCode, name: 'Purchases & Direct Cost', nature: 'Expense', scheduleIIIHead: 'Cost of Materials / Purchases' },
    { id: gAdmin, code: clientCode, name: 'Employee, Rent & Office Expenses', nature: 'Expense', scheduleIIIHead: 'Other Expenses' },
    { id: gFinance, code: clientCode, name: 'Finance Costs & Bank Charges', nature: 'Expense', scheduleIIIHead: 'Finance Costs' },
  ];

  const ledgers: LedgerAccount[] = [
    { id: `ldg-${clientCode}-cap`, code: clientCode, name: 'Proprietor / Share Capital', groupId: gCapital, nature: 'Equity', openingBalance: 0, openingType: 'Cr', active: true },
    { id: `ldg-${clientCode}-ret`, code: clientCode, name: 'Reserves & Surplus', groupId: gCapital, nature: 'Equity', openingBalance: 0, openingType: 'Cr', active: true },
    { id: `ldg-${clientCode}-cash`, code: clientCode, name: 'Cash-in-Hand', groupId: gCash, nature: 'Asset', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-bank`, code: clientCode, name: 'Main Current Bank Account', groupId: gBank, nature: 'Asset', openingBalance: 0, openingType: 'Dr', isBankLedger: true, active: true },
    { id: `ldg-${clientCode}-dr`, code: clientCode, name: 'Sundry Debtors Control', groupId: gDebtors, nature: 'Asset', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-cr`, code: clientCode, name: 'Sundry Creditors Control', groupId: gCreditors, nature: 'Liability', openingBalance: 0, openingType: 'Cr', isMsmeSupplier: false, creditLimitDays: 45, active: true },
    { id: `ldg-${clientCode}-gstin`, code: clientCode, name: 'Input GST (CGST/SGST/IGST)', groupId: gGstInput, nature: 'Asset', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-gstout`, code: clientCode, name: 'Output GST Payable', groupId: gDuties, nature: 'Liability', openingBalance: 0, openingType: 'Cr', active: true },
    { id: `ldg-${clientCode}-tdspay`, code: clientCode, name: 'TDS / TCS Payable', groupId: gDuties, nature: 'Liability', openingBalance: 0, openingType: 'Cr', active: true },
    { id: `ldg-${clientCode}-sales`, code: clientCode, name: 'Sales & Professional Receipts', groupId: gSales, nature: 'Income', openingBalance: 0, openingType: 'Cr', active: true },
    { id: `ldg-${clientCode}-intinc`, code: clientCode, name: 'Bank Interest Income', groupId: gOtherInc, nature: 'Income', openingBalance: 0, openingType: 'Cr', active: true },
    { id: `ldg-${clientCode}-purch`, code: clientCode, name: 'Purchases & Direct Expenses', groupId: gPurchase, nature: 'Expense', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-rent`, code: clientCode, name: 'Office Rent & Utilities', groupId: gAdmin, nature: 'Expense', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-sal`, code: clientCode, name: 'Salaries & Wages', groupId: gAdmin, nature: 'Expense', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-bchg`, code: clientCode, name: 'Bank Charges & Processing Fees', groupId: gFinance, nature: 'Expense', openingBalance: 0, openingType: 'Dr', active: true },
    { id: `ldg-${clientCode}-susp`, code: clientCode, name: 'Suspense / Unclassified Clearing', groupId: gDuties, nature: 'Liability', openingBalance: 0, openingType: 'Cr', active: true },
  ];

  return { groups, ledgers };
}

export interface TrialBalanceRow {
  ledgerId: string;
  ledgerName: string;
  groupName: string;
  nature: LedgerAccount['nature'];
  openingDr: number;
  openingCr: number;
  periodDr: number;
  periodCr: number;
  closingDr: number;
  closingCr: number;
  txnCount?: number;
}

export interface FinancialStatementsResult {
  trialBalance: TrialBalanceRow[];
  totalOpeningDr: number;
  totalOpeningCr: number;
  totalPeriodDr: number;
  totalPeriodCr: number;
  totalClosingDr: number;
  totalClosingCr: number;
  trialBalanced: boolean;
  totalIncome: number;
  totalExpense: number;
  netProfitLoss: number;
  totalAssets: number;
  totalLiabilitiesAndEquity: number;
  balanceSheetBalanced: boolean;
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;
  netCashMovement: number;
  // Trading Account & Cost of Goods Sold
  grossSalesRevenue: number;
  otherOperatingAndNonOpIncome: number;
  openingStock: number;
  purchasesAndDirectCosts: number;
  directExpenses: number;
  closingStock: number;
  costOfGoodsSold: number;
  grossProfitLoss: number;
  indirectOperatingExpense: number;
  // Detailed AS-3 Indirect Method Cash Flow Reconciliation
  openingCashAndBank: number;
  closingCashAndBank: number;
  depreciationExpenseTotal: number;
  workingCapitalChanges: {
    debtorsChange: number;
    inventoryChange: number;
    payablesAndStatutoryChange: number;
    otherCurrentChange: number;
    totalWorkingCapitalImpact: number;
  };
  indirectOperatingCashFlow: number;
  suspenseLedgersCount?: number;
  unmappedVoucherLines?: Array<{ voucherNo: string; ledgerName: string; amount: number; drCr: 'Dr' | 'Cr' }>;
}

export function computeFinancialStatements(params: {
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  vouchers: AccountingVoucher[];
  fy?: string;
  clientCode?: string;
  approvedOnly?: boolean;
}): FinancialStatementsResult {
  const groupMap = new Map((params.groups || []).map((g) => [g.id, g]));
  const filteredLedgers = (params.ledgers || []).filter((l) =>
    params.clientCode ? l.code === params.clientCode : true
  );
  const activeVouchers = (params.vouchers || []).filter(
    (v) =>
      (params.approvedOnly ? v.status === 'Approved' : v.status !== 'Cancelled') &&
      (!params.clientCode || v.code === params.clientCode) &&
      (!params.fy || v.fy === params.fy)
  );

  const ledgerById = new Map<string, LedgerAccount>();
  const ledgerByLowerName = new Map<string, LedgerAccount>();
  filteredLedgers.forEach((l) => {
    ledgerById.set(l.id, l);
    const norm = l.name.trim().toLowerCase();
    if (norm && !ledgerByLowerName.has(norm)) {
      ledgerByLowerName.set(norm, l);
    }
  });

  const periodTotalsByLedgerId = new Map<string, { dr: number; cr: number; count: number }>();
  const unmappedVoucherLines: Array<{ voucherNo: string; ledgerName: string; amount: number; drCr: 'Dr' | 'Cr' }> = [];
  activeVouchers.forEach((v) => {
    (v.lines || []).forEach((line) => {
      const target =
        (line.ledgerId && ledgerById.get(line.ledgerId)) ||
        (line.ledgerName ? ledgerByLowerName.get(line.ledgerName.trim().toLowerCase()) : undefined);
      if (!target) {
        if ((line.amount || 0) > 0) {
          unmappedVoucherLines.push({
            voucherNo: v.voucherNo,
            ledgerName: line.ledgerName || line.ledgerId || 'Unnamed Ledger',
            amount: line.amount || 0,
            drCr: line.drCr,
          });
        }
        return;
      }
      const cur = periodTotalsByLedgerId.get(target.id) || { dr: 0, cr: 0, count: 0 };
      if (line.drCr === 'Dr') cur.dr += line.amount || 0;
      else cur.cr += line.amount || 0;
      cur.count += 1;
      periodTotalsByLedgerId.set(target.id, cur);
    });
  });

  const tbRows: TrialBalanceRow[] = [];
  let totalOpeningDr = 0;
  let totalOpeningCr = 0;
  let totalPeriodDr = 0;
  let totalPeriodCr = 0;
  let totalClosingDr = 0;
  let totalClosingCr = 0;
  let totalIncome = 0;
  let totalExpense = 0;
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;

  let grossSalesRevenue = 0;
  let otherOperatingAndNonOpIncome = 0;
  let openingStock = 0;
  let closingStock = 0;
  let purchasesAndDirectCosts = 0;
  let directExpenses = 0;
  let indirectOperatingExpense = 0;
  let depreciationExpenseTotal = 0;
  let openingCashAndBank = 0;
  let closingCashAndBank = 0;
  let debtorsChange = 0;
  let inventoryChange = 0;
  let payablesAndStatutoryChange = 0;
  let otherCurrentChange = 0;
  let suspenseLedgersCount = 0;

  filteredLedgers.forEach((l) => {
    const grp = groupMap.get(l.groupId);
    const openDr = l.openingType === 'Dr' ? l.openingBalance || 0 : 0;
    const openCr = l.openingType === 'Cr' ? l.openingBalance || 0 : 0;
    const mov = periodTotalsByLedgerId.get(l.id) || { dr: 0, cr: 0, count: 0 };
    const periodDr = mov.dr;
    const periodCr = mov.cr;

    const net = openDr + periodDr - (openCr + periodCr);
    const closingDr = net >= 0 ? net : 0;
    const closingCr = net < 0 ? Math.abs(net) : 0;
    if ((closingDr > 0.01 || closingCr > 0.01) && (/suspense|unclassified clearing/i.test(l.name) || !grp)) {
      suspenseLedgersCount++;
    }

    totalOpeningDr += openDr;
    totalOpeningCr += openCr;
    totalPeriodDr += periodDr;
    totalPeriodCr += periodCr;
    totalClosingDr += closingDr;
    totalClosingCr += closingCr;

    const netSigned = closingCr - closingDr; // Positive = Cr, Negative = Dr
    const txt = `${grp?.name || ''} ${l.name}`.toLowerCase();
    const openSignedAsset = openDr - openCr;
    const closeSignedAsset = closingDr - closingCr;
    const openSignedLiab = openCr - openDr;
    const closeSignedLiab = closingCr - closingDr;

    if (l.nature === 'Income') {
      totalIncome += netSigned;
      if (/(interest|dividend|discount received|misc income|other income|rent received)/.test(txt)) {
        otherOperatingAndNonOpIncome += netSigned;
      } else {
        grossSalesRevenue += netSigned;
      }
    } else if (l.nature === 'Expense') {
      const expAmt = -netSigned;
      totalExpense += expAmt;
      if (/(depreciation|amortisation|amortization)/.test(txt)) {
        depreciationExpenseTotal += expAmt;
      }
      if (/(opening stock)/.test(txt)) {
        openingStock += expAmt;
      } else if (/(closing stock)/.test(txt)) {
        closingStock += Math.abs(expAmt);
      } else if (/(freight inward|direct expense|power & fuel|wages|manufacturing|carriage inward|job work)/.test(txt)) {
        directExpenses += expAmt;
      } else if (/(purchase|cogs|cost of)/.test(txt)) {
        purchasesAndDirectCosts += expAmt;
      } else {
        indirectOperatingExpense += expAmt;
      }
    } else if (l.nature === 'Asset') {
      totalAssets += closeSignedAsset;
      if (l.isBankLedger || /(cash|bank|current a\/c|savings a\/c)/.test(txt)) {
        openingCashAndBank += openSignedAsset;
        closingCashAndBank += closeSignedAsset;
      } else if (/(inventory|stock|raw material|finished goods|wip)/.test(txt)) {
        openingStock += openSignedAsset;
        closingStock += closeSignedAsset;
        inventoryChange += -(closeSignedAsset - openSignedAsset);
      } else if (/(debtor|receivable|customer)/.test(txt)) {
        debtorsChange += -(closeSignedAsset - openSignedAsset);
      } else if (!/(fixed asset|property|plant|equipment|machinery|furniture|computer|building|land|vehicle|intangible)/.test(txt)) {
        otherCurrentChange += -(closeSignedAsset - openSignedAsset);
      }
    } else if (l.nature === 'Liability') {
      totalLiabilities += closeSignedLiab;
      if (/(creditor|payable|supplier|vendor|tds|gst|duties|statutory|outstanding|provision)/.test(txt) && !/(term loan|borrowing|debenture|unsecured loan)/.test(txt)) {
        payablesAndStatutoryChange += closeSignedLiab - openSignedLiab;
      }
    } else if (l.nature === 'Equity') {
      totalEquity += closingCr - closingDr;
    }

    tbRows.push({
      ledgerId: l.id,
      ledgerName: l.name,
      groupName: grp?.name || l.nature,
      nature: l.nature,
      openingDr: openDr,
      openingCr: openCr,
      periodDr,
      periodCr,
      closingDr,
      closingCr,
      txnCount: mov.count,
    });
  });

  const costOfGoodsSold = Math.max(0, openingStock + purchasesAndDirectCosts + directExpenses - closingStock);
  const grossProfitLoss = grossSalesRevenue - costOfGoodsSold;
  const netProfitLoss = totalIncome - totalExpense;
  const totalLiabilitiesAndEquity = totalLiabilities + totalEquity + netProfitLoss;
  const totalWorkingCapitalImpact = debtorsChange + inventoryChange + payablesAndStatutoryChange + otherCurrentChange;
  const indirectOperatingCashFlow = netProfitLoss + depreciationExpenseTotal + totalWorkingCapitalImpact;

  // Cash & Bank movement classification from vouchers touching cash/bank ledgers
  const cashBankIds = new Set(
    filteredLedgers
      .filter((l) => l.isBankLedger || l.name.toLowerCase().includes('cash') || l.name.toLowerCase().includes('bank'))
      .map((l) => l.id)
  );
  let operatingCashFlow = 0;
  let investingCashFlow = 0;
  let financingCashFlow = 0;

  activeVouchers.forEach((v) => {
    const bankLines = (v.lines || []).filter((ln) => cashBankIds.has(ln.ledgerId));
    if (bankLines.length === 0) return;
    const cashDelta = bankLines.reduce((s, ln) => s + (ln.drCr === 'Dr' ? ln.amount : -ln.amount), 0);
    const otherText = (v.lines || [])
      .filter((ln) => !cashBankIds.has(ln.ledgerId))
      .map((ln) => ln.ledgerName.toLowerCase())
      .join(' ');
    if (otherText.includes('capital') || otherText.includes('loan') || otherText.includes('reserve')) {
      financingCashFlow += cashDelta;
    } else if (otherText.includes('equipment') || otherText.includes('machinery') || otherText.includes('fixed asset')) {
      investingCashFlow += cashDelta;
    } else {
      operatingCashFlow += cashDelta;
    }
  });

  return {
    trialBalance: tbRows,
    totalOpeningDr,
    totalOpeningCr,
    totalPeriodDr,
    totalPeriodCr,
    totalClosingDr,
    totalClosingCr,
    trialBalanced: Math.abs(totalClosingDr - totalClosingCr) < 0.05,
    totalIncome,
    totalExpense,
    netProfitLoss,
    totalAssets,
    totalLiabilitiesAndEquity,
    balanceSheetBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.05,
    operatingCashFlow,
    investingCashFlow,
    financingCashFlow,
    netCashMovement: operatingCashFlow + investingCashFlow + financingCashFlow,
    grossSalesRevenue,
    otherOperatingAndNonOpIncome,
    openingStock,
    purchasesAndDirectCosts,
    directExpenses,
    closingStock,
    costOfGoodsSold,
    grossProfitLoss,
    indirectOperatingExpense,
    openingCashAndBank,
    closingCashAndBank,
    depreciationExpenseTotal,
    workingCapitalChanges: {
      debtorsChange,
      inventoryChange,
      payablesAndStatutoryChange,
      otherCurrentChange,
      totalWorkingCapitalImpact,
    },
    indirectOperatingCashFlow,
    suspenseLedgersCount,
    unmappedVoucherLines,
  };
}

export interface ScheduleIIILineDetail {
  ledgerId: string;
  ledgerName: string;
  groupName: string;
  nature: LedgerAccount['nature'];
  openingDr: number;
  openingCr: number;
  periodDr: number;
  periodCr: number;
  amount: number; // Positive for normal side of the Schedule
}

export interface ScheduleIIINoteGroup {
  noteNo: number;
  section: 'BS_EQUITY_LIAB' | 'BS_ASSETS' | 'PL_INCOME' | 'PL_EXPENSE';
  title: string;
  subCategory: string;
  totalAmount: number;
  items: ScheduleIIILineDetail[];
  hasMultipleDetails: boolean;
}

export interface ScheduleIIIPresentation {
  bsEquityLiabilities: ScheduleIIINoteGroup[];
  bsAssets: ScheduleIIINoteGroup[];
  plRevenue: ScheduleIIINoteGroup[];
  plExpenses: ScheduleIIINoteGroup[];
  allSchedules: ScheduleIIINoteGroup[];
}

function classifyScheduleHead(row: TrialBalanceRow): {
  noteNo: number;
  section: ScheduleIIINoteGroup['section'];
  title: string;
  subCategory: string;
} {
  const n = `${row.groupName} ${row.ledgerName}`.toLowerCase();

  if (row.nature === 'Equity') {
    if (/(reserve|surplus|retained|profit|general reserve|securities premium)/.test(n)) {
      return { noteNo: 2, section: 'BS_EQUITY_LIAB', title: 'Reserves & Surplus', subCategory: 'Shareholders Funds' };
    }
    return { noteNo: 1, section: 'BS_EQUITY_LIAB', title: 'Share Capital / Owners Funds', subCategory: 'Shareholders Funds' };
  }

  if (row.nature === 'Liability') {
    if (/(term loan|long[- ]term|borrowing|unsecured loan|secured loan|debenture|overdraft|od a\/c|cc a\/c)/.test(n)) {
      return { noteNo: 3, section: 'BS_EQUITY_LIAB', title: 'Borrowings & Loan Funds', subCategory: 'Non-Current / Loan Liabilities' };
    }
    if (/(creditor|payable|supplier|vendor|sundry creditor|msme)/.test(n) && !/(tds|gst|tax|duties|statutory|pf|esi)/.test(n)) {
      return { noteNo: 4, section: 'BS_EQUITY_LIAB', title: 'Trade Payables (Sundry Creditors)', subCategory: 'Current Liabilities' };
    }
    return { noteNo: 5, section: 'BS_EQUITY_LIAB', title: 'Duties, Taxes, Provisions & Other Liabilities', subCategory: 'Current Liabilities' };
  }

  if (row.nature === 'Asset') {
    if (/(fixed asset|property|plant|equipment|machinery|furniture|computer|building|land|vehicle|intangible)/.test(n)) {
      return { noteNo: 6, section: 'BS_ASSETS', title: 'Property, Plant & Equipment', subCategory: 'Non-Current Assets' };
    }
    if (/(investment|deposit|security deposit|long[- ]term loan)/.test(n)) {
      return { noteNo: 7, section: 'BS_ASSETS', title: 'Non-Current Investments & Deposits', subCategory: 'Non-Current Assets' };
    }
    if (/(inventory|stock|closing stock|raw material|finished goods|wip)/.test(n)) {
      return { noteNo: 8, section: 'BS_ASSETS', title: 'Inventories & Stock-in-Trade', subCategory: 'Current Assets' };
    }
    if (/(debtor|receivable|sundry debtor|customer)/.test(n)) {
      return { noteNo: 9, section: 'BS_ASSETS', title: 'Trade Receivables (Sundry Debtors)', subCategory: 'Current Assets' };
    }
    if (/(cash|bank|current a\/c|savings a\/c|fd |fixed deposit)/.test(n)) {
      return { noteNo: 10, section: 'BS_ASSETS', title: 'Cash & Cash Equivalents', subCategory: 'Current Assets' };
    }
    return { noteNo: 11, section: 'BS_ASSETS', title: 'GST Credits, Advances & Other Current Assets', subCategory: 'Current Assets' };
  }

  if (row.nature === 'Income') {
    if (/(interest|dividend|discount received|misc income|other income|rent received)/.test(n)) {
      return { noteNo: 13, section: 'PL_INCOME', title: 'Other Income', subCategory: 'Non-Operating Revenue' };
    }
    return { noteNo: 12, section: 'PL_INCOME', title: 'Revenue from Operations', subCategory: 'Operating Revenue' };
  }

  // Expense
  if (/(purchase|cogs|cost of|direct expense|freight inward|manufacturing)/.test(n)) {
    return { noteNo: 14, section: 'PL_EXPENSE', title: 'Purchases & Direct Cost of Goods', subCategory: 'Direct Expenses' };
  }
  if (/(salary|salaries|wage|staff|payroll|epf|esic|gratuity|bonus|employee)/.test(n)) {
    return { noteNo: 15, section: 'PL_EXPENSE', title: 'Employee Benefit Expenses', subCategory: 'Operating Expenses' };
  }
  if (/(interest expense|bank charge|finance cost|processing fee|loan interest)/.test(n)) {
    return { noteNo: 16, section: 'PL_EXPENSE', title: 'Finance Costs & Bank Charges', subCategory: 'Finance Costs' };
  }
  if (/(depreciation|amortisation|amortization)/.test(n)) {
    return { noteNo: 17, section: 'PL_EXPENSE', title: 'Depreciation & Amortisation', subCategory: 'Non-Cash Charges' };
  }
  return { noteNo: 18, section: 'PL_EXPENSE', title: 'Other Administrative & Operating Expenses', subCategory: 'Indirect Expenses' };
}

/**
 * Organizes Trial Balance ledgers into Companies Act 2013 Schedule III Main Sheet summaries
 * and detailed Linked Schedules ("Particular Schedule List").
 */
export function buildScheduleIIIPresentation(
  financials: FinancialStatementsResult
): ScheduleIIIPresentation {
  const noteBuckets = new Map<number, ScheduleIIINoteGroup>();

  const ensureBucket = (meta: ReturnType<typeof classifyScheduleHead>): ScheduleIIINoteGroup => {
    const existing = noteBuckets.get(meta.noteNo);
    if (existing) return existing;
    const created: ScheduleIIINoteGroup = {
      noteNo: meta.noteNo,
      section: meta.section,
      title: meta.title,
      subCategory: meta.subCategory,
      totalAmount: 0,
      items: [],
      hasMultipleDetails: false,
    };
    noteBuckets.set(meta.noteNo, created);
    return created;
  };

  (financials.trialBalance || []).forEach((row) => {
    const meta = classifyScheduleHead(row);
    const bucket = ensureBucket(meta);
    const isCreditNormal =
      row.nature === 'Equity' || row.nature === 'Liability' || row.nature === 'Income';
    const amount = isCreditNormal ? row.closingCr - row.closingDr : row.closingDr - row.closingCr;

    bucket.items.push({
      ledgerId: row.ledgerId,
      ledgerName: row.ledgerName,
      groupName: row.groupName,
      nature: row.nature,
      openingDr: row.openingDr,
      openingCr: row.openingCr,
      periodDr: row.periodDr,
      periodCr: row.periodCr,
      amount,
    });
    bucket.totalAmount += amount;
  });

  // Always inject Current Period P&L Surplus/(Deficit) inside Note 2 (Reserves & Surplus) for Balance Sheet alignment
  if (Math.abs(financials.netProfitLoss) >= 0.01 || noteBuckets.has(2)) {
    const note2 = ensureBucket({
      noteNo: 2,
      section: 'BS_EQUITY_LIAB',
      title: 'Reserves & Surplus',
      subCategory: 'Shareholders Funds',
    });
    if (Math.abs(financials.netProfitLoss) >= 0.01) {
      note2.items.push({
        ledgerId: '__net_profit_loss__',
        ledgerName:
          financials.netProfitLoss >= 0
            ? 'Current Period Net Profit (from P&L A/c)'
            : 'Current Period Net Loss (from P&L A/c)',
        groupName: 'Surplus in Statement of P&L',
        nature: 'Equity',
        openingDr: 0,
        openingCr: 0,
        periodDr: 0,
        periodCr: 0,
        amount: financials.netProfitLoss,
      });
      note2.totalAmount += financials.netProfitLoss;
    }
  }

  const allSchedules = Array.from(noteBuckets.values())
    .map((b) => ({
      ...b,
      hasMultipleDetails: b.items.length > 1,
    }))
    .sort((a, b) => a.noteNo - b.noteNo);

  return {
    bsEquityLiabilities: allSchedules.filter((s) => s.section === 'BS_EQUITY_LIAB'),
    bsAssets: allSchedules.filter((s) => s.section === 'BS_ASSETS'),
    plRevenue: allSchedules.filter((s) => s.section === 'PL_INCOME'),
    plExpenses: allSchedules.filter((s) => s.section === 'PL_EXPENSE'),
    allSchedules,
  };
}

export function extractZohoCompanyName(rawText: string): string {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const cand =
        parsed?.organization_name ||
        parsed?.company_name ||
        parsed?.organization?.name ||
        parsed?.company?.name ||
        (Array.isArray(parsed) ? parsed[0]?.organization_name || parsed[0]?.company_name : '');
      if (cand && typeof cand === 'string') return cand.trim();
    } catch {
      // ignore
    }
  }
  if (trimmed.startsWith('<')) {
    const m = trimmed.match(/<(?:COMPANYNAME|SVCURRENTCOMPANY|OrganizationName|CompanyName)[^>]*>([^<]+)<\/(?:COMPANYNAME|SVCURRENTCOMPANY|OrganizationName|CompanyName)>/i);
    if (m?.[1]) return m[1].trim();
  }
  return '';
}

function inferNatureFromTrialBalanceRow(name: string, group: string, natureHint: string, netDrPositive: number): LedgerAccount['nature'] {
  const explicit = natureHint.trim().toLowerCase();
  if (explicit === 'asset' || explicit === 'assets') return 'Asset';
  if (explicit === 'liability' || explicit === 'liabilities') return 'Liability';
  if (explicit === 'equity' || explicit === 'capital') return 'Equity';
  if (explicit === 'income' || explicit === 'revenue') return 'Income';
  if (explicit === 'expense' || explicit === 'expenses') return 'Expense';

  const txt = `${group} ${name}`.toLowerCase();
  if (/\b(sales|revenue|income|interest earned|interest received|commission received|fee received|professional fees)\b/.test(txt)) return 'Income';
  if (/\b(purchase|purchases|expense|expenses|salary|salaries|rent|freight|depreciation|bank charges?|finance cost|charges|wages|audit fee|printing|electricity)\b/.test(txt)) return 'Expense';
  if (/\b(capital|reserve|reserves|surplus|share|retained|partner|corpus)\b/.test(txt)) return 'Equity';
  if (/\b(creditor|creditors|payable|payables|loan|borrowing|duties|tds|output gst|provision|liability|liabilities)\b/.test(txt)) return 'Liability';
  if (/\b(asset|assets|bank|cash|current a\/c|savings a\/c|debtor|debtors|receivable|receivables|machinery|furniture|computer|building|stock|inventory|input gst|deposit)\b/.test(txt)) return 'Asset';
  return netDrPositive >= 0 ? 'Asset' : 'Liability';
}

export function parseTrialBalanceRowsToAccounting(params: {
  rows: Record<string, any>[];
  clientCode: string;
  fy: string;
}): {
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
  companyNameHint: string;
  totalDr: number;
  totalCr: number;
} {
  const groupsMap = new Map<string, AccountGroup>();
  const ledgers: LedgerAccount[] = [];
  let companyNameHint = '';
  let totalDr = 0;
  let totalCr = 0;

  const pick = (row: Record<string, any>, patterns: RegExp[]) => {
    const keys = Object.keys(row);
    for (const p of patterns) {
      for (const k of keys) {
        const cleanK = k.toLowerCase().trim();
        if (p.test(cleanK) && row[k] !== undefined && row[k] !== '') {
          return row[k];
        }
      }
    }
    return '';
  };

  const toNum = (v: any): number => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const s = String(v || '').replace(/,/g, '').replace(/[₹$€\s]/g, '').trim();
    const neg = /^\(.*\)$/.test(s);
    const parsed = Number(s.replace(/[()]/g, '').replace(/\b(dr|cr)\b/gi, ''));
    if (!Number.isFinite(parsed)) return 0;
    return neg ? -Math.abs(parsed) : parsed;
  };

  (params.rows || []).forEach((row) => {
    if (!companyNameHint) {
      const comp = String(pick(row, [/^company/, /^entity/, /^client\s*name/, /^organization/]) || '').trim();
      if (comp) companyNameHint = comp;
    }

    const rawName = String(
      pick(row, [/^ledger/, /^account/, /^particulars/, /^head/, /^item/, /^description/]) || ''
    ).trim();
    if (!rawName || /^(total|grand total|sub ?total)/i.test(rawName)) return;

    const groupName = String(pick(row, [/^group/, /^schedule/, /^category/, /^parent/]) || '').trim();
    const natureHint = String(pick(row, [/^nature/, /^type/]) || '').trim();

    const drRaw = toNum(pick(row, [/closing.*dr/, /^debit$/, /^dr$/, /period.*dr/, /opening.*dr/]));
    const crRaw = toNum(pick(row, [/closing.*cr/, /^credit$/, /^cr$/, /period.*cr/, /opening.*cr/]));
    const singleBalRaw = toNum(pick(row, [/^closing\s*balance$/, /^balance$/, /^amount$/, /^net$/]));

    let dr = Math.max(0, drRaw);
    let cr = Math.max(0, crRaw);
    if (dr === 0 && cr === 0 && singleBalRaw !== 0) {
      if (singleBalRaw >= 0) dr = singleBalRaw;
      else cr = Math.abs(singleBalRaw);
    }

    const netDrPositive = dr - cr;
    totalDr += dr;
    totalCr += cr;

    const nature = inferNatureFromTrialBalanceRow(rawName, groupName, natureHint, netDrPositive);
    const resolvedGroupName = groupName || `${nature} Group`;
    const groupKey = `${resolvedGroupName.toLowerCase()}|${nature}`;
    let grp = groupsMap.get(groupKey);
    if (!grp) {
      grp = {
        id: `grp-tb-${uid()}`,
        code: params.clientCode,
        name: resolvedGroupName,
        nature,
        scheduleIIIHead: resolvedGroupName,
      };
      groupsMap.set(groupKey, grp);
    }

    ledgers.push({
      id: `ldg-tb-${uid()}`,
      code: params.clientCode,
      name: rawName,
      groupId: grp.id,
      nature,
      openingBalance: Math.abs(netDrPositive),
      openingType: netDrPositive >= 0 ? 'Dr' : 'Cr',
      isBankLedger: /\b(bank|current a\/c|savings a\/c)\b/i.test(rawName),
      active: true,
    });
  });

  return {
    groups: Array.from(groupsMap.values()),
    ledgers,
    companyNameHint,
    totalDr,
    totalCr,
  };
}

export interface LedgerStatementEntry {
  voucherId: string;
  date: string;
  voucherNo: string;
  voucherType: string;
  narration: string;
  dr: number;
  cr: number;
  runningBalance: number;
  balanceType: 'Dr' | 'Cr';
}

export function buildLedgerStatement(params: {
  ledger: LedgerAccount;
  vouchers: AccountingVoucher[];
  fy?: string;
}): LedgerStatementEntry[] {
  const rows: LedgerStatementEntry[] = [];
  let running =
    params.ledger.openingType === 'Dr'
      ? params.ledger.openingBalance || 0
      : -(params.ledger.openingBalance || 0);

  const matchingVouchers = (params.vouchers || [])
    .filter(
      (v) =>
        v.status !== 'Cancelled' &&
        v.code === params.ledger.code &&
        (!params.fy || v.fy === params.fy)
    )
    .sort((a, b) => a.voucherDate.localeCompare(b.voucherDate));

  matchingVouchers.forEach((v) => {
    (v.lines || []).forEach((ln) => {
      if (ln.ledgerId === params.ledger.id || ln.ledgerName === params.ledger.name) {
        const dr = ln.drCr === 'Dr' ? ln.amount : 0;
        const cr = ln.drCr === 'Cr' ? ln.amount : 0;
        running += dr - cr;
        rows.push({
          voucherId: v.id,
          date: v.voucherDate,
          voucherNo: v.voucherNo,
          voucherType: v.voucherType,
          narration: ln.narration || v.narration,
          dr,
          cr,
          runningBalance: Math.abs(running),
          balanceType: running >= 0 ? 'Dr' : 'Cr',
        });
      }
    });
  });

  return rows;
}

/* ---------- TALLYPRIME XML & ZOHO BOOKS IMPORT / EXPORT ---------- */

export function parseTallyXmlImport(xmlText: string, clientCode: string, fy: string): {
  ledgers: LedgerAccount[];
  vouchers: AccountingVoucher[];
} {
  const report = parseAccountingAndFinancialXml(xmlText, {
    clientCode,
    fy,
    batchTag: 'TallyPrime XML Import',
  });
  return {
    ledgers: report.ledgers,
    vouchers: report.vouchers,
  };
}

export function exportVouchersToTallyXml(params: {
  companyName: string;
  vouchers: AccountingVoucher[];
  ledgers: LedgerAccount[];
}): string {
  const esc = (s: string) =>
    (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const ledgerTags = (params.ledgers || [])
    .map(
      (l) => `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <LEDGER NAME="${esc(l.name)}" ACTION="Create">
        <NAME>${esc(l.name)}</NAME>
        <PARENT>${esc(l.nature === 'Asset' ? 'Current Assets' : l.nature === 'Liability' ? 'Current Liabilities' : l.nature)}</PARENT>
        <OPENINGBALANCE>${l.openingType === 'Dr' ? -(l.openingBalance || 0) : l.openingBalance || 0}</OPENINGBALANCE>
      </LEDGER>
    </TALLYMESSAGE>`
    )
    .join('\n');

  const voucherTags = (params.vouchers || [])
    .filter((v) => v.status !== 'Cancelled')
    .map((v) => {
      const yyyymmdd = v.voucherDate.replace(/-/g, '');
      const lineTags = v.lines
        .map(
          (ln) => `          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${esc(ln.ledgerName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${ln.drCr === 'Dr' ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${ln.drCr === 'Dr' ? -ln.amount : ln.amount}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`
        )
        .join('\n');
      return `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="${esc(v.voucherType)}" ACTION="Create">
        <DATE>${yyyymmdd}</DATE>
        <VOUCHERTYPENAME>${esc(v.voucherType)}</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${esc(v.voucherNo)}</VOUCHERNUMBER>
        <NARRATION>${esc(v.narration)}</NARRATION>
${lineTags}
      </VOUCHER>
    </TALLYMESSAGE>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>All Masters</REPORTNAME>
        <STATICVARIABLES><SVCURRENTCOMPANY>${esc(params.companyName)}</SVCURRENTCOMPANY></STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
${ledgerTags}
${voucherTags}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export function parseZohoBooksPayload(rawInput: string | ArrayBuffer, clientCode: string, fy: string): AccountingVoucher[] {
  const isBinaryBuffer =
    rawInput instanceof ArrayBuffer &&
    (() => {
      const b = new Uint8Array(rawInput);
      return (b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b) || (b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf);
    })();

  const rawText = !isBinaryBuffer
    ? (typeof rawInput === 'string' ? rawInput : decodeUploadedTextBuffer(rawInput))
    : '';
  const trimmed = rawText.trim();
  const vouchers: AccountingVoucher[] = [];

  if (trimmed.startsWith('<')) {
    return parseAccountingAndFinancialXml(trimmed, {
      clientCode,
      fy,
      batchTag: 'Zoho XML Import',
    }).vouchers;
  }

  const pushSingleEntryVoucher = (opts: {
    ref: string;
    date: string;
    voucherType: AccountingVoucher['voucherType'];
    narration: string;
    primaryLedger: string;
    primarySide: 'Dr' | 'Cr';
    counterLedger: string;
    total: number;
    tax?: number;
    taxLedger?: string;
    createdBy: string;
  }) => {
    const totalAmt = Math.abs(Number(opts.total || 0));
    const taxAmt = Math.min(totalAmt, Math.max(0, Number(opts.tax || 0)));
    const baseAmt = Math.max(0, totalAmt - taxAmt);
    if (totalAmt <= 0) return;
    const counterSide: 'Dr' | 'Cr' = opts.primarySide === 'Dr' ? 'Cr' : 'Dr';
    const lines: AccountingVoucher['lines'] = [
      {
        id: `ln-${uid()}`,
        ledgerId: opts.primaryLedger,
        ledgerName: opts.primaryLedger,
        drCr: opts.primarySide,
        amount: totalAmt,
      },
    ];
    if (baseAmt > 0) {
      lines.push({
        id: `ln-${uid()}`,
        ledgerId: opts.counterLedger,
        ledgerName: opts.counterLedger,
        drCr: counterSide,
        amount: baseAmt,
      });
    }
    if (taxAmt > 0) {
      const tName = opts.taxLedger || (counterSide === 'Cr' ? 'Output GST Payable' : 'Input GST Credit');
      lines.push({
        id: `ln-${uid()}`,
        ledgerId: tName,
        ledgerName: tName,
        drCr: counterSide,
        amount: taxAmt,
      });
    }
    const totalDebit = lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
    const totalCredit = lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
    vouchers.push({
      id: `vch-zoho-${uid()}`,
      code: clientCode,
      fy,
      voucherNo: opts.ref,
      voucherType: opts.voucherType,
      voucherDate: opts.date,
      narration: opts.narration,
      lines,
      totalDebit,
      totalCredit,
      status: Math.abs(totalDebit - totalCredit) < 0.01 ? 'Approved' : 'Draft',
      createdBy: opts.createdBy,
      createdAt: new Date().toISOString(),
    });
  };

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const items = Array.isArray(parsed)
      ? parsed
      : [
          ...(Array.isArray(parsed.journals) ? parsed.journals.map((x: any) => ({ ...x, __kind: 'journal' })) : []),
          ...(Array.isArray(parsed.invoices) ? parsed.invoices.map((x: any) => ({ ...x, __kind: 'invoice' })) : []),
          ...(Array.isArray(parsed.bills) ? parsed.bills.map((x: any) => ({ ...x, __kind: 'bill' })) : []),
          ...(Array.isArray(parsed.expenses) ? parsed.expenses.map((x: any) => ({ ...x, __kind: 'expense' })) : []),
          ...(Array.isArray(parsed.transactions) ? parsed.transactions : []),
        ];
    items.forEach((item: any, i: number) => {
      const dt = String(item.journal_date || item.invoice_date || item.bill_date || item.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const ref = String(item.journal_number || item.invoice_number || item.bill_number || item.reference_number || `ZOHO-${i + 1}`);
      const lineItems = Array.isArray(item.line_items) ? item.line_items : [];
      const hasExplicitDrCr = lineItems.some((ln: any) => ln.debit_or_credit || Number(ln.debit || 0) > 0 || Number(ln.credit || 0) > 0);
      if (lineItems.length >= 2 && hasExplicitDrCr) {
        const lines = lineItems.map((ln: any) => {
          const isDr = String(ln.debit_or_credit || '').toLowerCase() === 'debit' || Number(ln.debit || 0) > 0;
          return {
            id: `ln-${uid()}`,
            ledgerId: String(ln.account_name || 'Zoho Account'),
            ledgerName: String(ln.account_name || 'Zoho Account'),
            drCr: (isDr ? 'Dr' : 'Cr') as 'Dr' | 'Cr',
            amount: Math.abs(Number(ln.amount || ln.debit || ln.credit || 0)),
          };
        });
        const totalDebit = lines.filter((l: any) => l.drCr === 'Dr').reduce((s: number, l: any) => s + l.amount, 0);
        const totalCredit = lines.filter((l: any) => l.drCr === 'Cr').reduce((s: number, l: any) => s + l.amount, 0);
        vouchers.push({
          id: `vch-zoho-${uid()}`,
          code: clientCode,
          fy,
          voucherNo: ref,
          voucherType: 'Journal',
          voucherDate: dt,
          narration: String(item.notes || item.description || 'Imported from Zoho Books'),
          lines,
          totalDebit,
          totalCredit,
          status: Math.abs(totalDebit - totalCredit) < 0.01 ? 'Approved' : 'Draft',
          createdBy: 'Zoho Books JSON Import',
          createdAt: new Date().toISOString(),
        });
      } else if (item.__kind === 'invoice' || item.customer_name || item.invoice_number) {
        pushSingleEntryVoucher({
          ref,
          date: dt,
          voucherType: 'Sales',
          narration: String(item.notes || `Zoho Invoice - ${item.customer_name || 'Customer'}`),
          primaryLedger: String(item.customer_name || 'Sundry Debtors Control'),
          primarySide: 'Dr',
          counterLedger: String(lineItems[0]?.account_name || 'Sales Revenue'),
          total: Number(item.total || item.sub_total || item.amount || 0),
          tax: Number(item.tax_total || 0),
          taxLedger: 'Output GST Payable',
          createdBy: 'Zoho Books Invoice Import',
        });
      } else if (item.__kind === 'bill' || item.vendor_name || item.bill_number) {
        pushSingleEntryVoucher({
          ref,
          date: dt,
          voucherType: 'Purchase',
          narration: String(item.notes || `Zoho Bill - ${item.vendor_name || 'Vendor'}`),
          primaryLedger: String(item.vendor_name || 'Sundry Creditors Control'),
          primarySide: 'Cr',
          counterLedger: String(lineItems[0]?.account_name || 'Purchases & Direct Cost'),
          total: Number(item.total || item.sub_total || item.amount || 0),
          tax: Number(item.tax_total || 0),
          taxLedger: 'Input GST Credit',
          createdBy: 'Zoho Books Bill Import',
        });
      } else if (item.__kind === 'expense' || item.paid_through_account_name) {
        pushSingleEntryVoucher({
          ref,
          date: dt,
          voucherType: 'Payment',
          narration: String(item.description || item.notes || `Zoho Expense - ${item.account_name || 'Expense'}`),
          primaryLedger: String(item.paid_through_account_name || 'Main Current Bank Account'),
          primarySide: 'Cr',
          counterLedger: String(item.account_name || 'Office & Admin Expenses'),
          total: Number(item.total || item.amount || 0),
          tax: Number(item.tax_amount || 0),
          taxLedger: 'Input GST Credit',
          createdBy: 'Zoho Books Expense Import',
        });
      }
    });
    return vouchers;
  }

  // Fallback CSV / TSV / Excel Spreadsheet Zoho Journal, Invoice, Bill or Transaction Export
  const wb = isBinaryBuffer
    ? XLSX.read(new Uint8Array(rawInput as ArrayBuffer), { type: 'array' })
    : XLSX.read(rawText, { type: 'string' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = sheet ? (XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[]) : [];

  const pickCol = (r: Record<string, any>, patterns: RegExp[]) => {
    for (const k of Object.keys(r)) {
      if (patterns.some((p) => p.test(k.trim())) && r[k] !== undefined && r[k] !== '') {
        return r[k];
      }
    }
    return '';
  };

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
      ]) || `ZCSV-${idx + 1}`
    ).trim();
    grouped.set(key, [...(grouped.get(key) || []), r]);
  });

  grouped.forEach((grpRows, key) => {
    const first = grpRows[0];
    const dt = normalizeDateString(
      pickCol(first, [/journal\s*date/i, /invoice\s*date/i, /bill\s*date/i, /^date$/i])
    );
    const notes = String(pickCol(first, [/notes/i, /description/i, /narration/i, /particulars/i]) || 'Imported from Zoho Books CSV/Excel');
    const lines = grpRows
      .map((r) => {
        const dr = Math.abs(Number(String(pickCol(r, [/^debit$/i, /\bdr\b/i])).replace(/[^0-9.-]/g, '')) || 0);
        const cr = Math.abs(Number(String(pickCol(r, [/^credit$/i, /\bcr\b/i])).replace(/[^0-9.-]/g, '')) || 0);
        const amt = dr > 0 ? dr : cr;
        if (amt <= 0) return null;
        const lName = String(pickCol(r, [/account\s*name/i, /^account$/i, /ledger/i, /particulars/i]) || 'Suspense').trim();
        return {
          id: `ln-${uid()}`,
          ledgerId: lName,
          ledgerName: lName,
          drCr: (dr > 0 ? 'Dr' : 'Cr') as 'Dr' | 'Cr',
          amount: amt,
        };
      })
      .filter(Boolean) as AccountingVoucher['lines'];
    if (lines.length >= 2) {
      const totalDebit = lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
      const totalCredit = lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
      vouchers.push({
        id: `vch-zcsv-${uid()}`,
        code: clientCode,
        fy,
        voucherNo: key,
        voucherType: 'Journal',
        voucherDate: dt,
        narration: notes,
        lines,
        totalDebit,
        totalCredit,
        status: Math.abs(totalDebit - totalCredit) < 0.01 ? 'Approved' : 'Draft',
        createdBy: 'Zoho Books CSV/Excel Import',
        createdAt: new Date().toISOString(),
      });
    } else {
      const customer = String(pickCol(first, [/customer\s*name/i, /customer/i])).trim();
      const vendor = String(pickCol(first, [/vendor\s*name/i, /vendor/i, /supplier/i])).trim();
      const total = Math.abs(Number(String(pickCol(first, [/^total$/i, /invoice\s*total/i, /bill\s*total/i, /amount/i])).replace(/[^0-9.-]/g, '')) || 0);
      const tax = Math.abs(Number(String(pickCol(first, [/tax\s*total/i, /tax\s*amount/i, /gst/i])).replace(/[^0-9.-]/g, '')) || 0);
      if (total > 0 && (customer || vendor)) {
        pushSingleEntryVoucher({
          ref: key,
          date: dt,
          voucherType: customer ? 'Sales' : 'Purchase',
          narration: notes,
          primaryLedger: customer || vendor,
          primarySide: customer ? 'Dr' : 'Cr',
          counterLedger: String(pickCol(first, [/account\s*name/i, /^account$/i]) || (customer ? 'Sales Revenue' : 'Purchases & Direct Cost')),
          total,
          tax,
          taxLedger: customer ? 'Output GST Payable' : 'Input GST Credit',
          createdBy: 'Zoho Books CSV/Excel Import',
        });
      }
    }
  });

  return vouchers;
}

/* ---------- BANK STATEMENT PARSER & BRS AUTO-MATCH ENGINE ---------- */

function normalizeDateString(raw: any): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 60000) {
    const dt = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return dt.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function classifyBankNarrationSuggestion(narration: string, debit: number, credit: number): {
  ledger: string;
  category: string;
} {
  const n = (narration || '').toLowerCase();
  if (n.includes('charge') || n.includes('sms alert') || n.includes('folio') || n.includes('gst on bank')) {
    return { ledger: 'Bank Charges & Processing Fees', category: 'Bank Charges' };
  }
  if (n.includes('interest') && credit > 0) {
    return { ledger: 'Bank Interest Income', category: 'Interest Income' };
  }
  if (n.includes('tds') || n.includes('oltas') || n.includes('281')) {
    return { ledger: 'TDS / TCS Payable', category: 'Statutory Tax Payment' };
  }
  if (n.includes('gst') || n.includes('pmt-06') || n.includes('cpin')) {
    return { ledger: 'Output GST Payable', category: 'GST Payment' };
  }
  if (n.includes('salary') || n.includes('payroll')) {
    return { ledger: 'Salaries & Wages', category: 'Payroll' };
  }
  if (n.includes('rent')) {
    return { ledger: 'Office Rent & Utilities', category: 'Rent / Admin' };
  }
  return credit > 0
    ? { ledger: 'Sundry Debtors Control', category: 'Customer Receipt' }
    : { ledger: 'Sundry Creditors Control', category: 'Vendor Payment' };
}

export function parseBankStatementArrayBuffer(params: {
  buffer: ArrayBuffer;
  clientCode: string;
  fy: string;
  bankAccountId: string;
  batchId: string;
  existingLines: BankStatementLine[];
}): { lines: BankStatementLine[]; duplicatesDetected: number } {
  const wb = XLSX.read(new Uint8Array(params.buffer), { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[];

  const existingFingerprints = new Map<string, string>();
  params.existingLines
    .filter((l) => l.bankAccountId === params.bankAccountId)
    .forEach((l) => {
      existingFingerprints.set(
        `${l.txnDate}|${l.debit.toFixed(2)}|${l.credit.toFixed(2)}|${l.referenceNo.toLowerCase()}`,
        l.id
      );
    });

  let duplicatesDetected = 0;
  const lines: BankStatementLine[] = [];

  rows.forEach((r) => {
    const keys = Object.keys(r);
    const findCol = (patterns: string[]) => {
      const k = keys.find((col) => patterns.some((p) => col.toLowerCase().includes(p)));
      return k ? r[k] : '';
    };

    const txnDate = normalizeDateString(findCol(['txn date', 'date', 'value date']));
    const narration = String(findCol(['narration', 'description', 'particulars', 'remarks']) || '').trim();
    const referenceNo = String(findCol(['ref', 'chq', 'utr', 'cheque', 'instrument']) || '').trim();
    const debit = Math.abs(Number(String(findCol(['debit', 'withdrawal', 'dr'])).replace(/[^0-9.-]/g, '')) || 0);
    const credit = Math.abs(Number(String(findCol(['credit', 'deposit', 'cr'])).replace(/[^0-9.-]/g, '')) || 0);
    const closingBalance = Number(String(findCol(['balance', 'closing'])).replace(/[^0-9.-]/g, '')) || 0;

    if (!narration && debit === 0 && credit === 0) return;

    const fp = `${txnDate}|${debit.toFixed(2)}|${credit.toFixed(2)}|${referenceNo.toLowerCase()}`;
    const dupId = existingFingerprints.get(fp);
    if (dupId) duplicatesDetected++;

    const sug = classifyBankNarrationSuggestion(narration, debit, credit);
    lines.push({
      id: `bsl-${uid()}`,
      code: params.clientCode,
      fy: params.fy,
      bankAccountId: params.bankAccountId,
      batchId: params.batchId,
      txnDate,
      narration,
      referenceNo,
      debit,
      credit,
      closingBalance,
      suggestedLedger: sug.ledger,
      suggestedCategory: sug.category,
      reviewStatus: dupId ? 'Rejected' : 'Pending Review',
      reconStatus: 'Unmatched',
      duplicateOfId: dupId,
      remarks: dupId ? 'Flagged as potential duplicate of existing statement line' : '',
    });
  });

  return { lines, duplicatesDetected };
}

export function autoMatchBankWithVouchers(params: {
  bankLines: BankStatementLine[];
  vouchers: AccountingVoucher[];
  bankAccount: BankAccountRecord;
}): {
  updatedLines: BankStatementLine[];
  matchedCount: number;
  unmatchedCount: number;
} {
  const usedVoucherIds = new Set(
    params.bankLines.map((l) => l.matchedVoucherId).filter(Boolean) as string[]
  );
  let matchedCount = 0;

  const updatedLines = params.bankLines.map((line) => {
    if (line.bankAccountId !== params.bankAccount.id || line.reviewStatus === 'Rejected') return line;
    if (line.reconStatus !== 'Unmatched' && line.matchedVoucherId) {
      matchedCount++;
      return line;
    }

    const lineAmount = line.credit > 0 ? line.credit : line.debit;
    const lineIsReceipt = line.credit > 0;
    const lineDateMs = new Date(line.txnDate).getTime();

    // Candidate vouchers for same client & FY not already matched
    const candidate = params.vouchers.find((v) => {
      if (v.status === 'Cancelled' || v.code !== line.code || usedVoucherIds.has(v.id)) return false;
      const vDateMs = new Date(v.voucherDate).getTime();
      const dayDiff = Math.abs(vDateMs - lineDateMs) / (1000 * 60 * 60 * 24);
      if (dayDiff > 7) return false;

      // Check bank ledger line or total voucher amount
      const bankLedgerLine = v.lines.find(
        (ln) =>
          ln.ledgerId === params.bankAccount.linkedLedgerId ||
          ln.ledgerName.toLowerCase().includes('bank')
      );
      const candidateAmount = bankLedgerLine ? bankLedgerLine.amount : v.totalDebit;
      const candidateDirectionOk = bankLedgerLine
        ? (lineIsReceipt && bankLedgerLine.drCr === 'Dr') || (!lineIsReceipt && bankLedgerLine.drCr === 'Cr')
        : true;
      return candidateDirectionOk && Math.abs(candidateAmount - lineAmount) <= 1;
    });

    if (candidate) {
      usedVoucherIds.add(candidate.id);
      matchedCount++;
      const exactDate = candidate.voucherDate === line.txnDate;
      const refMatch =
        line.referenceNo &&
        ((candidate.referenceNo && candidate.referenceNo.includes(line.referenceNo)) ||
          candidate.narration.toLowerCase().includes(line.referenceNo.toLowerCase()));
      return {
        ...line,
        matchedVoucherId: candidate.id,
        reconStatus: exactDate || refMatch ? ('Matched (Exact)' as const) : ('Matched (Fuzzy)' as const),
        varianceAmount: 0,
      };
    }

    return line;
  });

  const unmatchedCount = updatedLines.filter(
    (l) => l.bankAccountId === params.bankAccount.id && l.reconStatus === 'Unmatched' && l.reviewStatus !== 'Rejected'
  ).length;

  return { updatedLines, matchedCount, unmatchedCount };
}

export interface UnmappedLedgersAudit {
  unmappedLedgers: LedgerAccount[];
  suspenseLedgers: TrialBalanceRow[];
  unmappedVoucherLines: Array<{ voucherNo: string; ledgerName: string; amount: number; drCr: 'Dr' | 'Cr' }>;
  totalAttentionCount: number;
}

export function detectUnmappedLedgersAndGroups(params: {
  ledgers: LedgerAccount[];
  groups: AccountGroup[];
  financials: FinancialStatementsResult;
}): UnmappedLedgersAudit {
  const validGroupIds = new Set(params.groups.map((g) => g.id));
  const unmappedLedgers = (params.ledgers || []).filter(
    (l) => !l.groupId || !validGroupIds.has(l.groupId)
  );
  const suspenseLedgers = (params.financials.trialBalance || []).filter(
    (r) => /suspense|unclassified|ungrouped|miscellaneous\s+clearing/i.test(r.ledgerName) && Math.abs(r.closingDr - r.closingCr) > 0.01
  );
  const unmappedVoucherLines = params.financials.unmappedVoucherLines || [];
  return {
    unmappedLedgers,
    suspenseLedgers,
    unmappedVoucherLines,
    totalAttentionCount: unmappedLedgers.length + suspenseLedgers.length + unmappedVoucherLines.length,
  };
}

export function extractWorkbookSheetsList(buffer: ArrayBuffer): Array<{
  sheetName: string;
  rowCount: number;
  previewHeaders: string[];
}> {
  const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  return wb.SheetNames.map((name) => {
    const sheet = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][];
    const nonEmpty = aoa.filter((r) => Array.isArray(r) && r.some((c) => String(c || '').trim() !== ''));
    const headers = (nonEmpty[0] || []).slice(0, 8).map((c) => String(c || '').trim()).filter(Boolean);
    return {
      sheetName: name,
      rowCount: Math.max(0, nonEmpty.length - 1),
      previewHeaders: headers,
    };
  });
}

export function parseTrialBalanceSheetToAccounting(params: {
  buffer: ArrayBuffer;
  sheetName: string;
  clientCode: string;
  fy: string;
}): ReturnType<typeof parseTrialBalanceRowsToAccounting> {
  const wb = XLSX.read(new Uint8Array(params.buffer), { type: 'array' });
  const sheet = wb.Sheets[params.sheetName] || wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, any>[];
  return parseTrialBalanceRowsToAccounting({
    rows,
    clientCode: params.clientCode,
    fy: params.fy,
  });
}
