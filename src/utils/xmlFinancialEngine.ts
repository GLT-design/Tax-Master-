/**
 * Safe XML & Financial Statements Parser / Exporter Engine
 * - Enforces strict XXE / DTD rejection before parsing (rejects <!DOCTYPE, <!ENTITY, SYSTEM, PUBLIC)
 * - Parses TallyPrime XML (ENVELOPE, GROUP, LEDGER, COSTCENTRE, STOCKITEM, VOUCHER)
 * - Parses Generic Financial Statements XML (Trial Balance, Profit & Loss, Balance Sheet, Cash Flow,
 *   Chart of Accounts, General Ledger, Sales/Purchase Registers, Debit/Credit Notes, Receivables,
 *   Payables, Fixed Assets, Depreciation, Inventory, Notes to Accounts)
 * - Preserves unmapped custom XML tags for interactive mapping in the UI
 * - Generates balanced double-entry AccountingVouchers & LedgerAccounts that power computeFinancialStatements()
 * - Exports complete Financial Statements XML cleanly
 */

import {
  AccountGroup,
  AccountNature,
  AccountingVoucher,
  CostCentre,
  FixedAssetItem,
  LedgerAccount,
  VoucherLine,
  VoucherType,
} from '../types';
import { uid } from './tds';

export interface SafeXmlNode {
  tag: string;
  attributes: Record<string, string>;
  text: string;
  children: SafeXmlNode[];
}

export interface XmlUnmappedField {
  tagPath: string;
  sampleValue: string;
  count: number;
  mappedTo?: string;
}

export interface FinancialXmlParsedReport {
  format:
    | 'TallyPrime XML'
    | 'Financial Statements XML'
    | 'Generic Accounting XML'
    | 'Zoho Books XML'
    | 'SAP Business One XML'
    | 'SAP S/4HANA XML';
  companyName: string;
  fyDetected?: string;
  groups: AccountGroup[];
  ledgers: LedgerAccount[];
  costCentres: CostCentre[];
  vouchers: AccountingVoucher[];
  fixedAssets: FixedAssetItem[];
  reportedTotals: {
    trialBalanceDr: number;
    trialBalanceCr: number;
    pnlIncome: number;
    pnlExpense: number;
    pnlNetProfit: number;
    bsTotalAssets: number;
    bsTotalLiabilitiesEquity: number;
    cashFlowNet: number;
  };
  validation: {
    vouchersBalanced: boolean;
    unbalancedVoucherNos: string[];
    trialBalanceBalanced: boolean;
    balanceSheetBalanced: boolean;
    warnings: string[];
  };
  unmappedTags: XmlUnmappedField[];
  notesToAccounts: Array<{ title: string; content: string }>;
  inventoryItems: Array<{ name: string; group?: string; closingQty?: number; closingValue: number }>;
  explicitGroupCount?: number;
}

const XXE_FORBIDDEN_PATTERN = /<!DOCTYPE\b|<!ENTITY\b|\bSYSTEM\s+["']|\bPUBLIC\s+["']/i;

export function assertSafeXmlInput(xmlText: string): void {
  if (!xmlText || !xmlText.trim()) {
    throw new Error('XML input is empty.');
  }
  if (XXE_FORBIDDEN_PATTERN.test(xmlText)) {
    throw new Error(
      'Security block: XML contains forbidden DTD / DOCTYPE / ENTITY / external SYSTEM/PUBLIC declarations (XXE protection).'
    );
  }
}

/**
 * Decodes uploaded file bytes cleanly across UTF-16LE (TallyPrime Windows default),
 * UTF-16BE, UTF-8 with BOM, and plain UTF-8.
 */
export function decodeUploadedTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';

  // Explicit BOM detection
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-16le', { fatal: false }).decode(bytes.subarray(2))
      : Buffer.from(bytes.subarray(2)).toString('utf16le');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-16be', { fatal: false }).decode(bytes.subarray(2));
    }
    const swapped = new Uint8Array(bytes.length - 2);
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      swapped[i - 2] = bytes[i + 1];
      swapped[i - 1] = bytes[i];
    }
    return Buffer.from(swapped).toString('utf16le');
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const sub = bytes.subarray(3);
    return typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-8', { fatal: false }).decode(sub)
      : Buffer.from(sub).toString('utf8');
  }

  // Heuristic UTF-16 detection without BOM (look at null bytes in first 128 bytes)
  const sampleLen = Math.min(bytes.length, 128);
  let oddNulls = 0;
  let evenNulls = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) {
      if (i % 2 === 1) oddNulls++;
      else evenNulls++;
    }
  }
  if (oddNulls >= 4 && oddNulls > evenNulls * 2) {
    return typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-16le', { fatal: false }).decode(bytes)
      : Buffer.from(bytes).toString('utf16le');
  }
  if (evenNulls >= 4 && evenNulls > oddNulls * 2) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-16be', { fatal: false }).decode(bytes);
    }
    const swapped = new Uint8Array(bytes.length);
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      swapped[i] = bytes[i + 1];
      swapped[i + 1] = bytes[i];
    }
    return Buffer.from(swapped).toString('utf16le');
  }

  const text =
    typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-8', { fatal: false }).decode(bytes)
      : Buffer.from(bytes).toString('utf8');
  return text.replace(/^\uFEFF/, '');
}

/**
 * Sanitizes Tally/ERP XML illegal control chars (e.g. &#4; Primary group prefix)
 * and bare unescaped '&' characters AFTER strict XXE checks have passed.
 */
export function sanitizeXmlControlChars(xmlText: string): string {
  return xmlText
    .replace(/^\uFEFF/, '')
    .replace(/&#(?:0?[0-8]|1[12]|1[4-9]|2\d|3[01]);/g, '')
    .replace(/&#x0*(?:[0-8]|b|c|e|f|1[0-9a-f]);/gi, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return n >= 32 || n === 9 || n === 10 || n === 13 ? String.fromCharCode(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return n >= 32 || n === 9 || n === 10 || n === 13 ? String.fromCharCode(n) : '';
    })
    .replace(/&amp;/g, '&');
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

/**
 * Pure TypeScript recursive XML DOM parser (Node & Browser safe).
 * Strips XML prologs/comments and handles CDATA sections cleanly.
 */
export function parseSafeXmlDocument(xmlText: string): SafeXmlNode {
  assertSafeXmlInput(xmlText);

  // Sanitize illegal control chars & bare ampersands AFTER XXE assertion
  const safeSanitized = sanitizeXmlControlChars(xmlText);

  // Preserve CDATA contents as encoded text temporarily
  let cleaned = safeSanitized
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner) =>
      String(inner).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    );

  const root: SafeXmlNode = { tag: '__ROOT__', attributes: {}, text: '', children: [] };
  const stack: SafeXmlNode[] = [root];

  const tokenRe = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleaned)) !== null) {
    const [, closingSlash, tagName, attrRaw, selfClose, textChunk] = match;
    const current = stack[stack.length - 1];
    if (textChunk !== undefined) {
      const trimmed = decodeXmlEntities(textChunk).trim();
      if (trimmed) {
        current.text = current.text ? `${current.text} ${trimmed}` : trimmed;
      }
      continue;
    }

    if (closingSlash === '/') {
      // Pop down to matching tag (handles minor tag mismatches gracefully)
      for (let idx = stack.length - 1; idx > 0; idx--) {
        if (stack[idx].tag.toLowerCase() === tagName.toLowerCase()) {
          stack.length = idx;
          break;
        }
      }
    } else {
      const node: SafeXmlNode = {
        tag: tagName,
        attributes: parseAttributes(attrRaw || ''),
        text: '',
        children: [],
      };
      current.children.push(node);
      if (selfClose !== '/') {
        stack.push(node);
      }
    }
  }

  if (root.children.length === 0) {
    throw new Error('Malformed XML: No valid XML root element found.');
  }
  return root.children[0];
}

function stripXmlNs(tag: string): string {
  const idx = tag.indexOf(':');
  return idx >= 0 ? tag.slice(idx + 1) : tag;
}

function collectNodesByTag(root: SafeXmlNode, predicate: (tagUpper: string) => boolean): SafeXmlNode[] {
  const out: SafeXmlNode[] = [];
  const walk = (n: SafeXmlNode) => {
    const cleanUp = stripXmlNs(n.tag).toUpperCase();
    if (predicate(n.tag.toUpperCase()) || predicate(cleanUp)) out.push(n);
    n.children.forEach(walk);
  };
  walk(root);
  return out;
}

function getChildText(node: SafeXmlNode, names: string[]): string {
  const upperSet = new Set(names.map((n) => n.toUpperCase()));
  for (const ch of node.children) {
    const rawUp = ch.tag.toUpperCase();
    const localUp = stripXmlNs(ch.tag).toUpperCase();
    if ((upperSet.has(rawUp) || upperSet.has(localUp)) && ch.text) return ch.text.trim();
  }
  for (const n of names) {
    const attrKey = Object.keys(node.attributes).find(
      (k) => k.toUpperCase() === n.toUpperCase() || stripXmlNs(k).toUpperCase() === n.toUpperCase()
    );
    if (attrKey && node.attributes[attrKey]) return node.attributes[attrKey].trim();
  }
  return '';
}

function deriveIndianFyFromIsoDate(isoDate: string): string | undefined {
  const m = (isoDate || '').match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || year < 1990 || year > 2100) return undefined;
  const startYr = month >= 4 ? year : year - 1;
  const endShort = String((startYr + 1) % 100).padStart(2, '0');
  return `${startYr}-${endShort}`;
}

function parseNumericAmount(raw: string | undefined): number {
  if (!raw) return 0;
  const s = raw.replace(/,/g, '').replace(/[₹$€]/g, '').trim();
  const isParenNeg = /^\(.*\)$/.test(s);
  const cleaned = s.replace(/[()]/g, '').replace(/\b(Dr|Cr)\b/gi, '').trim();
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return isParenNeg ? -Math.abs(n) : n;
}

function parseDateIso(raw: string): string {
  const s = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yyyy}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function parseExplicitNature(raw: string): AccountNature | null {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'income' || s === 'revenue') return 'Income';
  if (s === 'expense' || s === 'expenses' || s === 'expenditure') return 'Expense';
  if (s === 'equity' || s === 'capital') return 'Equity';
  if (s === 'liability' || s === 'liabilities') return 'Liability';
  if (s === 'asset' || s === 'assets') return 'Asset';
  return null;
}

function inferNatureFromText(text: string): AccountNature {
  const t = (text || '').toLowerCase();
  if (/\b(income|revenue|sales|receipt|receipts|interest earned|gain|gains|turnover)\b/.test(t)) return 'Income';
  if (/\b(expense|expenses|expenditure|purchase|purchases|cost|salary|salaries|rent|depreciation|freight|fee|fees|admin|cogs)\b/.test(t)) return 'Expense';
  if (/\b(capital|equity|reserve|reserves|surplus|share capital|shares|partner|corpus)\b/.test(t)) return 'Equity';
  if (/\b(liability|liabilities|creditor|creditors|payable|payables|loan|loans|borrowing|borrowings|provisions|duties|gst payable|tds payable)\b/.test(t)) return 'Liability';
  return 'Asset';
}

function mapVoucherType(raw: string): VoucherType {
  const t = (raw || '').toLowerCase();
  if (t.includes('sale')) return 'Sales';
  if (t.includes('purch')) return 'Purchase';
  if (t.includes('rec')) return 'Receipt';
  if (t.includes('pay')) return 'Payment';
  if (t.includes('con')) return 'Contra';
  if (t.includes('debit')) return 'Debit Note';
  if (t.includes('credit')) return 'Credit Note';
  if (t.includes('open')) return 'Opening Balance';
  return 'Journal';
}

const KNOWN_TAGS_UPPER = new Set([
  'ENVELOPE', 'HEADER', 'TALLYREQUEST', 'BODY', 'IMPORTDATA', 'REQUESTDESC', 'REPORTNAME',
  'STATICVARIABLES', 'SVCURRENTCOMPANY', 'REQUESTDATA', 'TALLYMESSAGE', 'GROUP', 'LEDGER',
  'NAME', 'PARENT', 'OPENINGBALANCE', 'CLOSINGBALANCE', 'COSTCENTRE', 'CATEGORY', 'STOCKITEM',
  'VOUCHER', 'DATE', 'VOUCHERTYPENAME', 'VOUCHERNUMBER', 'NARRATION', 'ALLLEDGERENTRIES.LIST',
  'LEDGERENTRIES.LIST', 'ACCOUNTINGALLOCATIONS.LIST', 'LANGUAGENAME.LIST', 'NAME.LIST',
  'LEDGERNAME', 'ISDEEMEDPOSITIVE', 'AMOUNT', 'BILLALLOCATIONS.LIST', 'COSTCENTREALLOCATIONS.LIST',
  'DSPACCNAME', 'DSPDISPNAME', 'DSPACCINFO', 'DSPCLDRAMT', 'DSPCLCRAMT', 'DSPOPDRAMT',
  'DSPOPCRAMT', 'DSPCLAMTA', 'DSPOPAMTA', 'BSNAME', 'BSAMT', 'BSMAINAMT', 'BSSUBAMT',
  'PLNAME', 'PLAMT', 'PLSUBAMT', 'WORKBOOK', 'WORKSHEET', 'TABLE', 'ROW', 'CELL', 'DATA',
  'FINANCIALSTATEMENTS', 'COMPANY', 'COMPANYNAME', 'FINANCIALYEAR', 'FY', 'TRIALBALANCE',
  'PROFITANDLOSS', 'BALANCESHEET', 'CASHFLOW', 'CHARTOFACCOUNTS', 'GENERALLEDGER',
  'SALESREGISTER', 'PURCHASEREGISTER', 'DEBITNOTES', 'CREDITNOTES', 'RECEIVABLES', 'PAYABLES',
  'FIXEDASSETS', 'DEPRECIATION', 'INVENTORY', 'NOTESTOACCOUNTS', 'NOTE', 'ACCOUNT', 'LINE',
  'ITEM', 'ENTRY', 'ASSET', 'LEDGERCODE', 'NATURE', 'GROUPNAME', 'DEBIT', 'CREDIT',
  'DR', 'CR', 'BALANCE', 'DRCR', 'VOUCHERTYPE', 'VOUCHERNO', 'TITLE', 'CONTENT', 'PUTTOUSEDATE',
  'OPENINGWDV', 'ADDITIONS', 'DELETIONS', 'RATE', 'BLOCK', 'CLOSINGQTY', 'CLOSINGVALUE',
  // Zoho Books XML tags
  'ZOHOBOOKS', 'ORGANIZATION', 'ORGANIZATION_NAME', 'JOURNALS', 'JOURNAL', 'JOURNAL_NUMBER',
  'JOURNAL_DATE', 'LINE_ITEMS', 'LINE_ITEM', 'ACCOUNT_NAME', 'ACCOUNT_TYPE', 'DEBIT_OR_CREDIT',
  'INVOICES', 'INVOICE', 'INVOICE_NUMBER', 'INVOICE_DATE', 'CUSTOMER_NAME', 'TOTAL', 'SUB_TOTAL',
  'TAX_TOTAL', 'BILLS', 'BILL', 'BILL_NUMBER', 'BILL_DATE', 'VENDOR_NAME', 'EXPENSES', 'EXPENSE',
  'PAID_THROUGH_ACCOUNT_NAME', 'REFERENCE_NUMBER', 'NOTES', 'DESCRIPTION', 'OPENING_BALANCE',
  // SAP B1 & S/4HANA XML tags
  'BOM', 'BO', 'ADMINFO', 'OBJECT', 'COMPANYDB', 'JOURNALENTRIES', 'JOURNALENTRIES_LINES',
  'JDTNUM', 'NUMBER', 'REFDATE', 'REFERENCEDATE', 'POSTINGDATE', 'MEMO', 'ACCOUNTCODE',
  'SHORTNAME', 'CODE', 'ACCOUNTTYPE', 'FEED', 'CONTENT', 'PROPERTIES', 'JOURNALENTRY', 'ITEMS',
  'GLACCOUNT', 'GLACCOUNTNAME', 'GLACCOUNTLONGNAME', 'GLACCOUNTTYPE', 'ACCOUNTINGDOCUMENT',
  'DOCUMENTHEADERTEXT', 'DEBITCREDITCODE', 'AMOUNTINTRANSACTIONCURRENCY', 'AMOUNTINCOMPANYCODECURRENCY',
  'TRANSACTIONCURRENCY',
]);

function extractTallyNodeName(node: SafeXmlNode, fallbackTags: string[] = ['NAME', 'LEDGERNAME', 'ACCOUNTNAME']): string {
  if (node.attributes.NAME) return node.attributes.NAME.trim();
  const direct = getChildText(node, fallbackTags);
  if (direct) return direct;
  const langNames = collectNodesByTag(node, (t) => t === 'NAME' || t === 'DSPDISPNAME');
  for (const n of langNames) {
    if (n.text && n.text.trim()) return n.text.trim();
  }
  return '';
}

function extractTallyEntryName(node: SafeXmlNode, tags: string[]): string {
  const direct = getChildText(node, tags);
  if (direct) return direct;
  const tagSet = new Set(tags.map((t) => t.toUpperCase()));
  for (const ch of node.children) {
    const chTag = ch.tag.toUpperCase();
    if (tagSet.has(chTag)) {
      const nestedNames = collectNodesByTag(ch, (t) => t === 'NAME' || t === 'DSPDISPNAME' || t === 'LEDGERNAME');
      for (const n of nestedNames) {
        if (n.text && n.text.trim()) return n.text.trim();
      }
      if (ch.attributes?.NAME?.trim()) return ch.attributes.NAME.trim();
    }
    if (chTag === 'LANGUAGENAME.LIST' || chTag === 'NAME.LIST') {
      const nestedNames = collectNodesByTag(ch, (t) => t === 'NAME' || t === 'DSPDISPNAME');
      for (const n of nestedNames) {
        if (n.text && n.text.trim()) return n.text.trim();
      }
    }
  }
  return '';
}

export function parseAccountingAndFinancialXml(
  xmlText: string,
  options: {
    clientCode: string;
    fy: string;
    batchTag?: string;
    customTagMappings?: Record<string, string>;
  }
): FinancialXmlParsedReport {
  const root = parseSafeXmlDocument(xmlText);
  const { clientCode, fy, batchTag = 'XML Import', customTagMappings = {} } = options;

  const isTallyEnvelope =
    root.tag.toUpperCase() === 'ENVELOPE' ||
    collectNodesByTag(
      root,
      (t) =>
        t === 'TALLYMESSAGE' ||
        t === 'ALLLEDGERENTRIES.LIST' ||
        t === 'LEDGERENTRIES.LIST' ||
        t === 'DSPACCNAME' ||
        t === 'BSNAME' ||
        t === 'PLNAME'
    ).length > 0;

  const isZohoXml =
    !isTallyEnvelope &&
    (root.tag.toUpperCase() === 'ZOHOBOOKS' ||
      collectNodesByTag(
        root,
        (t) =>
          t === 'JOURNALS' ||
          t === 'LINE_ITEMS' ||
          t === 'JOURNAL_NUMBER' ||
          t === 'DEBIT_OR_CREDIT' ||
          t === 'ACCOUNT_NAME' ||
          t === 'INVOICES' ||
          t === 'BILLS' ||
          t === 'EXPENSES'
      ).length > 0);

  const isSapS4Xml =
    !isTallyEnvelope &&
    !isZohoXml &&
    collectNodesByTag(
      root,
      (t) =>
        t === 'GLACCOUNT' ||
        t === 'DEBITCREDITCODE' ||
        t === 'ACCOUNTINGDOCUMENT' ||
        t === 'AMOUNTINTRANSACTIONCURRENCY' ||
        t === 'AMOUNTINCOMPANYCODECURRENCY' ||
        t === 'JOURNALENTRY'
    ).length > 0;

  const isSapB1Xml =
    !isTallyEnvelope &&
    !isZohoXml &&
    !isSapS4Xml &&
    (root.tag.toUpperCase() === 'BOM' ||
      collectNodesByTag(
        root,
        (t) =>
          t === 'JOURNALENTRIES' ||
          t === 'JOURNALENTRIES_LINES' ||
          t === 'ACCOUNTCODE' ||
          t === 'JDTNUM' ||
          t === 'ADMINFO'
      ).length > 0);

  const isSpreadsheetMl =
    stripXmlNs(root.tag).toUpperCase() === 'WORKBOOK' &&
    collectNodesByTag(root, (t) => stripXmlNs(t).toUpperCase() === 'WORKSHEET').length > 0;

  const format: FinancialXmlParsedReport['format'] = isTallyEnvelope
    ? 'TallyPrime XML'
    : isSapS4Xml
    ? 'SAP S/4HANA XML'
    : isSapB1Xml
    ? 'SAP Business One XML'
    : isZohoXml
    ? 'Zoho Books XML'
    : collectNodesByTag(
        root,
        (t) =>
          t === 'TRIALBALANCE' ||
          t === 'PROFITANDLOSS' ||
          t === 'BALANCESHEET' ||
          t === 'CASHFLOW' ||
          t === 'FINANCIALSTATEMENTS'
      ).length > 0 || isSpreadsheetMl
    ? 'Financial Statements XML'
    : 'Generic Accounting XML';

  const orgNestedNode = collectNodesByTag(root, (t) => t === 'ORGANIZATION' || t === 'COMPANY')[0];
  const companyName =
    getChildText(root, ['SVCURRENTCOMPANY', 'COMPANYNAME', 'COMPANYDB', 'ORGANIZATION_NAME', 'ORGANIZATIONNAME', 'ENTITYNAME']) ||
    (orgNestedNode ? getChildText(orgNestedNode, ['NAME', 'COMPANYNAME', 'ORGANIZATION_NAME']) : '') ||
    collectNodesByTag(
      root,
      (t) =>
        t === 'SVCURRENTCOMPANY' ||
        t === 'COMPANYNAME' ||
        t === 'COMPANYDB' ||
        t === 'ORGANIZATION_NAME' ||
        t === 'ORGANIZATIONNAME'
    )[0]?.text ||
    clientCode;

  const explicitFy =
    getChildText(root, ['FINANCIALYEAR', 'FY', 'TAXYEAR', 'FISCALYEAR']) ||
    collectNodesByTag(root, (t) => t === 'FINANCIALYEAR' || t === 'FY' || t === 'TAXYEAR')[0]?.text;
  const firstDateNode = collectNodesByTag(
    root,
    (t) =>
      t === 'DATE' ||
      t === 'VOUCHERDATE' ||
      t === 'JOURNAL_DATE' ||
      t === 'REFDATE' ||
      t === 'REFERENCEDATE' ||
      t === 'POSTINGDATE'
  ).find((n) => Boolean(n.text && n.text.trim()));
  const fyDetected =
    (explicitFy && explicitFy.trim()) ||
    (firstDateNode ? deriveIndianFyFromIsoDate(parseDateIso(firstDateNode.text)) : undefined) ||
    fy;

  const groups: AccountGroup[] = [];
  const groupIdByName = new Map<string, string>();
  const ledgers: LedgerAccount[] = [];
  const ledgerByName = new Map<string, LedgerAccount>();
  const costCentres: CostCentre[] = [];
  const vouchers: AccountingVoucher[] = [];
  const fixedAssets: FixedAssetItem[] = [];
  const notesToAccounts: Array<{ title: string; content: string }> = [];
  const inventoryItems: Array<{ name: string; group?: string; closingQty?: number; closingValue: number }> = [];

  const ensureGroup = (name: string, natureHint?: AccountNature): string => {
    const clean = (name || 'Imported Accounts Group').trim();
    const key = clean.toLowerCase();
    const existing = groupIdByName.get(key);
    if (existing) return existing;
    const nature = natureHint || inferNatureFromText(clean);
    const id = `grp-xml-${uid()}`;
    groupIdByName.set(key, id);
    groups.push({
      id,
      code: clientCode,
      name: clean,
      nature,
      scheduleIIIHead:
        nature === 'Asset'
          ? 'Current / Non-Current Assets'
          : nature === 'Liability'
          ? 'Current / Non-Current Liabilities'
          : nature === 'Equity'
          ? 'Shareholders / Partners Funds'
          : nature === 'Income'
          ? 'Revenue & Other Income'
          : 'Operating & Admin Expenses',
    });
    return id;
  };

  const ensureLedger = (
    name: string,
    natureHint?: AccountNature,
    groupName?: string,
    openBal = 0,
    openType: 'Dr' | 'Cr' = 'Dr'
  ): LedgerAccount => {
    const clean = (name || 'Unclassified Ledger').trim();
    const key = clean.toLowerCase();
    const existing = ledgerByName.get(key);
    if (existing) return existing;
    const nature = natureHint || inferNatureFromText(`${groupName || ''} ${clean}`);
    const grpId = ensureGroup(groupName || `${nature} Accounts`, nature);
    const l: LedgerAccount = {
      id: `ldg-xml-${uid()}`,
      code: clientCode,
      name: clean,
      groupId: grpId,
      nature,
      openingBalance: Math.abs(openBal),
      openingType: openType,
      isBankLedger: /bank|hdfc|icici|sbi|axis|kotak/i.test(`${groupName || ''} ${clean}`),
      active: true,
    };
    ledgerByName.set(key, l);
    ledgers.push(l);
    return l;
  };

  // 1. Parse Groups (Tally + Generic COA, incl. nested LANGUAGENAME.LIST)
  collectNodesByTag(root, (t) => t === 'GROUP').forEach((gNode) => {
    const name = extractTallyNodeName(gNode, ['NAME', 'GROUPNAME']);
    const parent = getChildText(gNode, ['PARENT', 'NATURE']);
    if (name) ensureGroup(name, inferNatureFromText(`${parent} ${name}`));
  });
  const explicitGroupCount = groups.length;

  // 2. Parse Cost Centres
  collectNodesByTag(root, (t) => t === 'COSTCENTRE' || t === 'COSTCENTER').forEach((cNode) => {
    const name = extractTallyNodeName(cNode, ['NAME']);
    const catRaw = getChildText(cNode, ['CATEGORY']);
    if (name) {
      costCentres.push({
        id: `cc-xml-${uid()}`,
        code: clientCode,
        name,
        category: /project/i.test(catRaw)
          ? 'Project'
          : /dept|department/i.test(catRaw)
          ? 'Department'
          : /loc/i.test(catRaw)
          ? 'Location'
          : 'Branch',
        active: true,
      });
    }
  });

  // 3. Parse Ledgers (Tally <LEDGER> & Generic/Zoho <ChartOfAccounts>/<Account>)
  collectNodesByTag(root, (t) => t === 'LEDGER' || t === 'ACCOUNT').forEach((lNode) => {
    const name = extractTallyNodeName(lNode, ['NAME', 'LEDGERNAME', 'ACCOUNTNAME', 'ACCOUNT_NAME']);
    if (!name) return;
    const parent = extractTallyEntryName(lNode, ['PARENT', 'GROUP', 'GROUPNAME', 'CATEGORY', 'ACCOUNT_TYPE']);
    const natureRaw = getChildText(lNode, ['NATURE', 'ACCOUNTNATURE', 'TYPE', 'ACCOUNT_TYPE']);
    const openRaw = parseNumericAmount(getChildText(lNode, ['OPENINGBALANCE', 'OPENING_BALANCE', 'OPENING', 'BALANCE']));
    const openTypeAttr = getChildText(lNode, ['DRCR', 'OPENINGTYPE']).toLowerCase();
    const nature =
      parseExplicitNature(natureRaw) ||
      (natureRaw ? inferNatureFromText(`${natureRaw} ${parent}`) : inferNatureFromText(`${parent} ${name}`));
    const openType: 'Dr' | 'Cr' = openTypeAttr
      ? openTypeAttr.includes('cr')
        ? 'Cr'
        : 'Dr'
      : isTallyEnvelope
      ? openRaw < 0
        ? 'Dr'
        : 'Cr'
      : nature === 'Asset' || nature === 'Expense'
      ? 'Dr'
      : 'Cr';
    ensureLedger(name, nature, parent, Math.abs(openRaw), openType);
  });

  // 4. Parse Vouchers (Tally + Generic Vouchers / GeneralLedger / Registers)
  const unbalancedVoucherNos: string[] = [];
  collectNodesByTag(root, (t) => t === 'VOUCHER').forEach((vNode, idx) => {
    const vDate = parseDateIso(getChildText(vNode, ['DATE', 'VOUCHERDATE']));
    const voucherFy = deriveIndianFyFromIsoDate(vDate) || fyDetected;
    const vType = mapVoucherType(
      vNode.attributes.VCHTYPE || getChildText(vNode, ['VOUCHERTYPENAME', 'VOUCHERTYPE', 'TYPE']) || 'Journal'
    );
    const vNo = getChildText(vNode, ['VOUCHERNUMBER', 'VOUCHERNO', 'REF']) || `XML-${idx + 1}`;
    const narration = getChildText(vNode, ['NARRATION', 'PARTICULARS', 'DESCRIPTION']) || `${batchTag} (${vNo})`;

    // Prefer top-level ledger entry lists and only fall back to nested ACCOUNTINGALLOCATIONS.LIST when absent
    // so vouchers with inventory allocations inside ALLLEDGERENTRIES.LIST are never double-counted.
    const primaryEntryNodes = collectNodesByTag(
      vNode,
      (t) =>
        t === 'ALLLEDGERENTRIES.LIST' ||
        t === 'LEDGERENTRIES.LIST' ||
        t === 'LINE' ||
        t === 'ENTRY'
    );
    let entryNodes =
      primaryEntryNodes.length > 0
        ? primaryEntryNodes
        : collectNodesByTag(vNode, (t) => t === 'ACCOUNTINGALLOCATIONS.LIST');
    if (entryNodes.length === 0 && vNode.children.length >= 2) {
      entryNodes = vNode.children.filter((c) => Boolean(extractTallyEntryName(c, ['LEDGERNAME', 'ACCOUNT', 'LEDGER', 'NAME'])));
    }

    const lines: VoucherLine[] = [];
    entryNodes.forEach((eNode) => {
      const lName =
        extractTallyEntryName(eNode, ['LEDGERNAME', 'ACCOUNT', 'LEDGER', 'NAME']) ||
        eNode.attributes.LEDGERNAME?.trim() ||
        'Suspense Clearing';
      const deemedPos = getChildText(eNode, ['ISDEEMEDPOSITIVE']);
      const drAmt = parseNumericAmount(getChildText(eNode, ['DEBIT', 'DR']));
      const crAmt = parseNumericAmount(getChildText(eNode, ['CREDIT', 'CR']));
      const rawAmt = parseNumericAmount(getChildText(eNode, ['AMOUNT', 'VALUE']));
      let drCr: 'Dr' | 'Cr' = 'Dr';
      let amount = 0;

      if (drAmt > 0 || crAmt > 0) {
        drCr = drAmt >= crAmt ? 'Dr' : 'Cr';
        amount = drAmt >= crAmt ? drAmt : crAmt;
      } else {
        const drcrText = getChildText(eNode, ['DRCR']).toLowerCase();
        drCr = drcrText
          ? drcrText.includes('cr')
            ? 'Cr'
            : 'Dr'
          : /yes/i.test(deemedPos) || rawAmt < 0
          ? 'Dr'
          : 'Cr';
        amount = Math.abs(rawAmt);
      }

      if (amount > 0) {
        const ledger = ensureLedger(lName);
        lines.push({
          id: `ln-xml-${uid()}`,
          ledgerId: ledger.id,
          ledgerName: ledger.name,
          drCr,
          amount,
          narration: getChildText(eNode, ['NARRATION']) || undefined,
        });
      }
    });

    if (lines.length >= 2) {
      const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const balanced = Math.abs(totalDebit - totalCredit) <= 0.05;
      if (!balanced) unbalancedVoucherNos.push(vNo);
      vouchers.push({
        id: `vch-xml-${uid()}`,
        code: clientCode,
        fy: voucherFy,
        voucherNo: vNo,
        voucherType: vType,
        voucherDate: vDate,
        narration: `[${batchTag}] ${narration}`,
        lines,
        totalDebit,
        totalCredit,
        status: balanced ? 'Approved' : 'Draft',
        createdBy: batchTag,
        createdAt: new Date().toISOString(),
      });
    }
  });

  // 4B. Parse Zoho Books XML (<Journal>, <Invoice>, <Bill>, <Expense>)
  collectNodesByTag(root, (t) => t === 'JOURNAL').forEach((jNode, idx) => {
    const vDate = parseDateIso(getChildText(jNode, ['JOURNAL_DATE', 'DATE']));
    const voucherFy = deriveIndianFyFromIsoDate(vDate) || fyDetected;
    const vNo = getChildText(jNode, ['JOURNAL_NUMBER', 'REFERENCE_NUMBER', 'JOURNAL_ID']) || `ZOHO-JRN-${idx + 1}`;
    const narration = getChildText(jNode, ['NOTES', 'DESCRIPTION']) || `Zoho Books XML Journal ${vNo}`;
    let lineNodes = collectNodesByTag(jNode, (t) => t === 'LINE_ITEM' || t === 'LINE' || t === 'ENTRY');
    if (lineNodes.length === 0) {
      lineNodes = jNode.children.filter((c) => Boolean(getChildText(c, ['ACCOUNT_NAME', 'ACCOUNT'])));
    }
    const lines: VoucherLine[] = [];
    lineNodes.forEach((ln) => {
      const lName = getChildText(ln, ['ACCOUNT_NAME', 'LEDGERNAME', 'ACCOUNT', 'NAME']) || 'Zoho Account';
      const drAmt = Math.abs(parseNumericAmount(getChildText(ln, ['DEBIT', 'DR'])));
      const crAmt = Math.abs(parseNumericAmount(getChildText(ln, ['CREDIT', 'CR'])));
      const sideText = getChildText(ln, ['DEBIT_OR_CREDIT', 'DRCR']).toLowerCase();
      const amt = drAmt > 0 ? drAmt : crAmt > 0 ? crAmt : Math.abs(parseNumericAmount(getChildText(ln, ['AMOUNT', 'VALUE'])));
      if (amt <= 0) return;
      const drCr: 'Dr' | 'Cr' =
        drAmt > 0 ? 'Dr' : crAmt > 0 ? 'Cr' : sideText.includes('deb') || sideText === 'dr' ? 'Dr' : 'Cr';
      const ledger = ensureLedger(lName);
      lines.push({
        id: `ln-zxml-${uid()}`,
        ledgerId: ledger.id,
        ledgerName: ledger.name,
        drCr,
        amount: amt,
        narration: getChildText(ln, ['DESCRIPTION', 'NARRATION']) || undefined,
      });
    });
    if (lines.length >= 2) {
      const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const balanced = Math.abs(totalDebit - totalCredit) <= 0.05;
      if (!balanced) unbalancedVoucherNos.push(vNo);
      vouchers.push({
        id: `vch-zxml-${uid()}`,
        code: clientCode,
        fy: voucherFy,
        voucherNo: vNo,
        voucherType: 'Journal',
        voucherDate: vDate,
        narration: `[${batchTag}] ${narration}`,
        lines,
        totalDebit,
        totalCredit,
        status: balanced ? 'Approved' : 'Draft',
        createdBy: 'Zoho Books XML',
        createdAt: new Date().toISOString(),
      });
    }
  });

  const pushZohoSingleEntryXml = (
    node: SafeXmlNode,
    kind: 'Sales' | 'Purchase' | 'Payment',
    idx: number
  ) => {
    const dt = parseDateIso(
      getChildText(node, ['DATE', 'INVOICE_DATE', 'BILL_DATE'])
    );
    const voucherFy = deriveIndianFyFromIsoDate(dt) || fyDetected;
    const vNo =
      getChildText(node, ['INVOICE_NUMBER', 'BILL_NUMBER', 'REFERENCE_NUMBER', 'INVOICE_ID', 'BILL_ID']) ||
      `ZOHO-${kind.toUpperCase()}-${idx + 1}`;
    const totalAmt = Math.abs(parseNumericAmount(getChildText(node, ['TOTAL', 'SUB_TOTAL', 'AMOUNT'])));
    const taxAmt = Math.min(totalAmt, Math.abs(parseNumericAmount(getChildText(node, ['TAX_TOTAL', 'TAX_AMOUNT']))));
    const baseAmt = Math.max(0, Number((totalAmt - taxAmt).toFixed(2)));
    if (totalAmt <= 0) return;

    const firstLineAcc = collectNodesByTag(node, (t) => t === 'LINE_ITEM')[0];
    const lineAccountName = firstLineAcc ? getChildText(firstLineAcc, ['ACCOUNT_NAME', 'ACCOUNT']) : '';

    const primaryName =
      kind === 'Sales'
        ? getChildText(node, ['CUSTOMER_NAME']) || 'Sundry Debtors Control'
        : kind === 'Purchase'
        ? getChildText(node, ['VENDOR_NAME']) || 'Sundry Creditors Control'
        : getChildText(node, ['PAID_THROUGH_ACCOUNT_NAME']) || 'Main Current Bank Account';
    const counterName =
      lineAccountName ||
      getChildText(node, ['ACCOUNT_NAME']) ||
      (kind === 'Sales' ? 'Sales Revenue' : kind === 'Purchase' ? 'Purchases & Direct Cost' : 'Office & Admin Expenses');

    const primarySide: 'Dr' | 'Cr' = kind === 'Sales' ? 'Dr' : 'Cr';
    const counterSide: 'Dr' | 'Cr' = primarySide === 'Dr' ? 'Cr' : 'Dr';

    const pLedger = ensureLedger(primaryName, kind === 'Sales' ? 'Asset' : kind === 'Purchase' ? 'Liability' : 'Asset');
    const cLedger = ensureLedger(counterName, kind === 'Sales' ? 'Income' : 'Expense');
    const lines: VoucherLine[] = [
      { id: `ln-zxml-${uid()}`, ledgerId: pLedger.id, ledgerName: pLedger.name, drCr: primarySide, amount: totalAmt },
    ];
    if (baseAmt > 0) {
      lines.push({ id: `ln-zxml-${uid()}`, ledgerId: cLedger.id, ledgerName: cLedger.name, drCr: counterSide, amount: baseAmt });
    }
    if (taxAmt > 0) {
      const tName = kind === 'Sales' ? 'Output GST Payable' : 'Input GST Credit';
      const tLedger = ensureLedger(tName, kind === 'Sales' ? 'Liability' : 'Asset', 'Duties & Taxes');
      lines.push({ id: `ln-zxml-${uid()}`, ledgerId: tLedger.id, ledgerName: tLedger.name, drCr: counterSide, amount: taxAmt });
    }
    const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
    const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
    vouchers.push({
      id: `vch-zxml-${uid()}`,
      code: clientCode,
      fy: voucherFy,
      voucherNo: vNo,
      voucherType: kind,
      voucherDate: dt,
      narration: getChildText(node, ['NOTES', 'DESCRIPTION']) || `[${batchTag}] Zoho ${kind} ${vNo}`,
      lines,
      totalDebit,
      totalCredit,
      status: Math.abs(totalDebit - totalCredit) <= 0.05 ? 'Approved' : 'Draft',
      createdBy: 'Zoho Books XML',
      createdAt: new Date().toISOString(),
    });
  };
  collectNodesByTag(root, (t) => t === 'INVOICE').forEach((n, i) => pushZohoSingleEntryXml(n, 'Sales', i));
  collectNodesByTag(root, (t) => t === 'BILL').forEach((n, i) => pushZohoSingleEntryXml(n, 'Purchase', i));
  collectNodesByTag(root, (t) => t === 'EXPENSE').forEach((n, i) => pushZohoSingleEntryXml(n, 'Payment', i));

  // 4C. Parse SAP Business One & SAP S/4HANA XML (DI API <BOM>, OData Atom <feed>/<m:properties>, JournalEntry)
  collectNodesByTag(root, (t) => t === 'CHARTOFACCOUNTS').forEach((coaRoot) => {
    collectNodesByTag(coaRoot, (t) => t === 'ROW' || t === 'ACCOUNT').forEach((row) => {
      const codeVal = getChildText(row, ['CODE', 'ACCOUNTCODE', 'GLACCOUNT']);
      const nameVal = getChildText(row, ['NAME', 'GLACCOUNTLONGNAME', 'GLACCOUNTNAME', 'ACCOUNTNAME']);
      if (!codeVal && !nameVal) return;
      const fullName = codeVal && nameVal && !nameVal.startsWith(codeVal) ? `${codeVal} - ${nameVal}` : nameVal || codeVal;
      const acctType = getChildText(row, ['ACCOUNTTYPE', 'GLACCOUNTTYPE', 'NATURE']);
      const bal = parseNumericAmount(getChildText(row, ['BALANCE', 'OPENINGBALANCE', 'CURRENTBALANCE']));
      const nature = parseExplicitNature(acctType) || inferNatureFromText(`${acctType} ${fullName}`);
      ensureLedger(fullName, nature, acctType || 'SAP Chart of Accounts', Math.abs(bal), bal >= 0 ? 'Dr' : 'Cr');
    });
  });

  // SAP S/4HANA standalone GLAccount properties (outside ChartOfAccounts wrapper)
  collectNodesByTag(root, (t) => t === 'PROPERTIES' || t === 'GLACCOUNTITEM').forEach((prop) => {
    const glAcc = getChildText(prop, ['GLACCOUNT', 'CODE']);
    const glName = getChildText(prop, ['GLACCOUNTLONGNAME', 'GLACCOUNTNAME', 'NAME']);
    const hasDocLine = Boolean(
      getChildText(prop, ['DEBITCREDITCODE', 'AMOUNTINTRANSACTIONCURRENCY', 'AMOUNTINCOMPANYCODECURRENCY', 'DEBIT', 'CREDIT'])
    );
    if (glAcc && glName && !hasDocLine) {
      const fullName = `${glAcc} - ${glName}`;
      const acctType = getChildText(prop, ['GLACCOUNTTYPE', 'ACCOUNTTYPE']);
      const nature = parseExplicitNature(acctType) || inferNatureFromText(`${acctType} ${fullName}`);
      ensureLedger(fullName, nature, acctType || 'SAP S/4HANA COA');
    }
  });

  // SAP B1 JournalEntries (<JournalEntries><row> with <JournalEntries_Lines><row>) or <JournalEntry> with <Items>/<Item>
  const sapJournalParents: SafeXmlNode[] = [];
  collectNodesByTag(root, (t) => t === 'JOURNALENTRIES').forEach((jeRoot) => {
    collectNodesByTag(jeRoot, (t) => t === 'ROW' || t === 'JOURNALENTRY').forEach((n) => {
      if (collectNodesByTag(n, (t) => t === 'JOURNALENTRIES_LINES' || t === 'ACCOUNTCODE' || t === 'GLACCOUNT').length > 0) {
        sapJournalParents.push(n);
      }
    });
  });
  collectNodesByTag(root, (t) => t === 'JOURNALENTRY').forEach((jeNode) => {
    if (!sapJournalParents.includes(jeNode)) sapJournalParents.push(jeNode);
  });

  const seenSapNodes = new Set<SafeXmlNode>();
  sapJournalParents.forEach((jNode, idx) => {
    const lineWrappers = collectNodesByTag(jNode, (t) => t === 'JOURNALENTRIES_LINES' || t === 'ITEMS' || t === 'JOURNALENTRYLINES');
    const lineCandidates =
      lineWrappers.length > 0
        ? lineWrappers.flatMap((w) => collectNodesByTag(w, (t) => t === 'ROW' || t === 'ITEM' || t === 'LINE'))
        : collectNodesByTag(jNode, (t) => t === 'ITEM' || t === 'ROW').filter(
            (r) => r !== jNode && Boolean(getChildText(r, ['ACCOUNTCODE', 'GLACCOUNT', 'SHORTNAME', 'DEBIT', 'CREDIT', 'AMOUNTINTRANSACTIONCURRENCY']))
          );
    if (lineCandidates.length === 0) return;

    const vDate = parseDateIso(getChildText(jNode, ['REFERENCEDATE', 'REFDATE', 'POSTINGDATE', 'TAXDATE', 'DATE']));
    const voucherFy = deriveIndianFyFromIsoDate(vDate) || fyDetected;
    const vNo = getChildText(jNode, ['JDTNUM', 'NUMBER', 'ACCOUNTINGDOCUMENT', 'VOUCHERNO']) || `SAP-${idx + 1}`;
    const narration = getChildText(jNode, ['MEMO', 'DOCUMENTHEADERTEXT', 'NARRATION']) || `${format} (${vNo})`;

    const lines: VoucherLine[] = [];
    lineCandidates.forEach((ln) => {
      seenSapNodes.add(ln);
      const acctCode = getChildText(ln, ['ACCOUNTCODE', 'GLACCOUNT', 'SHORTNAME', 'ACCOUNT']);
      const acctName = getChildText(ln, ['GLACCOUNTNAME', 'GLACCOUNTLONGNAME', 'ACCOUNTNAME']);
      const ledgerLabel =
        acctCode && acctName && !acctName.startsWith(acctCode)
          ? `${acctCode} - ${acctName}`
          : acctName || acctCode || 'SAP GL Account';
      const drAmt = Math.abs(parseNumericAmount(getChildText(ln, ['DEBIT', 'FCDEBIT', 'SYSCODEBIT'])));
      const crAmt = Math.abs(parseNumericAmount(getChildText(ln, ['CREDIT', 'FCCREDIT', 'SYSCOCREDIT'])));
      const dcCode = getChildText(ln, ['DEBITCREDITCODE', 'DRCR']).toUpperCase();
      const rawTxnAmt = parseNumericAmount(
        getChildText(ln, ['AMOUNTINCOMPANYCODECURRENCY', 'AMOUNTINTRANSACTIONCURRENCY', 'AMOUNT'])
      );
      const ledger = ensureLedger(ledgerLabel);
      if (drAmt > 0) {
        lines.push({ id: `ln-sap-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: drAmt });
      }
      if (crAmt > 0) {
        lines.push({ id: `ln-sap-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: crAmt });
      }
      if (drAmt === 0 && crAmt === 0 && rawTxnAmt !== 0) {
        const isDr =
          dcCode === 'S' || dcCode === 'D' || dcCode === 'DR' || dcCode === 'DEBIT'
            ? true
            : dcCode === 'H' || dcCode === 'C' || dcCode === 'CR' || dcCode === 'CREDIT'
            ? false
            : rawTxnAmt >= 0;
        lines.push({
          id: `ln-sap-${uid()}`,
          ledgerId: ledger.id,
          ledgerName: ledger.name,
          drCr: isDr ? 'Dr' : 'Cr',
          amount: Math.abs(rawTxnAmt),
        });
      }
    });

    if (lines.length >= 2) {
      const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const balanced = Math.abs(totalDebit - totalCredit) <= 0.05;
      if (!balanced) unbalancedVoucherNos.push(vNo);
      vouchers.push({
        id: `vch-sap-${uid()}`,
        code: clientCode,
        fy: voucherFy,
        voucherNo: vNo,
        voucherType: 'Journal',
        voucherDate: vDate,
        narration: `[${batchTag}] ${narration}`,
        lines,
        totalDebit,
        totalCredit,
        status: balanced ? 'Approved' : 'Draft',
        createdBy: format,
        createdAt: new Date().toISOString(),
      });
    }
  });

  // SAP S/4HANA OData Atom feed flat properties (<feed><entry><content><m:properties> grouped by <AccountingDocument>)
  const flatSapGroups = new Map<string, SafeXmlNode[]>();
  collectNodesByTag(root, (t) => t === 'PROPERTIES').forEach((prop) => {
    if (seenSapNodes.has(prop)) return;
    const gl = getChildText(prop, ['GLACCOUNT', 'ACCOUNTCODE']);
    const amtVal = parseNumericAmount(
      getChildText(prop, ['AMOUNTINCOMPANYCODECURRENCY', 'AMOUNTINTRANSACTIONCURRENCY', 'AMOUNT', 'DEBIT', 'CREDIT'])
    );
    if (!gl || amtVal === 0) return;
    const docNo = getChildText(prop, ['ACCOUNTINGDOCUMENT', 'BELNR', 'JDTNUM']) || 'SAP-ODATA-01';
    flatSapGroups.set(docNo, [...(flatSapGroups.get(docNo) || []), prop]);
  });
  flatSapGroups.forEach((propsList, docNo) => {
    const first = propsList[0];
    const vDate = parseDateIso(getChildText(first, ['POSTINGDATE', 'REFERENCEDATE', 'DOCUMENTDATE']));
    const voucherFy = deriveIndianFyFromIsoDate(vDate) || fyDetected;
    const lines: VoucherLine[] = [];
    propsList.forEach((p) => {
      const gl = getChildText(p, ['GLACCOUNT', 'ACCOUNTCODE']);
      const glName = getChildText(p, ['GLACCOUNTNAME', 'GLACCOUNTLONGNAME']);
      const label = glName && !glName.startsWith(gl) ? `${gl} - ${glName}` : glName || gl;
      const dcCode = getChildText(p, ['DEBITCREDITCODE', 'DRCR']).toUpperCase();
      const rawAmt = parseNumericAmount(
        getChildText(p, ['AMOUNTINCOMPANYCODECURRENCY', 'AMOUNTINTRANSACTIONCURRENCY', 'AMOUNT'])
      );
      const amt = Math.abs(rawAmt);
      if (amt <= 0) return;
      const isDr =
        dcCode === 'S' || dcCode === 'D' || dcCode === 'DR'
          ? true
          : dcCode === 'H' || dcCode === 'C' || dcCode === 'CR'
          ? false
          : rawAmt >= 0;
      const ledger = ensureLedger(label);
      lines.push({ id: `ln-sap4-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: isDr ? 'Dr' : 'Cr', amount: amt });
    });
    if (lines.length >= 2) {
      const totalDebit = Number(lines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const totalCredit = Number(lines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0).toFixed(2));
      const balanced = Math.abs(totalDebit - totalCredit) <= 0.05;
      if (!balanced) unbalancedVoucherNos.push(docNo);
      vouchers.push({
        id: `vch-sap4-${uid()}`,
        code: clientCode,
        fy: voucherFy,
        voucherNo: docNo,
        voucherType: 'Journal',
        voucherDate: vDate,
        narration: `[${batchTag}] ${getChildText(first, ['DOCUMENTHEADERTEXT', 'MEMO']) || `SAP OData ${docNo}`}`,
        lines,
        totalDebit,
        totalCredit,
        status: balanced ? 'Approved' : 'Draft',
        createdBy: 'SAP S/4HANA XML',
        createdAt: new Date().toISOString(),
      });
    }
  });

  // 5. Parse Financial Statements XML sections (TrialBalance, ProfitAndLoss, BalanceSheet, CashFlow)
  let reportedTbDr = 0;
  let reportedTbCr = 0;
  let reportedPnlInc = 0;
  let reportedPnlExp = 0;
  let reportedBsAssets = 0;
  let reportedBsLiabEq = 0;
  let reportedCfNet = 0;

  // Helper to convert Financial Statement summary rows into balanced double-entry Journal lines
  // if no granular vouchers were present in the XML
  const syntheticPnlLines: VoucherLine[] = [];
  const syntheticBsLines: VoucherLine[] = [];
  const syntheticTbLines: VoucherLine[] = [];

  const getCustomTagMappedField = (node: SafeXmlNode): string | undefined => {
    for (const ch of node.children) {
      const mapped = customTagMappings[ch.tag] || customTagMappings[ch.tag.toUpperCase()];
      if (mapped) return ch.text;
    }
    return undefined;
  };

  // Trial Balance nodes
  collectNodesByTag(root, (t) => t === 'TRIALBALANCE').forEach((tbNode) => {
    tbNode.children.forEach((row) => {
      const name =
        extractTallyEntryName(row, ['LEDGERNAME', 'ACCOUNT', 'NAME', 'PARTICULARS']) ||
        row.attributes.NAME?.trim() ||
        getCustomTagMappedField(row);
      if (!name) return;
      const groupName = extractTallyEntryName(row, ['GROUP', 'PARENT', 'CATEGORY']);
      const explicitNatureRaw = getChildText(row, ['NATURE', 'ACCOUNTNATURE']);
      const nature = parseExplicitNature(explicitNatureRaw) || inferNatureFromText(`${groupName} ${explicitNatureRaw} ${name}`);
      const dr = Math.abs(parseNumericAmount(getChildText(row, ['DEBIT', 'DR', 'CLOSINGDR'])));
      const cr = Math.abs(parseNumericAmount(getChildText(row, ['CREDIT', 'CR', 'CLOSINGCR'])));
      reportedTbDr += dr;
      reportedTbCr += cr;
      const ledger = ensureLedger(name, nature, groupName);
      if (dr > 0) syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: dr });
      if (cr > 0) syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: cr });
    });
  });

  // Profit & Loss nodes
  collectNodesByTag(root, (t) => t === 'PROFITANDLOSS' || t === 'INCOMEANDEXPENDITURE').forEach((pnlNode) => {
    const items = collectNodesByTag(pnlNode, (t) => t === 'ITEM' || t === 'LINE' || t === 'ROW' || t === 'ACCOUNT' || t === 'ENTRY');
    items.forEach((row) => {
      const name =
        extractTallyEntryName(row, ['NAME', 'LEDGERNAME', 'PARTICULARS', 'HEAD']) ||
        row.attributes.NAME?.trim();
      if (!name) return;
      const explicitNature = parseExplicitNature(getChildText(row, ['TYPE', 'CATEGORY', 'NATURE']));
      const typeStr = `${getChildText(row, ['TYPE', 'CATEGORY', 'NATURE', 'GROUP'])} ${name}`.toLowerCase();
      const amt = Math.abs(parseNumericAmount(getChildText(row, ['AMOUNT', 'VALUE', 'CURRENTYEAR', 'CY'])));
      if (amt <= 0) return;
      const isIncome =
        explicitNature === 'Income' ||
        (explicitNature !== 'Expense' &&
          /\b(income|revenue|sales|receipt|receipts|otherincome)\b/i.test(typeStr) &&
          !/\b(expense|expenses|cost|purchase|purchases)\b/i.test(typeStr));
      const nature: AccountNature = isIncome ? 'Income' : 'Expense';
      const ledger = ensureLedger(name, nature, isIncome ? 'Revenue & Income' : 'Operating Expenses');
      if (isIncome) {
        reportedPnlInc += amt;
        syntheticPnlLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: amt });
      } else {
        reportedPnlExp += amt;
        syntheticPnlLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: amt });
      }
    });
  });

  // Balance Sheet nodes
  collectNodesByTag(root, (t) => t === 'BALANCESHEET').forEach((bsNode) => {
    const items = collectNodesByTag(bsNode, (t) => t === 'ITEM' || t === 'LINE' || t === 'ROW' || t === 'ACCOUNT' || t === 'ASSET' || t === 'LIABILITY');
    items.forEach((row) => {
      const name =
        extractTallyEntryName(row, ['NAME', 'LEDGERNAME', 'PARTICULARS', 'HEAD']) ||
        row.attributes.NAME?.trim();
      if (!name) return;
      const explicitNature = parseExplicitNature(getChildText(row, ['TYPE', 'CATEGORY', 'NATURE']));
      const cat = `${row.tag} ${getChildText(row, ['TYPE', 'CATEGORY', 'NATURE', 'GROUP'])} ${name}`.toLowerCase();
      const amt = Math.abs(parseNumericAmount(getChildText(row, ['AMOUNT', 'VALUE', 'CURRENTYEAR', 'CY'])));
      if (amt <= 0) return;
      const isLiabilityOrEq =
        explicitNature === 'Liability' ||
        explicitNature === 'Equity' ||
        (explicitNature !== 'Asset' &&
          (row.tag.toUpperCase() === 'LIABILITY' ||
            /\b(liability|liabilities|equity|capital|reserve|reserves|creditor|creditors|payable|payables|loan|loans|borrowing|borrowings|surplus)\b/i.test(cat)));
      const nature: AccountNature =
        explicitNature === 'Equity' || /\b(equity|capital|reserve|reserves|surplus)\b/i.test(cat)
          ? 'Equity'
          : isLiabilityOrEq
          ? 'Liability'
          : 'Asset';
      const ledger = ensureLedger(name, nature, isLiabilityOrEq ? 'Liabilities & Equity' : 'Assets');
      if (isLiabilityOrEq) {
        reportedBsLiabEq += amt;
        syntheticBsLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: amt });
      } else {
        reportedBsAssets += amt;
        syntheticBsLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: amt });
      }
    });
  });

  // Cash Flow nodes
  collectNodesByTag(root, (t) => t === 'CASHFLOW').forEach((cfNode) => {
    collectNodesByTag(cfNode, (t) => t === 'ITEM' || t === 'LINE' || t === 'ROW').forEach((row) => {
      const amt = parseNumericAmount(getChildText(row, ['AMOUNT', 'VALUE', 'NETCASH']));
      reportedCfNet += amt;
    });
  });

  // 5B. Tally Display Report XMLs (<DSPACCNAME><DSPDISPNAME> + sibling <DSPACCINFO>)
  // Tally exports Trial Balance, P&L, and Balance Sheet in Gateway > Export > XML using DSPACCNAME/DSPACCINFO!
  const walkTallyDisplayNodes = (parentNode: SafeXmlNode) => {
    const ch = parentNode.children || [];
    for (let i = 0; i < ch.length; i++) {
      const n = ch[i];
      const tagUp = n.tag.toUpperCase();
      if (tagUp === 'DSPACCNAME') {
        const dispName = getChildText(n, ['DSPDISPNAME', 'NAME']) || n.text.trim();
        const infoNode = ch[i + 1]?.tag.toUpperCase() === 'DSPACCINFO' ? ch[i + 1] : null;
        if (dispName && infoNode && !/^(grand total|total|difference in opening)/i.test(dispName)) {
          const drNode = collectNodesByTag(infoNode, (t) => t === 'DSPCLDRAMT' || t === 'DSPOPDRAMT')[0];
          const crNode = collectNodesByTag(infoNode, (t) => t === 'DSPCLCRAMT' || t === 'DSPOPCRAMT')[0];
          const drRaw = drNode
            ? parseNumericAmount(
                getChildText(drNode, ['DSPCLAMTA', 'DSPCLDRAMTA', 'DSPCLDRAMA', 'DSPOPAMTA', 'DSPOPDRAMTA']) ||
                  drNode.text
              )
            : 0;
          const crRaw = crNode
            ? parseNumericAmount(
                getChildText(crNode, ['DSPCLAMTA', 'DSPCLCRAMTA', 'DSPCLCRAMA', 'DSPOPAMTA', 'DSPOPCRAMTA']) ||
                  crNode.text
              )
            : 0;
          const plAmtNode = collectNodesByTag(infoNode, (t) => t === 'PLAMT' || t === 'PLSUBAMT')[0];
          const bsAmtNode = collectNodesByTag(infoNode, (t) => t === 'BSMAINAMT' || t === 'BSSUBAMT')[0];
          const plAmt = plAmtNode ? parseNumericAmount(plAmtNode.text) : 0;
          const bsAmt = bsAmtNode ? parseNumericAmount(bsAmtNode.text) : 0;

          let dr = drRaw < 0 ? Math.abs(drRaw) : Math.max(0, drRaw);
          let cr = Math.max(0, crRaw);
          if (dr === 0 && cr === 0) {
            const single = plAmt !== 0 ? plAmt : bsAmt;
            if (single < 0) dr = Math.abs(single);
            else if (single > 0) cr = single;
          }

          if (dr > 0 || cr > 0) {
            const nature = inferNatureFromText(dispName);
            const ledger = ensureLedger(
              dispName,
              nature,
              'Tally Report Accounts',
              dr > 0 ? dr : cr,
              dr >= cr ? 'Dr' : 'Cr'
            );
            reportedTbDr += dr;
            reportedTbCr += cr;
            if (dr > 0) {
              syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: dr });
            }
            if (cr > 0) {
              syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: cr });
            }
          }
        }
      } else if (tagUp === 'BSNAME' || tagUp === 'PLNAME') {
        const dispName = getChildText(n, ['DSPACCNAME', 'DSPDISPNAME', 'NAME']) || n.text.trim();
        const amtSibling = ch[i + 1];
        const amtTagUp = amtSibling?.tag.toUpperCase() || '';
        if (dispName && amtSibling && (amtTagUp.includes('BSAMT') || amtTagUp.includes('PLAMT'))) {
          const val = parseNumericAmount(
            getChildText(amtSibling, ['BSMAINAMT', 'BSSUBAMT', 'PLAMT', 'PLSUBAMT']) || amtSibling.text
          );
          if (val !== 0 && !/^(total|profit & loss|net profit)/i.test(dispName)) {
            const isCredit = val > 0;
            const nature =
              tagUp === 'PLNAME'
                ? isCredit
                  ? 'Income'
                  : 'Expense'
                : inferNatureFromText(dispName);
            const ledger = ensureLedger(dispName, nature, tagUp === 'PLNAME' ? 'P&L Report' : 'Balance Sheet Report');
            const absVal = Math.abs(val);
            if (isCredit) {
              reportedTbCr += absVal;
              syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: absVal });
            } else {
              reportedTbDr += absVal;
              syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: absVal });
            }
          }
        }
      }
      if (n.children.length > 0) walkTallyDisplayNodes(n);
    }
  };
  if (syntheticTbLines.length === 0 && syntheticBsLines.length === 0 && syntheticPnlLines.length === 0) {
    walkTallyDisplayNodes(root);
  }

  // 5C. Excel 2003 SpreadsheetML (<Workbook><Worksheet><Table><Row><Cell><Data>) exported as .xml
  if (isSpreadsheetMl && ledgers.length === 0 && vouchers.length === 0) {
    const tables = collectNodesByTag(root, (t) => t.replace(/^.*:/, '') === 'TABLE');
    const matrix: string[][] = [];
    tables.forEach((tbl) => {
      tbl.children
        .filter((r) => r.tag.replace(/^.*:/, '').toUpperCase() === 'ROW')
        .forEach((rowNode) => {
          const rowVals: string[] = [];
          rowNode.children
            .filter((c) => c.tag.replace(/^.*:/, '').toUpperCase() === 'CELL')
            .forEach((cellNode) => {
              const idxAttr = Number(cellNode.attributes['ss:Index'] || cellNode.attributes.Index || 0);
              while (idxAttr > 0 && rowVals.length < idxAttr - 1) rowVals.push('');
              const dataNode = cellNode.children.find((d) => d.tag.replace(/^.*:/, '').toUpperCase() === 'DATA');
              rowVals.push((dataNode?.text || cellNode.text || '').trim());
            });
          if (rowVals.some((v) => v !== '')) matrix.push(rowVals);
        });
    });

    const headerIdx = matrix.findIndex((r) =>
      r.some((c) => /\b(particulars|ledger|account|debit|credit|amount|closing)\b/i.test(c))
    );
    if (headerIdx >= 0) {
      const hdrs = matrix[headerIdx].map((h) => h.toLowerCase().trim());
      const nameCol = hdrs.findIndex((h) => /(particular|ledger|account|head|item)/.test(h));
      const drCol = hdrs.findIndex((h) => /(debit|\bdr\b|closing.*dr)/.test(h));
      const crCol = hdrs.findIndex((h) => /(credit|\bcr\b|closing.*cr)/.test(h));
      const balCol = hdrs.findIndex((h) => /(balance|amount|closing)/.test(h));
      const grpCol = hdrs.findIndex((h) => /(group|nature|category)/.test(h));

      matrix.slice(headerIdx + 1).forEach((row) => {
        const name = (row[nameCol >= 0 ? nameCol : 0] || '').trim();
        if (!name || /^(total|grand total|sub ?total)/i.test(name)) return;
        const grp = grpCol >= 0 ? row[grpCol] : '';
        let dr = drCol >= 0 ? Math.abs(parseNumericAmount(row[drCol])) : 0;
        let cr = crCol >= 0 ? Math.abs(parseNumericAmount(row[crCol])) : 0;
        if (dr === 0 && cr === 0 && balCol >= 0) {
          const single = parseNumericAmount(row[balCol]);
          if (single >= 0) dr = single;
          else cr = Math.abs(single);
        }
        if (dr > 0 || cr > 0) {
          const nature = inferNatureFromText(`${grp} ${name}`);
          const ledger = ensureLedger(
            name,
            nature,
            grp || 'Imported SpreadsheetML',
            dr > 0 ? dr : cr,
            dr >= cr ? 'Dr' : 'Cr'
          );
          reportedTbDr += dr;
          reportedTbCr += cr;
          if (dr > 0) syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Dr', amount: dr });
          if (cr > 0) syntheticTbLines.push({ id: `ln-${uid()}`, ledgerId: ledger.id, ledgerName: ledger.name, drCr: 'Cr', amount: cr });
        }
      });
    }
  }

  // Synthesize balanced vouchers from Trial Balance / Balance Sheet / P&L if vouchers are empty
  // so computeFinancialStatements() natively produces live TB, P&L & Balance Sheet!
  if (vouchers.length === 0) {
    if (syntheticTbLines.length >= 2) {
      const drSum = syntheticTbLines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
      const crSum = syntheticTbLines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
      if (Math.abs(drSum - crSum) > 0.05) {
        const diffAmt = Math.abs(drSum - crSum);
        const susp = ensureLedger('Suspense / Import Balancing A/c', 'Liability', 'Duties & Suspense');
        syntheticTbLines.push({
          id: `ln-${uid()}`,
          ledgerId: susp.id,
          ledgerName: susp.name,
          drCr: drSum > crSum ? 'Cr' : 'Dr',
          amount: Number(diffAmt.toFixed(2)),
        });
      }
      const finalDr = syntheticTbLines.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
      const finalCr = syntheticTbLines.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
      vouchers.push({
        id: `vch-xml-tb-${uid()}`,
        code: clientCode,
        fy: fyDetected,
        voucherNo: 'XML-TB-01',
        voucherType: 'Opening Balance',
        voucherDate: `${fyDetected.slice(0, 4)}-04-01`,
        narration: `[${batchTag}] Imported Trial Balance Summary`,
        lines: syntheticTbLines,
        totalDebit: Number(finalDr.toFixed(2)),
        totalCredit: Number(finalCr.toFixed(2)),
        status: 'Approved',
        createdBy: batchTag,
        createdAt: new Date().toISOString(),
      });
    } else if (syntheticPnlLines.length > 0 || syntheticBsLines.length > 0) {
      const combined = [...syntheticBsLines, ...syntheticPnlLines];
      const drSum = combined.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
      const crSum = combined.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
      if (Math.abs(drSum - crSum) > 0.05) {
        const diffAmt = Math.abs(drSum - crSum);
        const retained = ensureLedger('Reserves & Surplus (P&L Transfer)', 'Equity', 'Capital & Reserves');
        combined.push({
          id: `ln-${uid()}`,
          ledgerId: retained.id,
          ledgerName: retained.name,
          drCr: drSum > crSum ? 'Cr' : 'Dr',
          amount: Number(diffAmt.toFixed(2)),
        });
      }
      if (combined.length >= 2) {
        const finalDr = combined.filter((l) => l.drCr === 'Dr').reduce((s, l) => s + l.amount, 0);
        const finalCr = combined.filter((l) => l.drCr === 'Cr').reduce((s, l) => s + l.amount, 0);
        vouchers.push({
          id: `vch-xml-fs-${uid()}`,
          code: clientCode,
          fy: fyDetected,
          voucherNo: 'XML-FS-01',
          voucherType: 'Journal',
          voucherDate: `${fyDetected.slice(0, 4)}-03-31`.replace(/^(\d{4})/, (_, y) => String(Number(y) + 1)),
          narration: `[${batchTag}] Imported Financial Statements (P&L & Balance Sheet)`,
          lines: combined,
          totalDebit: Number(finalDr.toFixed(2)),
          totalCredit: Number(finalCr.toFixed(2)),
          status: 'Approved',
          createdBy: batchTag,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  // 6. Parse Fixed Assets & Depreciation schedules
  collectNodesByTag(root, (t) => t === 'FIXEDASSETS' || t === 'DEPRECIATION').forEach((faRoot) => {
    collectNodesByTag(faRoot, (t) => t === 'ASSET' || t === 'ITEM' || t === 'ROW').forEach((row) => {
      const assetName = getChildText(row, ['NAME', 'ASSETNAME', 'DESCRIPTION']);
      if (!assetName) return;
      const blockStr = getChildText(row, ['BLOCK', 'CATEGORY', 'GROUP']).toLowerCase();
      const blockCategory: FixedAssetItem['blockCategory'] = blockStr.includes('comp') || blockStr.includes('soft')
        ? 'Computers & Software (40%)'
        : blockStr.includes('build')
        ? 'Building (10%)'
        : blockStr.includes('furn')
        ? 'Furniture & Fittings (10%)'
        : blockStr.includes('veh')
        ? 'Vehicles (15%)'
        : blockStr.includes('intang')
        ? 'Intangibles (25%)'
        : 'Plant & Machinery (15%)';
      const defaultRate = blockCategory.includes('40%') ? 40 : blockCategory.includes('25%') ? 25 : blockCategory.includes('10%') ? 10 : 15;
      const openWdv = Math.abs(parseNumericAmount(getChildText(row, ['OPENINGWDV', 'OPENING', 'WDV'])));
      const additions = Math.abs(parseNumericAmount(getChildText(row, ['ADDITIONS', 'COST'])));
      const deletions = Math.abs(parseNumericAmount(getChildText(row, ['DELETIONS', 'DISPOSALS'])));
      const rate = Math.abs(parseNumericAmount(getChildText(row, ['RATE', 'DEPRATE']))) || defaultRate;
      fixedAssets.push({
        id: `fa-xml-${uid()}`,
        code: clientCode,
        fy: fyDetected,
        assetName,
        blockCategory,
        putToUseDate: parseDateIso(getChildText(row, ['PUTTOUSEDATE', 'DATE'])),
        openingWdvBooks: openWdv,
        openingWdvTax: openWdv,
        additions180Plus: additions,
        additionsUnder180: 0,
        deletions,
        bookDepRatePct: rate,
        taxDepRatePct: defaultRate,
        governingAct: Number(fyDetected.slice(0, 4)) >= 2026 ? 'ACT_2025' : 'ACT_1961',
        remarks: `Imported via ${batchTag}`,
      });
    });
  });

  // 7. Parse Inventory & Notes to Accounts
  collectNodesByTag(root, (t) => t === 'STOCKITEM' || t === 'INVENTORY').forEach((stNode) => {
    const items = stNode.tag.toUpperCase() === 'STOCKITEM' ? [stNode] : stNode.children;
    items.forEach((it) => {
      const name = it.attributes.NAME || getChildText(it, ['NAME', 'ITEMNAME']);
      const val = Math.abs(parseNumericAmount(getChildText(it, ['CLOSINGVALUE', 'VALUE', 'AMOUNT'])));
      const qty = parseNumericAmount(getChildText(it, ['CLOSINGQTY', 'QTY']));
      if (name) inventoryItems.push({ name, group: getChildText(it, ['PARENT', 'GROUP']), closingQty: qty, closingValue: val });
    });
  });

  collectNodesByTag(root, (t) => t === 'NOTESTOACCOUNTS').forEach((ntRoot) => {
    collectNodesByTag(ntRoot, (t) => t === 'NOTE' || t === 'ITEM').forEach((n, idx) => {
      const title = getChildText(n, ['TITLE', 'NAME']) || `Note ${idx + 1}`;
      const content = getChildText(n, ['CONTENT', 'TEXT', 'DESCRIPTION']) || n.text;
      if (content) notesToAccounts.push({ title, content });
    });
  });

  // 8. Scan unmapped / custom XML tags for user-assisted mapping
  const unmappedMap = new Map<string, XmlUnmappedField>();
  const scanUnmapped = (node: SafeXmlNode, pathPrefix: string) => {
    const currentPath = pathPrefix ? `${pathPrefix}.${node.tag}` : node.tag;
    if (!KNOWN_TAGS_UPPER.has(node.tag.toUpperCase()) && node.text) {
      const prev = unmappedMap.get(currentPath);
      unmappedMap.set(currentPath, {
        tagPath: currentPath,
        sampleValue: node.text.slice(0, 80),
        count: (prev?.count || 0) + 1,
        mappedTo: customTagMappings[node.tag] || customTagMappings[currentPath],
      });
    }
    node.children.forEach((c) => scanUnmapped(c, currentPath));
  };
  scanUnmapped(root, '');

  const tbBalanced = reportedTbDr === 0 && reportedTbCr === 0 ? true : Math.abs(reportedTbDr - reportedTbCr) <= 0.05;
  const bsBalanced = reportedBsAssets === 0 && reportedBsLiabEq === 0 ? true : Math.abs(reportedBsAssets - reportedBsLiabEq) <= 0.05;
  const warnings: string[] = [];
  if (unbalancedVoucherNos.length > 0) {
    warnings.push(`${unbalancedVoucherNos.length} voucher(s) out of Dr=Cr balance (${unbalancedVoucherNos.slice(0, 4).join(', ')}).`);
  }
  if (!tbBalanced) {
    warnings.push(`Reported Trial Balance mismatch: Dr ₹${reportedTbDr.toLocaleString('en-IN')} vs Cr ₹${reportedTbCr.toLocaleString('en-IN')}.`);
  }
  if (!bsBalanced) {
    warnings.push(`Reported Balance Sheet mismatch: Assets ₹${reportedBsAssets.toLocaleString('en-IN')} vs Liabilities+Equity ₹${reportedBsLiabEq.toLocaleString('en-IN')}.`);
  }

  return {
    format,
    companyName,
    fyDetected,
    groups,
    ledgers,
    costCentres,
    vouchers,
    fixedAssets,
    reportedTotals: {
      trialBalanceDr: reportedTbDr,
      trialBalanceCr: reportedTbCr,
      pnlIncome: reportedPnlInc,
      pnlExpense: reportedPnlExp,
      pnlNetProfit: Number((reportedPnlInc - reportedPnlExp).toFixed(2)),
      bsTotalAssets: reportedBsAssets,
      bsTotalLiabilitiesEquity: reportedBsLiabEq,
      cashFlowNet: reportedCfNet,
    },
    validation: {
      vouchersBalanced: unbalancedVoucherNos.length === 0,
      unbalancedVoucherNos,
      trialBalanceBalanced: tbBalanced,
      balanceSheetBalanced: bsBalanced,
      warnings,
    },
    unmappedTags: Array.from(unmappedMap.values()).slice(0, 60),
    notesToAccounts,
    inventoryItems,
    explicitGroupCount,
  };
}

/**
 * Exports structured Financial Statements XML (Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, COA & Fixed Assets).
 */
export function exportFinancialStatementsToXml(params: {
  companyName: string;
  clientCode: string;
  fy: string;
  act: 'ACT_1961' | 'ACT_2025';
  ledgers: LedgerAccount[];
  fixedAssets: FixedAssetItem[];
  financials: {
    trialBalance: Array<{
      ledgerName: string;
      groupName: string;
      nature: string;
      openingDr: number;
      openingCr: number;
      periodDr: number;
      periodCr: number;
      closingDr: number;
      closingCr: number;
    }>;
    totalIncome: number;
    totalExpense: number;
    netProfitLoss: number;
    totalAssets: number;
    totalLiabilitiesAndEquity: number;
    operatingCashFlow: number;
    investingCashFlow: number;
    financingCashFlow: number;
    netCashMovement: number;
  };
}): string {
  const { financials } = params;
  const tbRows = financials.trialBalance
    .map(
      (r) => `    <Row>
      <LedgerName>${escapeXml(r.ledgerName)}</LedgerName>
      <Group>${escapeXml(r.groupName)}</Group>
      <Nature>${escapeXml(r.nature)}</Nature>
      <OpeningDr>${r.openingDr.toFixed(2)}</OpeningDr>
      <OpeningCr>${r.openingCr.toFixed(2)}</OpeningCr>
      <PeriodDr>${r.periodDr.toFixed(2)}</PeriodDr>
      <PeriodCr>${r.periodCr.toFixed(2)}</PeriodCr>
      <ClosingDr>${r.closingDr.toFixed(2)}</ClosingDr>
      <ClosingCr>${r.closingCr.toFixed(2)}</ClosingCr>
    </Row>`
    )
    .join('\n');

  const pnlRows = financials.trialBalance
    .filter((r) => r.nature === 'Income' || r.nature === 'Expense')
    .map((r) => {
      const amt = r.nature === 'Income' ? r.closingCr - r.closingDr : r.closingDr - r.closingCr;
      return `    <Item>
      <Name>${escapeXml(r.ledgerName)}</Name>
      <Type>${escapeXml(r.nature)}</Type>
      <Amount>${amt.toFixed(2)}</Amount>
    </Item>`;
    })
    .join('\n');

  const bsRows = financials.trialBalance
    .filter((r) => r.nature === 'Asset' || r.nature === 'Liability' || r.nature === 'Equity')
    .map((r) => {
      const amt = r.nature === 'Asset' ? r.closingDr - r.closingCr : r.closingCr - r.closingDr;
      return `    <Item>
      <Name>${escapeXml(r.ledgerName)}</Name>
      <Nature>${escapeXml(r.nature)}</Nature>
      <Amount>${amt.toFixed(2)}</Amount>
    </Item>`;
    })
    .join('\n');

  const faRows = (params.fixedAssets || [])
    .map(
      (fa) => `    <Asset>
      <Name>${escapeXml(fa.assetName)}</Name>
      <Block>${escapeXml(fa.blockCategory)}</Block>
      <PutToUseDate>${escapeXml(fa.putToUseDate)}</PutToUseDate>
      <OpeningWdv>${fa.openingWdvBooks.toFixed(2)}</OpeningWdv>
      <Additions>${(fa.additions180Plus + fa.additionsUnder180).toFixed(2)}</Additions>
      <Deletions>${fa.deletions.toFixed(2)}</Deletions>
      <Rate>${fa.bookDepRatePct}</Rate>
    </Asset>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<FinancialStatements schema="ICAI-SchIII-FS-1.0" act="${escapeXml(params.act)}">
  <Company>
    <CompanyName>${escapeXml(params.companyName)}</CompanyName>
    <ClientCode>${escapeXml(params.clientCode)}</ClientCode>
    <FinancialYear>${escapeXml(params.fy)}</FinancialYear>
    <GeneratedAt>${new Date().toISOString()}</GeneratedAt>
  </Company>
  <TrialBalance>
${tbRows}
  </TrialBalance>
  <ProfitAndLoss totalIncome="${financials.totalIncome.toFixed(2)}" totalExpense="${financials.totalExpense.toFixed(2)}" netProfitLoss="${financials.netProfitLoss.toFixed(2)}">
${pnlRows}
  </ProfitAndLoss>
  <BalanceSheet totalAssets="${financials.totalAssets.toFixed(2)}" totalLiabilitiesEquity="${financials.totalLiabilitiesAndEquity.toFixed(2)}">
${bsRows}
  </BalanceSheet>
  <CashFlow>
    <Item><Name>Operating Cash Flow</Name><Amount>${financials.operatingCashFlow.toFixed(2)}</Amount></Item>
    <Item><Name>Investing Cash Flow</Name><Amount>${financials.investingCashFlow.toFixed(2)}</Amount></Item>
    <Item><Name>Financing Cash Flow</Name><Amount>${financials.financingCashFlow.toFixed(2)}</Amount></Item>
    <Item><Name>Net Cash Movement</Name><Amount>${financials.netCashMovement.toFixed(2)}</Amount></Item>
  </CashFlow>
  <FixedAssets>
${faRows}
  </FixedAssets>
</FinancialStatements>`;
}
