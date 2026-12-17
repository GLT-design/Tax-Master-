/**
 * Universal Multi-Format File Import, Validation, Reconciliation & Reversible Batch Commit Engine
 *
 * Supported Formats:
 * - CSV (.csv), Excel (.xls, .xlsx), JSON (.json), Safe XML (.xml), TXT / NSDL RPU / FVU (.txt)
 * - Word Documents (.docx via JSZip + Safe XML, .doc text extraction)
 * - ZIP Archives (.zip via JSZip with strict Zip-Slip path traversal blocking & executable skip)
 * - PDF & Images (.pdf, .jpg, .jpeg, .png, .webp, .tif, .tiff via Server-side Gemini AI OCR/Extraction)
 */

import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  AccountGroup,
  AccountingImportBatch,
  AccountingVoucher,
  AppState,
  AuditEngagementPaper,
  BankAccountRecord,
  BankStatementLine,
  ClientMaster,
  ComplianceDocument,
  Deductor,
  FilingRecord,
  FixedAssetItem,
  FvuProcessingRecord,
  Gst2bReconItem,
  GstJsonImportRecord,
  GstReturnRecord,
  ImportExportHistoryItem,
  ItImportedRecord,
  ItrFilingRecord,
  LedgerAccount,
  PayrollEmployeeRecord,
  ProformaEntryRecord,
  QuarterKey,
  SuiteId,
  TaxComputationRecord,
  TdsReconRecord,
  UniversalImportBatchRecord,
} from '../types';
import {
  decodeUploadedTextBuffer,
  FinancialXmlParsedReport,
  parseAccountingAndFinancialXml,
  parseSafeXmlDocument,
} from './xmlFinancialEngine';
import {
  buildFilingSyncFromFvuBatch,
  parseAndValidateNsdlTxt,
  parseGstJsonFile,
  parseIncomeTaxImportFile,
} from './parsers';
import {
  classifyBankNarrationSuggestion,
  extractZohoCompanyName,
  parseTrialBalanceRowsToAccounting,
  parseZohoBooksPayload,
} from './accountingEngine';
import { resolveOrAutoCreateClientForUpload } from './clientAutoProvision';
import { registerRecognizedUploadIntoState } from './documentRepositoryEngine';
import { clientToDeductor, deriveClientId, syncClientsAndDeductors } from './masterSync';
import { QK, ayOf, is2025Act, nextCode, okGstin, okPan, okTan, todayISO, tyOf, uid } from './tds';

export type UniversalDocCategory =
  | 'ITR_1961'
  | 'ITR_2025'
  | 'AIS_TIS_26AS'
  | 'GST_JSON_REGISTER'
  | 'TDS_RPU_FVU_CSV'
  | 'TALLY_XML'
  | 'FINANCIAL_STATEMENTS_XML'
  | 'BANK_STATEMENT'
  | 'AUDIT_WORKPAPER'
  | 'PAYROLL_DATA'
  | 'PROFORMA_SCHEDULE'
  | 'CLIENT_MASTER'
  | 'GENERIC_DOCUMENT';

export type DuplicatePolicy = 'skip' | 'overwrite' | 'keep_both';

export interface UniversalImportIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  field?: string;
  message: string;
  rowIndex?: number;
}

export interface UniversalColumnMapping {
  sourceColumn: string;
  targetField: string;
  sampleValue: string;
}

export interface UniversalImportRow {
  rowId: string;
  selected: boolean;
  isDuplicate: boolean;
  duplicateReason?: string;
  data: Record<string, any>;
}

export interface UniversalImportSession {
  sessionId: string;
  fileName: string;
  fileSizeBytes: number;
  sourceFormat: 'CSV' | 'Excel' | 'JSON' | 'XML' | 'TXT' | 'PDF' | 'Image' | 'DOCX' | 'ZIP';
  detectedDocType: UniversalDocCategory;
  targetSuite: SuiteId;
  applicableAct: '1961' | '2025';
  clientCode: string;
  fy: string;
  confidence: number;
  extractionMethod: 'Structured Parser' | 'Spreadsheet / CSV' | 'Safe XML Engine' | 'DOCX Archive' | 'ZIP Archive' | 'Gemini AI OCR';
  headers: string[];
  columnMappings: UniversalColumnMapping[];
  rows: UniversalImportRow[];
  unmappedData: Array<{ keyPath: string; valuePreview: string }>;
  xmlReport?: FinancialXmlParsedReport;
  customXmlMappings: Record<string, string>;
  validationIssues: UniversalImportIssue[];
  duplicatePolicy: DuplicatePolicy;
  rawTextPreview: string;
  rawText?: string;
  aiSummary?: string;
  aiUnavailableNotice?: string;
  gstParsed?: ReturnType<typeof parseGstJsonFile>;
  itParsed?: ReturnType<typeof parseIncomeTaxImportFile>;
  fvuParsed?: ReturnType<typeof parseAndValidateNsdlTxt>;
  archiveChildren?: Array<{ fileName: string; sizeBytes: number; status: 'parsed' | 'skipped' | 'rejected'; note: string }>;
}

export interface UniversalImportDestination {
  suiteId: Exclude<SuiteId, 'welcome'>;
  subTab: string;
  clientCode?: string;
  fy?: string;
  act: '1961' | '2025';
  quarter?: QuarterKey;
  form?: string;
  recordId?: string;
  label: string;
}

export interface UniversalCommitResult {
  nextState: AppState;
  batch: UniversalImportBatchRecord;
  destination: UniversalImportDestination;
  reconciliation: {
    totalRowsInFile: number;
    selectedRows: number;
    importedCount: number;
    skippedDuplicates: number;
    createdCollectionsSummary: string[];
  };
}

export const STANDARD_MAPPING_TARGETS: Array<{ value: string; label: string }> = [
  { value: '__unmapped__', label: 'Preserve in Unmapped Data' },
  { value: 'date', label: 'Transaction / Filing Date' },
  { value: 'voucherNo', label: 'Voucher / Invoice / Ref No' },
  { value: 'particulars', label: 'Particulars / Narration / Description' },
  { value: 'ledgerName', label: 'Ledger / Account / Party Name' },
  { value: 'debit', label: 'Debit Amount (₹)' },
  { value: 'credit', label: 'Credit Amount (₹)' },
  { value: 'amount', label: 'Total / Gross Amount (₹)' },
  { value: 'taxAmount', label: 'Tax / TDS / GST Amount (₹)' },
  { value: 'pan', label: 'PAN' },
  { value: 'tan', label: 'TAN' },
  { value: 'gstin', label: 'GSTIN' },
  { value: 'sectionCode', label: 'Section / Clause Code' },
  { value: 'clientName', label: 'Client / Entity / Assessee Name' },
  { value: 'fy', label: 'Financial / Tax Year' },
];

function detectFormatFromName(fileName: string): UniversalImportSession['sourceFormat'] {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (ext === 'csv') return 'CSV';
  if (ext === 'xls' || ext === 'xlsx') return 'Excel';
  if (ext === 'json') return 'JSON';
  if (ext === 'xml') return 'XML';
  if (ext === 'txt' || ext === 'fvu') return 'TXT';
  if (ext === 'pdf') return 'PDF';
  if (['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff', 'bmp'].includes(ext)) return 'Image';
  if (ext === 'docx' || ext === 'doc') return 'DOCX';
  if (ext === 'zip') return 'ZIP';
  return 'TXT';
}

function suiteFromDocType(docType: UniversalDocCategory): SuiteId {
  switch (docType) {
    case 'ITR_1961':
    case 'ITR_2025':
    case 'AIS_TIS_26AS':
      return 'incometax';
    case 'GST_JSON_REGISTER':
      return 'gst';
    case 'TDS_RPU_FVU_CSV':
      return 'tds';
    case 'TALLY_XML':
    case 'FINANCIAL_STATEMENTS_XML':
      return 'accounting';
    case 'BANK_STATEMENT':
      return 'banking';
    case 'AUDIT_WORKPAPER':
      return 'audit';
    case 'PAYROLL_DATA':
      return 'payroll';
    case 'PROFORMA_SCHEDULE':
      return 'proformas';
    case 'CLIENT_MASTER':
      return 'utilities';
    default:
      return 'utilities';
  }
}

function normalizeAiDocCategory(
  rawDocType?: string,
  rawTargetSuite?: string
): UniversalDocCategory | undefined {
  const d = String(rawDocType || '').toUpperCase();
  const s = String(rawTargetSuite || '').toLowerCase();
  if (/BANK/.test(d) || s === 'banking') return 'BANK_STATEMENT';
  if (/GSTR|GST|HSN|E-?INVOICE/.test(d) || s === 'gst') return 'GST_JSON_REGISTER';
  if (/26AS|AIS|TIS/.test(d)) return 'AIS_TIS_26AS';
  if (/ITR|INCOME TAX|FORM 16/.test(d) || s === 'incometax') return 'ITR_1961';
  if (/TDS|24Q|26Q|27Q|FVU|RPU/.test(d) || s === 'tds') return 'TDS_RPU_FVU_CSV';
  if (/TALLY/.test(d)) return 'TALLY_XML';
  if (/TRIAL BALANCE|PROFIT|BALANCE SHEET|LEDGER|VOUCHER|ACCOUNTING|INVOICE/.test(d) || s === 'accounting') {
    return 'FINANCIAL_STATEMENTS_XML';
  }
  if (/AUDIT|3CA|3CB|3CD/.test(d) || s === 'audit') return 'AUDIT_WORKPAPER';
  if (/PAYROLL|SALARY|EPF|ESIC/.test(d) || s === 'payroll') return 'PAYROLL_DATA';
  if (/PROFORMA/.test(d) || s === 'proformas') return 'PROFORMA_SCHEDULE';
  if (/CLIENT|PAN|KYC/.test(d)) return 'CLIENT_MASTER';
  return undefined;
}

function guessMappingTarget(header: string): string {
  const h = header.toLowerCase().replace(/[\s_.-]+/g, '');
  if (/^(date|txndate|valuedate|postingdate|voucherdate|docdate)/.test(h)) return 'date';
  if (/(voucherno|invoiceno|refno|chequeno|challanno|documentno)/.test(h)) return 'voucherNo';
  if (/(narration|particulars|description|remarks|memo)/.test(h)) return 'particulars';
  if (/(ledger|accountname|partyname|deductorname|employeename)/.test(h)) return 'ledgerName';
  if (/^(debit|dr|withdrawal|dramt)$/.test(h)) return 'debit';
  if (/^(credit|cr|deposit|cramt)$/.test(h)) return 'credit';
  if (/(grossamount|totalamount|amount|netpay|closingbalance|value)/.test(h)) return 'amount';
  if (/(tds|gst|taxamount|igst|cgst|sgst)/.test(h)) return 'taxAmount';
  if (/^pan/.test(h)) return 'pan';
  if (/^tan/.test(h)) return 'tan';
  if (/^gstin/.test(h)) return 'gstin';
  if (/(section|clause)/.test(h)) return 'sectionCode';
  if (/(clientname|assessee|entityname|companyname|fullname)/.test(h)) return 'clientName';
  if (/^(fy|financialyear|taxyear|ay)$/.test(h)) return 'fy';
  return '__unmapped__';
}

function flattenUnmappedJson(obj: any, prefix = '', out: Array<{ keyPath: string; valuePreview: string }> = []): Array<{ keyPath: string; valuePreview: string }> {
  if (!obj || typeof obj !== 'object' || out.length >= 60) return out;
  Object.keys(obj).forEach((k) => {
    if (out.length >= 60) return;
    const path = prefix ? `${prefix}.${k}` : k;
    const val = obj[k];
    if (val === null || val === undefined) return;
    if (Array.isArray(val)) {
      out.push({ keyPath: path, valuePreview: `Array(${val.length})` });
    } else if (typeof val === 'object') {
      flattenUnmappedJson(val, path, out);
    } else {
      out.push({ keyPath: path, valuePreview: String(val).slice(0, 90) });
    }
  });
  return out;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof btoa === 'function') return btoa(binary);
  return Buffer.from(bytes).toString('base64');
}

function decodeUtf8(buf: ArrayBuffer): string {
  return decodeUploadedTextBuffer(buf);
}

function isZipSlipPath(entryName: string): boolean {
  const norm = entryName.replace(/\\/g, '/');
  return norm.startsWith('/') || norm.includes('../') || norm === '..' || /^[A-Za-z]:/.test(norm);
}

function extractReadableTextFromPdfBuffer(buf: ArrayBuffer): string {
  // Extracts readable ASCII strings/parenthesized PDF text objects cleanly as a fallback when no AI key is set
  const raw = decodeUtf8(buf);
  const parenMatches = raw.match(/\(([^()]{3,120})\)/g) || [];
  const extracted = parenMatches
    .map((m) => m.slice(1, -1).replace(/\\[nrtbf()\\]/g, ' '))
    .filter((s) => /[A-Za-z0-9]{2,}/.test(s) && !/^PDF-/.test(s))
    .slice(0, 120)
    .join(' ');
  return extracted.trim();
}

function hasAnyKeyDeep(obj: any, keys: Set<string>, maxDepth = 4): boolean {
  if (!obj || typeof obj !== 'object' || maxDepth < 0) return false;
  if (Array.isArray(obj)) {
    return obj.slice(0, 8).some((item) => hasAnyKeyDeep(item, keys, maxDepth - 1));
  }
  for (const k of Object.keys(obj)) {
    if (keys.has(k.toLowerCase())) return true;
    const v = obj[k];
    if (v && typeof v === 'object' && hasAnyKeyDeep(v, keys, maxDepth - 1)) return true;
  }
  return false;
}

function buildFvuRecordFromTdsRows(
  rows: Record<string, any>[],
  fileName: string,
  fy: string,
  yearMode: 'fy' | 'ty',
  topMeta?: any
): ReturnType<typeof parseAndValidateNsdlTxt> | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const normalizedLines = rows.map((r) => {
    const pick = (...names: string[]) => {
      for (const n of names) {
        if (r[n] !== undefined && r[n] !== null && r[n] !== '') return r[n];
        const hit = Object.keys(r).find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === n.toLowerCase());
        if (hit && r[hit] !== undefined && r[hit] !== null && r[hit] !== '') return r[hit];
      }
      return '';
    };
    return {
      TAN: String(pick('tan', 'deductortan') || topMeta?.tan || topMeta?.TAN || '').toUpperCase(),
      PAN: String(pick('pan', 'deducteepan', 'panno') || '').toUpperCase(),
      Name: String(pick('name', 'deducteename', 'partyname', 'ledgername', 'particulars') || ''),
      Section: String(pick('section', 'sectioncode', 'seccode', 'clause') || ''),
      ChallanNo: String(pick('challanno', 'challan', 'chno', 'voucherno', 'challansrno') || ''),
      BSR: String(pick('bsrcode', 'bsr') || ''),
      DepositDate: String(pick('depositdate', 'challandate', 'date') || ''),
      PaymentDate: String(pick('paymentdate', 'creditdate', 'date') || ''),
      AmountPaid: String(pick('amountpaid', 'grossamount', 'amount', 'debit', 'credit') || '0'),
      TDS: String(pick('tdsamount', 'tdsdeducted', 'tds', 'totaltaxdeposited', 'taxamount') || '0'),
      FormType: String(pick('formtype', 'form') || topMeta?.form || topMeta?.formType || ''),
      Quarter: String(pick('quarter', 'qtr') || topMeta?.quarter || ''),
      FY: String(pick('fy', 'financialyear', 'taxyear') || topMeta?.fy || fy),
    };
  });
  const cols = Object.keys(normalizedLines[0]);
  const csvEscape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = [
    cols.join(','),
    ...normalizedLines.map((row) => cols.map((c) => csvEscape(String((row as any)[c] ?? ''))).join(',')),
  ].join('\n');
  const parsed = parseAndValidateNsdlTxt(csv, fileName, fy, yearMode);
  return parsed.challanCount > 0 || parsed.deducteeCount > 0 ? parsed : undefined;
}

export function autoIdentifyDocumentCategory(params: {
  fileName: string;
  textSample: string;
  suiteHint?: SuiteId;
  parsedJson?: any;
}): { docType: UniversalDocCategory; confidence: number; act: '1961' | '2025' } {
  const name = params.fileName.toLowerCase();
  const fullText = params.textSample || '';
  const text = fullText.slice(0, 24000);
  const lowerText = text.toLowerCase();
  const pj = params.parsedJson;

  const act2025Detected =
    /act[_\s-]?2025|income[- ]tax act,?\s*2025|rules,?\s*2026|clause\s*39[0-9]|tax\s*year\s*2026/i.test(text) ||
    /2025[_-]?act|2026-27/i.test(name) ||
    (pj &&
      (pj?.GoverningFramework?.ActCode === 'ACT_2025' ||
        /2026-27|2027-28|2025/.test(String(pj?.TaxYear || pj?.taxYear || pj?.schema || ''))));
  const act: '1961' | '2025' = act2025Detected ? '2025' : '1961';

  if (/<ENVELOPE[\s>]|<TALLYMESSAGE[\s>]|<ALLLEDGERENTRIES\.LIST>|<LEDGERENTRIES\.LIST>|<DSPACCNAME>|<DSPDISPNAME>|<BSNAME>|<PLNAME>/i.test(text)) {
    return { docType: 'TALLY_XML', confidence: 0.98, act };
  }
  if (
    /<(FinancialStatements|TrialBalance|ProfitAndLoss|BalanceSheet|CashFlow|Workbook)\b/i.test(text) ||
    /<(Journals|ZohoBooks|Journal|Invoices|Bills|ChartOfAccounts)\b/i.test(text) && /<(journal_number|line_items|account_name|debit_or_credit|invoice_number|bill_number)>/i.test(text) ||
    /<(?:[\w.-]+:)?(BOM|JournalEntries|JournalEntry|feed)\b/i.test(text) && /<(?:[\w.-]+:)?(AccountCode|GLAccount|DebitCreditCode|JournalEntries_Lines|AmountInTransactionCurrency|AccountingDocument)\b/i.test(text)
  ) {
    return { docType: 'FINANCIAL_STATEMENTS_XML', confidence: 0.97, act };
  }
  if (
    /(^|\n)\s*(\d+[\^|])?(FH|BH|CD|DD)[\^|]/i.test(text) ||
    /\.fvu$/i.test(name) ||
    /(deducteepan|deducteename|challanno|bsrcode|tdsamount|tdsdeducted|24q|26q|27q|27eq|parsedchallans|parseddeductees)/i.test(
      lowerText
    ) ||
    /(rpu|fvu|24q|26q|27q|27eq|tds_deductee)/i.test(name) ||
    (pj &&
      hasAnyKeyDeep(
        pj,
        new Set(['parsedchallans', 'parseddeductees', 'challans', 'deductees', 'bsrcode', 'challanno', 'deducteepan'])
      ))
  ) {
    return { docType: 'TDS_RPU_FVU_CSV', confidence: 0.96, act };
  }
  if (
    /(gstr1|gstr2a|gstr2b|gstr3b|gstr9|sup_details|itc_elg|tx_pmt|docdata|"b2b"\s*:|"b2cl"\s*:|"b2cs"\s*:|"cdnr"\s*:|"ret_period"\s*:|"rtnprd"\s*:)/i.test(
      lowerText
    ) ||
    /gstr/i.test(name) ||
    (pj &&
      hasAnyKeyDeep(
        pj,
        new Set(['b2b', 'b2cl', 'b2cs', 'cdnr', 'cdnur', 'sup_details', 'itc_elg', 'tx_pmt', 'docdata', 'ret_period', 'rtnprd'])
      ))
  ) {
    return { docType: 'GST_JSON_REGISTER', confidence: 0.95, act };
  }
  if (
    /(itr-?[1-7u]|parta_gen|partb_ti|partb_tti|personalinfo|creationinfo|form_itr|schedule ?s|scheduletds|itr1_incomedeductions|115bac|prefill|sftdetails|tdstcsdetails|aiscategories|form26as|taxcreditstatement|\bais\b|\btis\b|26as)/i.test(
      lowerText
    ) ||
    /itr|26as|ais|tis/i.test(name) ||
    (pj &&
      hasAnyKeyDeep(
        pj,
        new Set([
          'itr',
          'personalinfo',
          'parta_gen1',
          'partb_ti',
          'partb_tti',
          'itr1_incomedeductions',
          'schedules',
          'scheduletds1',
          'scheduletds2',
          'sftdetails',
          'tdstcsdetails',
          'aiscategories',
          'informationcategories',
          'prefill',
        ])
      ))
  ) {
    if (
      /(sftdetails|tdstcsdetails|aiscategories|informationcategories|form26as|taxcreditstatement|\bais\b|\btis\b|26as)/i.test(
        lowerText
      ) ||
      /(26as|ais|tis)/i.test(name)
    ) {
      return { docType: 'AIS_TIS_26AS', confidence: 0.94, act };
    }
    return { docType: act === '2025' ? 'ITR_2025' : 'ITR_1961', confidence: 0.95, act };
  }
  if (/(balance|withdrawal|deposit|ifsc|opening balance|closing balance|neft|imps|rtgs|upi)/i.test(lowerText) || /bank|stmt|statement/i.test(name)) {
    return { docType: 'BANK_STATEMENT', confidence: 0.88, act };
  }
  if (/(empcode|basic|hra|epf|esi|salary|payroll)/i.test(lowerText) || /payroll|salary/i.test(name)) {
    return { docType: 'PAYROLL_DATA', confidence: 0.87, act };
  }
  if (/(audit|workpaper|sa\s*3\d\d|materiality|3cd)/i.test(lowerText) || /audit|3cd|workpaper/i.test(name)) {
    return { docType: 'AUDIT_WORKPAPER', confidence: 0.85, act };
  }
  if (/(proforma|schedule iii|balance sheet|profit & loss|notes to accounts)/i.test(lowerText) || /proforma|schedule/i.test(name)) {
    return { docType: 'PROFORMA_SCHEDULE', confidence: 0.82, act };
  }
  if (/(clientcode|gstin|pan|constitution)/i.test(lowerText) && /client/i.test(name)) {
    return { docType: 'CLIENT_MASTER', confidence: 0.84, act };
  }

  // Fallback using user's active suite hint when generic tabular or doc
  if (params.suiteHint === 'banking') return { docType: 'BANK_STATEMENT', confidence: 0.72, act };
  if (params.suiteHint === 'accounting') return { docType: 'FINANCIAL_STATEMENTS_XML', confidence: 0.7, act };
  if (params.suiteHint === 'gst') return { docType: 'GST_JSON_REGISTER', confidence: 0.7, act };
  if (params.suiteHint === 'tds') return { docType: 'TDS_RPU_FVU_CSV', confidence: 0.7, act };
  if (params.suiteHint === 'payroll') return { docType: 'PAYROLL_DATA', confidence: 0.7, act };
  if (params.suiteHint === 'audit') return { docType: 'AUDIT_WORKPAPER', confidence: 0.7, act };
  if (params.suiteHint === 'proformas') return { docType: 'PROFORMA_SCHEDULE', confidence: 0.7, act };
  if (params.suiteHint === 'incometax') return { docType: act === '2025' ? 'ITR_2025' : 'ITR_1961', confidence: 0.7, act };

  return { docType: 'GENERIC_DOCUMENT', confidence: 0.65, act };
}

export function validateSessionRowsAndCompliance(
  session: UniversalImportSession,
  state: AppState
): UniversalImportSession {
  const issues: UniversalImportIssue[] = [];
  const existingClients = state.clients || [];
  const existingBankLines = state.bankStatementLines || [];
  const existingVouchers = state.accountingVouchers || [];

  // Re-evaluate row mappings and duplicates
  const colToTarget = new Map(session.columnMappings.map((c) => [c.sourceColumn, c.targetField]));

  let dupCount = 0;
  const updatedRows = session.rows.map((r, idx) => {
    const mapped: Record<string, any> = { ...r.data };
    session.columnMappings.forEach((cm) => {
      if (cm.targetField !== '__unmapped__' && r.data[cm.sourceColumn] !== undefined) {
        mapped[cm.targetField] = r.data[cm.sourceColumn];
      }
    });

    const panVal = String(mapped.pan || '').toUpperCase().trim();
    if (panVal && !okPan(panVal)) {
      issues.push({
        id: uid(),
        severity: 'warning',
        field: 'pan',
        rowIndex: idx + 1,
        message: `Row ${idx + 1}: PAN "${panVal}" does not match 10-char PAN pattern.`,
      });
    }
    const tanVal = String(mapped.tan || '').toUpperCase().trim();
    if (tanVal && !okTan(tanVal)) {
      issues.push({
        id: uid(),
        severity: 'warning',
        field: 'tan',
        rowIndex: idx + 1,
        message: `Row ${idx + 1}: TAN "${tanVal}" does not match 10-char TAN pattern.`,
      });
    }
    const gstinVal = String(mapped.gstin || '').toUpperCase().trim();
    if (gstinVal && !okGstin(gstinVal)) {
      issues.push({
        id: uid(),
        severity: 'warning',
        field: 'gstin',
        rowIndex: idx + 1,
        message: `Row ${idx + 1}: GSTIN "${gstinVal}" is not a valid 15-char GSTIN.`,
      });
    }

    const rowFy = String(mapped.fy || '').trim();
    if (rowFy && rowFy !== session.fy && !rowFy.includes(session.fy.slice(0, 4))) {
      issues.push({
        id: uid(),
        severity: 'warning',
        field: 'fy',
        rowIndex: idx + 1,
        message: `Row ${idx + 1}: FY/TY "${rowFy}" differs from active session FY ${session.fy}.`,
      });
    }

    // Duplicate check
    let isDuplicate = false;
    let duplicateReason = '';
    if (session.targetSuite === 'banking') {
      const amt = Number(mapped.debit || mapped.credit || mapped.amount || 0);
      const dt = String(mapped.date || '').slice(0, 10);
      const part = String(mapped.particulars || mapped.narration || '').trim().toLowerCase();
      if (
        amt > 0 &&
        existingBankLines.some(
          (b) =>
            b.code === session.clientCode &&
            b.txnDate === dt &&
            Math.abs((b.debit || b.credit) - amt) < 0.01 &&
            b.narration.trim().toLowerCase() === part
        )
      ) {
        isDuplicate = true;
        duplicateReason = 'Matches existing Bank Statement line';
      }
    } else if (session.targetSuite === 'accounting') {
      const vNo = String(mapped.voucherNo || mapped.VoucherNo || '').trim();
      if (vNo && existingVouchers.some((v) => v.code === session.clientCode && v.fy === session.fy && v.voucherNo === vNo)) {
        isDuplicate = true;
        duplicateReason = `Voucher ${vNo} already exists`;
      }
    } else if (session.targetSuite === 'utilities' && panVal) {
      if (existingClients.some((c) => c.pan.toUpperCase() === panVal)) {
        isDuplicate = true;
        duplicateReason = `PAN ${panVal} already exists in Client Master`;
      }
    }

    if (isDuplicate) dupCount++;
    return {
      ...r,
      data: mapped,
      isDuplicate,
      duplicateReason,
      selected: session.duplicatePolicy === 'skip' && isDuplicate ? false : r.selected,
    };
  });

  if (session.xmlReport) {
    session.xmlReport.validation.warnings.forEach((w) => {
      issues.push({ id: uid(), severity: 'warning', field: 'XML Validation', message: w });
    });
  }

  if (dupCount > 0) {
    issues.push({
      id: uid(),
      severity: 'info',
      message: `${dupCount} duplicate record(s) flagged against existing Client/Ledger/Statement records (Policy: ${session.duplicatePolicy}).`,
    });
  }

  // Unused map reference check avoided
  void colToTarget;

  return {
    ...session,
    rows: updatedRows,
    validationIssues: issues.slice(0, 80),
  };
}

/**
 * Extracts and builds an interactive UniversalImportSession from any uploaded File or raw bytes.
 */
export async function analyzeUploadedFileUniversal(params: {
  fileName: string;
  buffer: ArrayBuffer;
  mimeType?: string;
  state: AppState;
  suiteHint?: SuiteId;
  clientCode: string;
  fy: string;
  aiExtractFn?: (payload: {
    fileName: string;
    mimeType: string;
    base64Data?: string;
    textContent?: string;
    suiteHint?: string;
  }) => Promise<any>;
}): Promise<UniversalImportSession> {
  const { fileName, buffer, state, clientCode, fy, suiteHint } = params;
  const sourceFormat = detectFormatFromName(fileName);
  const sessionId = `imp-${uid()}`;
  const fileSizeBytes = buffer.byteLength;

  if (fileSizeBytes === 0) {
    throw new Error(`Uploaded file "${fileName}" is empty (0 bytes).`);
  }

  let rawTextPreview = '';
  let rawTextStored: string | undefined;
  let headers: string[] = [];
  let rawRows: Record<string, any>[] = [];
  let unmappedData: Array<{ keyPath: string; valuePreview: string }> = [];
  let xmlReport: FinancialXmlParsedReport | undefined;
  let gstParsed: ReturnType<typeof parseGstJsonFile> | undefined;
  let itParsed: ReturnType<typeof parseIncomeTaxImportFile> | undefined;
  let fvuParsed: ReturnType<typeof parseAndValidateNsdlTxt> | undefined;
  let extractionMethod: UniversalImportSession['extractionMethod'] = 'Structured Parser';
  let archiveChildren: UniversalImportSession['archiveChildren'];
  let aiSummary: string | undefined;
  let aiUnavailableNotice: string | undefined;
  let detectedOverride: UniversalDocCategory | undefined;
  let actOverride: '1961' | '2025' | undefined;
  let parsedJsonForDetect: any;

  if (sourceFormat === 'XML') {
    const xmlText = decodeUtf8(buffer);
    rawTextPreview = xmlText.slice(0, 1500);
    rawTextStored = xmlText.length <= 2_500_000 ? xmlText : undefined;
    extractionMethod = 'Safe XML Engine';
    if (
      /<(ITR|ITR[1-7U]|Form_ITR[1-7U]|PersonalInfo|PartB_TI|ScheduleTDS|Form26AS|TaxCreditStatement|AIS|TIS|DeductorDetails)/i.test(
        xmlText
      )
    ) {
      const itKind = /<(Form26AS|TaxCreditStatement|DeductorDetails)/i.test(xmlText)
        ? 'Form26AS'
        : /<AIS/i.test(xmlText)
        ? 'AIS'
        : /<TIS/i.test(xmlText)
        ? 'TIS'
        : 'PrefilledITR';
      itParsed = parseIncomeTaxImportFile(xmlText, fileName, itKind, clientCode, fy);
      const isAct25 =
        /act[_\s-]?2025|2026-27|2027-28|taxyear/i.test(xmlText) ||
        is2025Act(itParsed.resolvedFy || fy, state.ui?.yearMode || 'fy');
      detectedOverride = itKind === 'PrefilledITR' ? (isAct25 ? 'ITR_2025' : 'ITR_1961') : 'AIS_TIS_26AS';
      actOverride = isAct25 ? '2025' : '1961';
      headers = ['assesseeName', 'pan', 'itrForm', 'fy', 'grossTotalIncome', 'tdsCredits', 'netPayable'];
      rawRows = [
        {
          assesseeName: itParsed.importLog.parsedDetails?.personalInfo?.assesseeName || itParsed.clientProfile?.name || clientCode,
          pan: itParsed.importLog.pan,
          itrForm: itParsed.itrRecord?.itrForm || (itKind === 'PrefilledITR' ? 'ITR-1' : itKind),
          fy: itParsed.resolvedFy,
          grossTotalIncome: itParsed.importLog.parsedDetails?.incomeBreakdown?.grossTotalIncome || 0,
          tdsCredits: itParsed.importLog.parsedDetails?.taxSummary?.tdsAndAdvanceTax || 0,
          netPayable: itParsed.importLog.parsedDetails?.taxSummary?.netPayableOrRefund || 0,
        },
      ];
      unmappedData = itParsed.importLog.unmappedData.map((u) => ({
        keyPath: u.keyPath,
        valuePreview: u.valuePreview,
      }));
    } else {
      const candidateXmlReport = parseAccountingAndFinancialXml(xmlText, {
        clientCode,
        fy,
        batchTag: `Universal XML (${fileName})`,
      });
      const isExplicitAccountingXml =
        candidateXmlReport.vouchers.length > 0 ||
        candidateXmlReport.ledgers.length > 0 ||
        candidateXmlReport.fixedAssets.length > 0 ||
        candidateXmlReport.groups.length > 0 ||
        /<(ENVELOPE|TALLYMESSAGE|FinancialStatements|TrialBalance|ProfitAndLoss|BalanceSheet|CashFlow|Workbook|DSPACCNAME|BSNAME|PLNAME)\b/i.test(xmlText);

      if (isExplicitAccountingXml) {
        xmlReport = candidateXmlReport;
        detectedOverride = xmlReport.format === 'TallyPrime XML' ? 'TALLY_XML' : 'FINANCIAL_STATEMENTS_XML';
        unmappedData = xmlReport.unmappedTags.map((u) => ({
          keyPath: u.tagPath,
          valuePreview: `${u.sampleValue} (${u.count}x)`,
        }));

        if (xmlReport.vouchers.length > 0) {
          headers = ['voucherNo', 'date', 'voucherType', 'particulars', 'debit', 'credit', 'fy'];
          rawRows = xmlReport.vouchers.map((v) => ({
            voucherNo: v.voucherNo,
            date: v.voucherDate,
            voucherType: v.voucherType,
            particulars: v.narration,
            debit: v.totalDebit,
            credit: v.totalCredit,
            fy: v.fy,
            __voucher: v,
          }));
        } else if (xmlReport.ledgers.length > 0) {
          headers = ['ledgerName', 'nature', 'openingBalance', 'openingType'];
          rawRows = xmlReport.ledgers.map((l) => ({
            ledgerName: l.name,
            nature: l.nature,
            openingBalance: l.openingBalance,
            openingType: l.openingType,
          }));
        }
      } else {
        // Generic / domain XML fallback: flatten repeating child elements into structured rows
        const root = parseSafeXmlDocument(xmlText);
        const topNode = root.children[0] || root;
        const repeatingChildren = topNode.children.filter((c) => c.children.length > 0);
        const xmlRows: Record<string, any>[] = [];
        repeatingChildren.slice(0, 500).forEach((node) => {
          const obj: Record<string, any> = {};
          Object.entries(node.attributes || {}).forEach(([k, v]) => {
            obj[k] = v;
          });
          node.children.forEach((leaf) => {
            const key = leaf.tag.replace(/^.*:/, '');
            if (leaf.text) obj[key] = leaf.text;
          });
          if (Object.keys(obj).length > 0) xmlRows.push(obj);
        });
        rawRows = xmlRows.length > 0 ? xmlRows : [{ rootTag: topNode.tag, particulars: xmlText.slice(0, 400) }];
        headers = Array.from(new Set(rawRows.flatMap((r) => Object.keys(r)))).slice(0, 20);
        unmappedData = candidateXmlReport.unmappedTags.map((u) => ({
          keyPath: u.tagPath,
          valuePreview: `${u.sampleValue} (${u.count}x)`,
        }));

        const idXml = autoIdentifyDocumentCategory({ fileName, textSample: xmlText, suiteHint });
        if (idXml.docType === 'TDS_RPU_FVU_CSV') {
          const initialYearMode = parseInt(fy, 10) >= 2026 ? 'ty' : state.ui?.yearMode || 'fy';
          fvuParsed = buildFvuRecordFromTdsRows(rawRows, fileName, fy, initialYearMode);
          if (fvuParsed) detectedOverride = 'TDS_RPU_FVU_CSV';
        }
      }
    }
  } else if (sourceFormat === 'JSON') {
    const text = decodeUtf8(buffer);
    rawTextPreview = text.slice(0, 1500);
    rawTextStored = text.length <= 2_500_000 ? text : undefined;
    let parsedJson: any;
    try {
      parsedJson = JSON.parse(text);
    } catch (e: any) {
      throw new Error(`Malformed JSON file "${fileName}": ${e.message}`);
    }
    parsedJsonForDetect = parsedJson;

    const idRes = autoIdentifyDocumentCategory({ fileName, textSample: text, suiteHint, parsedJson });
    if (idRes.docType === 'GST_JSON_REGISTER') {
      gstParsed = parseGstJsonFile(text, fileName, clientCode, fy);
      detectedOverride = 'GST_JSON_REGISTER';
      headers = ['returnType', 'period', 'gstin', 'taxableValue', 'igst', 'cgst', 'sgst', 'status'];
      rawRows = [
        ...gstParsed.gstReturnsToAdd.map((r) => ({
          returnType: r.returnType,
          period: r.period,
          gstin: r.gstin,
          taxableValue: r.taxableValue,
          igst: r.outputTax,
          cgst: r.itcClaimed,
          sgst: r.cashPaid,
          status: r.status,
        })),
        ...gstParsed.gstReconToAdd.map((r) => ({
          returnType: 'GSTR-2B Invoice',
          period: r.period,
          gstin: r.supplierGstin,
          voucherNo: r.invoiceNo,
          ledgerName: r.supplierName,
          taxableValue: r.booksItc,
          igst: r.gstr2bItc,
          status: r.status,
        })),
      ];
      unmappedData = (gstParsed.importRecord.unmappedFields || []).map((u) => ({
        keyPath: u.path,
        valuePreview: u.valueSummary,
      }));
    } else if (idRes.docType === 'ITR_1961' || idRes.docType === 'ITR_2025' || idRes.docType === 'AIS_TIS_26AS') {
      const kind =
        idRes.docType === 'AIS_TIS_26AS'
          ? /26as/i.test(fileName + text)
            ? 'Form26AS'
            : /tis/i.test(fileName + text)
            ? 'TIS'
            : 'AIS'
          : 'PrefilledITR';
      itParsed = parseIncomeTaxImportFile(text, fileName, kind, clientCode, fy);
      detectedOverride = idRes.docType;
      actOverride =
        parsedJson?.GoverningFramework?.ActCode === 'ACT_2025' ||
        idRes.docType === 'ITR_2025' ||
        is2025Act(itParsed.resolvedFy || fy, state.ui?.yearMode || 'fy')
          ? '2025'
          : '1961';
      headers = ['assesseeName', 'pan', 'itrForm', 'fy', 'grossTotalIncome', 'tdsCredits', 'netPayable'];
      rawRows = [
        {
          assesseeName: itParsed.importLog.parsedDetails?.personalInfo?.assesseeName || itParsed.clientProfile?.name || clientCode,
          pan: itParsed.importLog.pan,
          itrForm: itParsed.itrRecord?.itrForm || 'ITR-1',
          fy: itParsed.resolvedFy,
          grossTotalIncome: itParsed.importLog.parsedDetails?.incomeBreakdown?.grossTotalIncome || 0,
          tdsCredits: itParsed.importLog.parsedDetails?.taxSummary?.tdsAndAdvanceTax || 0,
          netPayable: itParsed.importLog.parsedDetails?.taxSummary?.netPayableOrRefund || 0,
        },
      ];
      unmappedData = itParsed.importLog.unmappedData.map((u) => ({
        keyPath: u.keyPath,
        valuePreview: u.valuePreview,
      }));
    } else if (idRes.docType === 'TDS_RPU_FVU_CSV') {
      const tdsRowsCandidate: Record<string, any>[] = Array.isArray(parsedJson)
        ? parsedJson
        : Array.isArray(parsedJson?.parsedDeductees)
        ? parsedJson.parsedDeductees
        : Array.isArray(parsedJson?.deductees)
        ? parsedJson.deductees
        : Array.isArray(parsedJson?.rows)
        ? parsedJson.rows
        : Array.isArray(parsedJson?.records)
        ? parsedJson.records
        : [parsedJson];
      const initialYearMode = parseInt(fy, 10) >= 2026 ? 'ty' : state.ui?.yearMode || 'fy';
      fvuParsed = buildFvuRecordFromTdsRows(tdsRowsCandidate, fileName, fy, initialYearMode, parsedJson);
      detectedOverride = 'TDS_RPU_FVU_CSV';
      if (fvuParsed) {
        const effectiveParsedFy = fvuParsed.fy || fy;
        actOverride =
          parseInt(effectiveParsedFy, 10) >= 2026 || is2025Act(effectiveParsedFy, initialYearMode)
            ? '2025'
            : '1961';
        headers = ['bsrCode', 'challanNo', 'sectionCode', 'pan', 'ledgerName', 'amount', 'taxAmount'];
        rawRows = (fvuParsed.parsedDeductees || []).map((d) => ({
          bsrCode: String(d.challanSrNo),
          challanNo: d.challanNoRef || String(d.challanSrNo),
          sectionCode: d.section,
          pan: d.pan,
          ledgerName: d.name,
          amount: d.amountPaid,
          taxAmount: d.totalTaxDeposited,
        }));
      } else {
        rawRows = tdsRowsCandidate.filter((r) => r && typeof r === 'object');
        headers = Array.from(new Set(rawRows.flatMap((r) => Object.keys(r)))).slice(0, 20);
      }
      unmappedData = flattenUnmappedJson(parsedJson);
    } else if (
      hasAnyKeyDeep(parsedJson, new Set(['journals', 'journal_date', 'debit_or_credit', 'line_items', 'account_name', 'invoices', 'bills', 'chartofaccounts', 'vendor_name', 'customer_name', 'journalentrylines', 'accountingdocument', 'glaccount', 'debitcreditcode', 'jdtnum'])) ||
      /zoho|sap/i.test(fileName)
    ) {
      detectedOverride = 'FINANCIAL_STATEMENTS_XML';
      const listCandidate =
        parsedJson.journals ||
        parsedJson.bills ||
        parsedJson.invoices ||
        parsedJson.JournalEntries ||
        parsedJson.ChartOfAccounts ||
        parsedJson.value ||
        parsedJson.d?.results ||
        parsedJson.transactions ||
        (Array.isArray(parsedJson) ? parsedJson : [parsedJson]);
      rawRows = Array.isArray(listCandidate) ? listCandidate : [parsedJson];
      headers = Array.from(new Set(rawRows.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))).slice(0, 20);
      unmappedData = flattenUnmappedJson(parsedJson);
    } else if (Array.isArray(parsedJson)) {
      rawRows = parsedJson.filter((r) => r && typeof r === 'object');
      headers = Array.from(new Set(rawRows.flatMap((r) => Object.keys(r)))).slice(0, 20);
      unmappedData = flattenUnmappedJson(parsedJson.slice(0, 5));
    } else {
      const listCandidate =
        parsedJson.rows || parsedJson.records || parsedJson.transactions || parsedJson.items || parsedJson.entries;
      if (Array.isArray(listCandidate)) {
        rawRows = listCandidate.filter((r: any) => r && typeof r === 'object');
        headers = Array.from(new Set(rawRows.flatMap((r) => Object.keys(r)))).slice(0, 20);
      } else {
        rawRows = [parsedJson];
        headers = Object.keys(parsedJson).slice(0, 20);
      }
      unmappedData = flattenUnmappedJson(parsedJson);
    }
  } else if (sourceFormat === 'CSV' || sourceFormat === 'Excel') {
    extractionMethod = 'Spreadsheet / CSV';
    const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    if (!firstSheet) throw new Error('No worksheet found inside uploaded spreadsheet.');
    rawRows = (XLSX.utils.sheet_to_json(firstSheet, { defval: '' }) as Record<string, any>[]).slice(0, 1500);
    headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];
    rawTextPreview = `${headers.join(', ')}\n${rawRows
      .slice(0, 5)
      .map((r) => Object.values(r).join(' | '))
      .join('\n')}`;

    const joinedHeaders = headers.join(',').toLowerCase();
    const looksLikeBankSheet =
      /\b(withdrawal|ifsc|opening\s*balance|closing\s*balance|txn\s*date|value\s*date)\b/i.test(joinedHeaders) &&
      !/\b(tds|challan|deductee|bsr|24q|26q|27q|27eq)\b/i.test(joinedHeaders);
    if (
      (/(pan|section|challan|tds|deductee|bsr|24q|26q|27q|27eq)/i.test(joinedHeaders) ||
        suiteHint === 'tds') &&
      !looksLikeBankSheet
    ) {
      const csvText = XLSX.utils.sheet_to_csv(firstSheet);
      rawTextStored = csvText.length <= 2_500_000 ? csvText : undefined;
      const initialYearMode = parseInt(fy, 10) >= 2026 ? 'ty' : state.ui?.yearMode || 'fy';
      const parsedCsvTds = parseAndValidateNsdlTxt(csvText, fileName, fy, initialYearMode);
      if (parsedCsvTds.challanCount > 0 || parsedCsvTds.deducteeCount > 0) {
        fvuParsed = parsedCsvTds;
        detectedOverride = 'TDS_RPU_FVU_CSV';
        const effectiveParsedFy = parsedCsvTds.fy || fy;
        actOverride =
          parseInt(effectiveParsedFy, 10) >= 2026 || is2025Act(effectiveParsedFy, initialYearMode)
            ? '2025'
            : '1961';
      }
    } else if (
      !looksLikeBankSheet &&
      (/(trial|ledger|account|particulars|schedule|balance\s*sheet|profit)/i.test(joinedHeaders) ||
        /(trial[\s_-]?balance|zoho|tally|ledger|financial)/i.test(fileName) ||
        suiteHint === 'accounting') &&
      (/\b(debit|credit|dr|cr|closing|opening|amount|balance)\b/i.test(joinedHeaders))
    ) {
      detectedOverride = 'FINANCIAL_STATEMENTS_XML';
    }
  } else if (sourceFormat === 'TXT') {
    const text = decodeUtf8(buffer);
    rawTextPreview = text.slice(0, 1500);
    rawTextStored = text.length <= 2_500_000 ? text : undefined;
    const pipeNsdlText =
      !text.includes('^') && /(^|\n)\s*(\d+\|)?(FH|BH|CD|DD)\|/i.test(text)
        ? text
            .split(/\r?\n/)
            .map((l) => l.replace(/\|/g, '^'))
            .join('\n')
        : text;
    const isNsdlCaretStream = /(^|\n)\s*(\d+\^)?(FH|BH|CD|DD)\^/i.test(pipeNsdlText);
    const hasTdsCsvHeaders =
      /(pan|section|challan|tds|deductee|bsr|24q|26q|27q|27eq)/i.test(text.slice(0, 800)) &&
      !/\b(withdrawal|ifsc|opening\s*balance|closing\s*balance)\b/i.test(text.slice(0, 800));
    const isFvuExt = fileName.toLowerCase().endsWith('.fvu');

    if (isNsdlCaretStream || isFvuExt || (hasTdsCsvHeaders && (suiteHint === 'tds' || /(rpu|fvu|24q|26q|27q|27eq|tds)/i.test(fileName) || hasTdsCsvHeaders))) {
      const initialYearMode = parseInt(fy, 10) >= 2026 ? 'ty' : state.ui?.yearMode || 'fy';
      const candidateFvu = parseAndValidateNsdlTxt(pipeNsdlText, fileName, fy, initialYearMode);
      if (
        isNsdlCaretStream ||
        isFvuExt ||
        candidateFvu.challanCount > 0 ||
        candidateFvu.deducteeCount > 0
      ) {
        fvuParsed = candidateFvu;
        detectedOverride = 'TDS_RPU_FVU_CSV';
        const effectiveParsedFy = fvuParsed.fy || fy;
        actOverride =
          parseInt(effectiveParsedFy, 10) >= 2026 || is2025Act(effectiveParsedFy, initialYearMode)
            ? '2025'
            : '1961';
        headers = ['bsrCode', 'challanNo', 'sectionCode', 'pan', 'ledgerName', 'amount', 'taxAmount'];
        rawRows = (fvuParsed.parsedDeductees || []).map((d) => ({
          bsrCode: String(d.challanSrNo),
          challanNo: d.challanNoRef || String(d.challanSrNo),
          sectionCode: d.section,
          pan: d.pan,
          ledgerName: d.name,
          amount: d.amountPaid,
          taxAmount: d.totalTaxDeposited,
        }));
      }
    }

    if (!fvuParsed && /(26AS|PART-?A|TRACES)/i.test(fileName + text.slice(0, 1500)) && /[A-Z]{5}\d{4}[A-Z]/i.test(text)) {
      itParsed = parseIncomeTaxImportFile(text, fileName, 'Form26AS', clientCode, fy);
      detectedOverride = 'AIS_TIS_26AS';
      headers = ['deductorName', 'tan', 'sectionCode', 'amount', 'taxAmount'];
      rawRows = (itParsed.reconItems || []).map((ri) => ({
        deductorName: ri.partyName,
        tan: ri.invoiceRef,
        sectionCode: ri.section,
        amount: ri.tracesGross,
        taxAmount: ri.tracesTds,
      }));
    } else if (!fvuParsed) {
      // Try delimited CSV/TSV parse
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const delim = text.includes('^') ? '^' : text.includes('\t') ? '\t' : text.includes(',') ? ',' : '|';
      if (lines.length >= 2) {
        const cols = lines[0].split(delim).map((c) => c.trim() || 'Column');
        headers = cols;
        rawRows = lines.slice(1, 501).map((line) => {
          const vals = line.split(delim);
          const obj: Record<string, any> = {};
          cols.forEach((c, idx) => {
            obj[c] = (vals[idx] || '').trim();
          });
          return obj;
        });
      } else {
        rawRows = [{ particulars: text.slice(0, 500), fileName }];
        headers = ['particulars', 'fileName'];
      }
    }
  } else if (sourceFormat === 'DOCX') {
    extractionMethod = 'DOCX Archive';
    try {
      const zip = await JSZip.loadAsync(buffer);
      const docXmlFile = zip.file('word/document.xml');
      if (docXmlFile) {
        const xmlStr = await docXmlFile.async('string');
        const root = parseSafeXmlDocument(xmlStr);
        const textParts: string[] = [];
        const walk = (n: any) => {
          if (n.text) textParts.push(n.text);
          (n.children || []).forEach(walk);
        };
        walk(root);
        rawTextPreview = textParts.join(' ').replace(/\s+/g, ' ').trim();
      } else {
        // Legacy binary .doc fallback readable strings
        rawTextPreview = decodeUtf8(buffer).replace(/[^\x20-\x7E\n]/g, ' ').replace(/\s+/g, ' ').slice(0, 2000);
      }
    } catch {
      rawTextPreview = decodeUtf8(buffer).replace(/[^\x20-\x7E\n]/g, ' ').replace(/\s+/g, ' ').slice(0, 2000);
    }
    headers = ['fileName', 'particulars'];
    rawRows = [{ fileName, particulars: rawTextPreview.slice(0, 1200) }];
    detectedOverride = 'GENERIC_DOCUMENT';
  } else if (sourceFormat === 'ZIP') {
    extractionMethod = 'ZIP Archive';
    const zip = await JSZip.loadAsync(buffer);
    const children: NonNullable<UniversalImportSession['archiveChildren']> = [];
    const combinedRows: Record<string, any>[] = [];
    const allHeaders = new Set<string>();

    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const rawEntryName = (entry as any).unsafeOriginalName || entryName;
      if (isZipSlipPath(rawEntryName) || isZipSlipPath(entryName)) {
        children.push({
          fileName: rawEntryName,
          sizeBytes: 0,
          status: 'rejected',
          note: 'Blocked unsafe Zip-Slip path traversal entry.',
        });
        continue;
      }
      if (/\.(exe|bat|cmd|sh|ps1|dll|msi)$/i.test(entryName)) {
        children.push({
          fileName: entryName,
          sizeBytes: 0,
          status: 'rejected',
          note: 'Executable file blocked by security policy.',
        });
        continue;
      }
      const childBuf = await entry.async('arraybuffer');
      if (/\.(csv|xls|xlsx|json|xml|txt)$/i.test(entryName)) {
        try {
          const childSession = await analyzeUploadedFileUniversal({
            fileName: entryName.split('/').pop() || entryName,
            buffer: childBuf,
            state,
            suiteHint,
            clientCode,
            fy,
          });
          children.push({
            fileName: entryName,
            sizeBytes: childBuf.byteLength,
            status: 'parsed',
            note: `${childSession.detectedDocType} (${childSession.rows.length} row(s))`,
          });
          childSession.headers.forEach((h) => allHeaders.add(h));
          childSession.rows.forEach((r) => combinedRows.push({ ...r.data, sourceEntry: entryName }));
          if (!xmlReport && childSession.xmlReport) xmlReport = childSession.xmlReport;
          if (!gstParsed && childSession.gstParsed) gstParsed = childSession.gstParsed;
          if (!itParsed && childSession.itParsed) itParsed = childSession.itParsed;
        } catch (err: any) {
          children.push({
            fileName: entryName,
            sizeBytes: childBuf.byteLength,
            status: 'skipped',
            note: err?.message || 'Parse skipped',
          });
        }
      } else {
        children.push({
          fileName: entryName,
          sizeBytes: childBuf.byteLength,
          status: 'skipped',
          note: 'Archived without tabular parse',
        });
      }
    }

    archiveChildren = children;
    headers = Array.from(allHeaders);
    rawRows = combinedRows;
    rawTextPreview = children.map((c) => `[${c.status.toUpperCase()}] ${c.fileName}: ${c.note}`).join('\n');
  } else {
    // PDF or Image -> Server-side Gemini AI OCR if available + fallback readable PDF text
    extractionMethod = 'Gemini AI OCR';
    const pdfFallbackText = sourceFormat === 'PDF' ? extractReadableTextFromPdfBuffer(buffer) : '';
    const mimeType =
      params.mimeType ||
      (sourceFormat === 'PDF'
        ? 'application/pdf'
        : fileName.toLowerCase().endsWith('.png')
        ? 'image/png'
        : 'image/jpeg');

    if (params.aiExtractFn) {
      try {
        const res = await params.aiExtractFn({
          fileName,
          mimeType,
          base64Data: arrayBufferToBase64(buffer),
          textContent: pdfFallbackText || undefined,
          suiteHint,
        });
        if (res && res.success) {
          aiSummary = res.summary || res.extracted?.summary;
          const aiDocType = res.detectedDocType || res.extracted?.detectedDocType;
          const aiTargetSuite = res.targetSuite || res.extracted?.targetSuite;
          const normalizedCategory = normalizeAiDocCategory(
            typeof aiDocType === 'string' ? aiDocType : undefined,
            typeof aiTargetSuite === 'string' ? aiTargetSuite : undefined
          );
          if (normalizedCategory) {
            detectedOverride = normalizedCategory;
          }
          const aiRows: Array<Record<string, any>> = Array.isArray(res.rows)
            ? res.rows
            : Array.isArray(res.records)
            ? res.records
            : Array.isArray(res.extracted?.rows)
            ? res.extracted.rows
            : [];
          const detectedPan = String(res.detectedPan || res.extracted?.detectedPan || '').toUpperCase().trim();
          const detectedTan = String(res.detectedTan || res.extracted?.detectedTan || '').toUpperCase().trim();
          const detectedGstin = String(res.detectedGstin || res.extracted?.detectedGstin || '').toUpperCase().trim();
          const detectedPeriod = String(res.detectedPeriod || res.extracted?.detectedPeriod || '').trim();

          if (aiRows.length > 0) {
            const dynamicHeaderSet = new Set<string>();
            rawRows = aiRows.map((rec: any) => {
              const normalized: Record<string, any> = { ...rec };
              if (normalized.date === undefined && rec.txnDate) normalized.date = rec.txnDate;
              if (normalized.particulars === undefined && (rec.description || rec.narration || rec.partyName)) {
                normalized.particulars = rec.description || rec.narration || rec.partyName;
              }
              if (normalized.ledgerName === undefined && (rec.partyName || rec.ledger)) {
                normalized.ledgerName = rec.partyName || rec.ledger;
              }
              if (normalized.voucherNo === undefined && (rec.referenceNo || rec.invoiceNo)) {
                normalized.voucherNo = rec.referenceNo || rec.invoiceNo;
              }
              if (normalized.pan === undefined && detectedPan) normalized.pan = detectedPan;
              if (normalized.tan === undefined && detectedTan) normalized.tan = detectedTan;
              if (normalized.gstin === undefined && detectedGstin) normalized.gstin = detectedGstin;
              Object.keys(normalized).forEach((k) => {
                if (!k.startsWith('__')) dynamicHeaderSet.add(k);
              });
              return normalized;
            });
            headers = Array.from(dynamicHeaderSet).slice(0, 24);
          }
          const extractedMetaLine = [
            detectedPan ? `PAN: ${detectedPan}` : '',
            detectedTan ? `TAN: ${detectedTan}` : '',
            detectedGstin ? `GSTIN: ${detectedGstin}` : '',
            detectedPeriod ? `Period: ${detectedPeriod}` : '',
          ]
            .filter(Boolean)
            .join(' | ');
          rawTextPreview = [
            res.extractedText || res.extracted?.extractedText || aiSummary || pdfFallbackText || `AI OCR processed ${fileName}`,
            extractedMetaLine,
          ]
            .filter(Boolean)
            .join('\n');
          rawTextStored = rawTextPreview;
        } else {
          aiUnavailableNotice = res?.error || 'Gemini AI OCR key not configured; fallback text/vault archival only.';
          rawTextPreview = pdfFallbackText || `Binary ${sourceFormat} file archived to Vault (${fileName}).`;
          rawTextStored = pdfFallbackText || undefined;
        }
      } catch (err: any) {
        aiUnavailableNotice = err?.message || 'Gemini AI OCR service unreachable.';
        rawTextPreview = pdfFallbackText || `Binary ${sourceFormat} file archived to Vault (${fileName}).`;
        rawTextStored = pdfFallbackText || undefined;
      }
    } else {
      aiUnavailableNotice = 'OCR endpoint requires active authenticated session & GEMINI_API_KEY.';
      rawTextPreview = pdfFallbackText || `Binary ${sourceFormat} file (${fileName}) ready for Vault archival.`;
      rawTextStored = pdfFallbackText || undefined;
    }

    if (rawRows.length === 0) {
      headers = ['fileName', 'particulars'];
      rawRows = [{ fileName, particulars: rawTextPreview.slice(0, 600) }];
    }
  }

  const autoId = autoIdentifyDocumentCategory({
    fileName,
    textSample: rawTextStored || rawTextPreview,
    suiteHint,
    parsedJson: parsedJsonForDetect,
  });
  const detectedDocType = detectedOverride || autoId.docType;
  const applicableAct = actOverride || autoId.act;
  const targetSuite =
    detectedDocType !== 'GENERIC_DOCUMENT'
      ? suiteFromDocType(detectedDocType)
      : suiteHint && suiteHint !== 'welcome'
      ? suiteHint
      : suiteFromDocType(detectedDocType);

  const columnMappings: UniversalColumnMapping[] = headers.map((h) => ({
    sourceColumn: h,
    targetField: guessMappingTarget(h),
    sampleValue: rawRows[0]?.[h] !== undefined ? String(rawRows[0][h]).slice(0, 48) : '',
  }));

  const rows: UniversalImportRow[] = rawRows.map((data, idx) => ({
    rowId: `row-${idx}-${uid()}`,
    selected: true,
    isDuplicate: false,
    data,
  }));

  const session: UniversalImportSession = {
    sessionId,
    fileName,
    fileSizeBytes,
    sourceFormat,
    detectedDocType,
    targetSuite,
    applicableAct,
    clientCode,
    fy,
    confidence: autoId.confidence,
    extractionMethod,
    headers,
    columnMappings,
    rows,
    unmappedData,
    xmlReport,
    customXmlMappings: {},
    validationIssues: [],
    duplicatePolicy: 'skip',
    rawTextPreview,
    rawText: rawTextStored,
    aiSummary,
    aiUnavailableNotice,
    gstParsed,
    itParsed,
    fvuParsed,
    archiveChildren,
  };

  return validateSessionRowsAndCompliance(session, state);
}

/**
 * Re-syncs targetSuite, applicableAct, and structured parser payloads when a user changes
 * Classification, Destination Suite, or Act in Step 2 of the Universal Importer.
 */
export function reclassifyUniversalSession(
  prev: UniversalImportSession,
  state: AppState,
  overrides: {
    detectedDocType?: UniversalDocCategory;
    targetSuite?: SuiteId;
    applicableAct?: '1961' | '2025';
  }
): UniversalImportSession {
  const nextDocType = overrides.detectedDocType || prev.detectedDocType;
  const nextAct =
    overrides.applicableAct ||
    (nextDocType === 'ITR_2025' ? '2025' : nextDocType === 'ITR_1961' ? '1961' : prev.applicableAct);
  const nextSuite =
    overrides.targetSuite ||
    (overrides.detectedDocType ? suiteFromDocType(overrides.detectedDocType) : prev.targetSuite);

  let nextSession: UniversalImportSession = {
    ...prev,
    detectedDocType: nextDocType,
    targetSuite: nextSuite,
    applicableAct: nextAct,
  };

  const text = prev.rawText;
  if (text) {
    try {
      if (nextDocType === 'TDS_RPU_FVU_CSV' || nextSuite === 'tds') {
        if (!nextSession.fvuParsed) {
          const ym = nextAct === '2025' ? 'ty' : 'fy';
          if (prev.sourceFormat === 'JSON') {
            nextSession.fvuParsed = buildFvuRecordFromTdsRows(
              prev.rows.map((r) => r.data),
              prev.fileName,
              prev.fy,
              ym
            );
          } else {
            const p = parseAndValidateNsdlTxt(text, prev.fileName, prev.fy, ym);
            if (p.challanCount > 0 || p.deducteeCount > 0) nextSession.fvuParsed = p;
          }
        }
      } else if (nextDocType === 'GST_JSON_REGISTER' || nextSuite === 'gst') {
        if (!nextSession.gstParsed && prev.sourceFormat === 'JSON') {
          nextSession.gstParsed = parseGstJsonFile(text, prev.fileName, prev.clientCode, prev.fy);
        }
      } else if (
        nextDocType === 'ITR_1961' ||
        nextDocType === 'ITR_2025' ||
        nextDocType === 'AIS_TIS_26AS' ||
        nextSuite === 'incometax'
      ) {
        if (!nextSession.itParsed && (prev.sourceFormat === 'JSON' || prev.sourceFormat === 'XML' || prev.sourceFormat === 'TXT')) {
          const kind =
            nextDocType === 'AIS_TIS_26AS'
              ? /26as/i.test(prev.fileName + text)
                ? 'Form26AS'
                : /tis/i.test(prev.fileName + text)
                ? 'TIS'
                : 'AIS'
              : 'PrefilledITR';
          nextSession.itParsed = parseIncomeTaxImportFile(text, prev.fileName, kind, prev.clientCode, prev.fy);
        }
      }
    } catch {
      // Fall back gracefully to tabular row mapping without throwing during UI dropdown switch
    }
  }

  return validateSessionRowsAndCompliance(nextSession, state);
}

/**
 * Commits an approved UniversalImportSession into AppState atomically and records reversible batch IDs.
 */
export function applyUniversalImportCommit(
  prev: AppState,
  session: UniversalImportSession,
  actor = 'Practice Partner',
  commitOptions?: { batchId?: string; docId?: string; histId?: string }
): UniversalCommitResult {
  const batchId = commitOptions?.batchId || `ubatch-${uid()}`;
  const docId = commitOptions?.docId || `doc-imp-${uid()}`;
  const histId = commitOptions?.histId || `imp-${uid()}`;
  const selectedRows = session.rows.filter((r) => r.selected);
  const skippedDuplicates = session.rows.filter((r) => r.isDuplicate && !r.selected).length;

  const existingBatch = (prev.universalImportBatches || []).find(
    (b) =>
      !b.rolledBackAt &&
      (b.id === batchId || (Boolean(session.sessionId) && b.sessionId === session.sessionId))
  );
  if (existingBatch) {
    const fallbackTabMap: Partial<Record<SuiteId, string>> = {
      gst: 'returns_hub',
      incometax: 'tracker',
      tds: 'filing',
      accounting: 'vouchers',
      banking: 'import',
      payroll: 'employees',
      audit: 'workpapers',
      proformas: 'saved',
      mis: 'dashboard',
      utilities: existingBatch.docType === 'CLIENT_MASTER' ? 'clients' : 'vault',
      updates: 'overview',
    };
    const existingSuite =
      existingBatch.targetSuite === 'welcome' ? 'utilities' : existingBatch.targetSuite;
    const existingSubTab =
      existingSuite === 'gst' && existingBatch.createdIds.some((c) => c.collection === 'gstRecon')
        ? 'workspace'
        : existingSuite === 'incometax' &&
          !existingBatch.createdIds.some((c) => c.collection === 'itrFilings')
        ? 'tracker'
        : existingSuite === 'tds' &&
          !existingBatch.createdIds.some((c) => c.collection === 'records')
        ? 'fvu'
        : fallbackTabMap[existingSuite] || 'dashboard';
    const existingRecId = existingBatch.createdIds.find(
      (c) => c.collection === 'records' || c.collection === 'itrFilings'
    )?.id;

    return {
      nextState: prev,
      batch: existingBatch,
      destination: {
        suiteId: existingSuite,
        subTab: existingSubTab,
        clientCode: existingBatch.code !== 'GENERAL' ? existingBatch.code : undefined,
        fy: existingBatch.fy,
        act: existingBatch.act,
        recordId: existingRecId,
        label: `Open ${existingSuite.toUpperCase()} Workspace`,
      },
      reconciliation: {
        totalRowsInFile: session.rows.length,
        selectedRows: selectedRows.length,
        importedCount: existingBatch.importedCount,
        skippedDuplicates: existingBatch.skippedDuplicates,
        createdCollectionsSummary: [existingBatch.summary],
      },
    };
  }

  const createdIds: Array<{ collection: string; id: string }> = [];
  const createdSummary: string[] = [];

  let accountGroups = [...(prev.accountGroups || [])];
  let ledgerAccounts = [...(prev.ledgerAccounts || [])];
  let accountingVouchers = [...(prev.accountingVouchers || [])];
  let fixedAssets = [...(prev.fixedAssets || [])];
  let accountingImports = [...(prev.accountingImports || [])];
  let bankAccounts = [...(prev.bankAccounts || [])];
  let bankStatementLines = [...(prev.bankStatementLines || [])];
  let gstReturns = [...(prev.gstReturns || [])];
  let gstRecon = [...(prev.gstRecon || [])];
  let gstImports = [...(prev.gstImports || [])];
  let itrFilings = [...(prev.itrFilings || [])];
  let taxComputations = [...(prev.taxComputations || [])];
  let itImports = [...(prev.itImports || [])];
  let reconItems = [...(prev.reconItems || [])];
  let fvuRecords = [...(prev.fvuRecords || [])];
  let payrollEmployees = [...(prev.payrollEmployees || [])];
  let auditWorkpapers = [...(prev.auditWorkpapers || [])];
  let proformaRecords = [...(prev.proformaRecords || [])];
  let clients = [...(prev.clients || [])];
  let documents = [...(prev.documents || [])];

  let deductors = [...(prev.deductors || [])];
  let records = [...(prev.records || [])];

  // Auto-resolve real clientCode from GSTIN / PAN / TAN if left as 'GENERAL' or blank
  let resolvedClientCode = session.clientCode;
  if (!resolvedClientCode || resolvedClientCode === 'GENERAL') {
    const gstinMatch = session.gstParsed?.importRecord?.gstin?.toUpperCase();
    const panMatch = (
      session.itParsed?.clientProfile?.pan || session.itParsed?.importLog?.pan
    )?.toUpperCase();
    const tanMatch = session.fvuParsed?.tan?.toUpperCase();
    const foundCode =
      (gstinMatch
        ? clients.find((c) => (c.gstin || '').toUpperCase() === gstinMatch)?.code ||
          (prev.gstRegistrations || []).find((g) => g.gstin.toUpperCase() === gstinMatch)?.code
        : undefined) ||
      (panMatch
        ? clients.find((c) => (c.pan || '').toUpperCase() === panMatch)?.code ||
          deductors.find((d) => (d.pan || '').toUpperCase() === panMatch)?.code
        : undefined) ||
      (tanMatch
        ? deductors.find((d) => (d.tan || '').toUpperCase() === tanMatch)?.code ||
          clients.find((c) => (c.tan || '').toUpperCase() === tanMatch)?.code
        : undefined);
    if (foundCode) {
      resolvedClientCode = foundCode;
    }
  }
  const effectiveFy =
    session.fvuParsed?.fy || session.itParsed?.resolvedFy || session.fy || prev.ui?.fy || '2026-27';
  let destination: UniversalImportDestination = {
    suiteId: session.targetSuite === 'welcome' ? 'utilities' : session.targetSuite,
    subTab: session.targetSuite === 'utilities' ? 'vault' : 'dashboard',
    clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
    fy: effectiveFy,
    act: session.applicableAct,
    label: `Open ${session.targetSuite.toUpperCase()} Workspace`,
  };

  // 1. Always attach original upload metadata to Records Storage Vault
  const suiteLabelMap: Record<SuiteId, NonNullable<ComplianceDocument['suite']>> = {
    welcome: 'Common',
    gst: 'GST',
    incometax: 'Income Tax',
    tds: 'TDS/TCS',
    accounting: 'Accounting',
    banking: 'Banking',
    proformas: 'Common',
    audit: 'Common',
    payroll: 'Common',
    mis: 'Common',
    global_tax: 'Common',
    company_tax: 'Common',
    utilities: 'Common',
    updates: 'Common',
  };
  const vaultDoc: ComplianceDocument = {
    id: docId,
    code: resolvedClientCode,
    suite: suiteLabelMap[session.targetSuite] || 'Common',
    fy: effectiveFy,
    q: 'Annual',
    form: session.detectedDocType,
    category:
      session.targetSuite === 'gst'
        ? 'GST JSON / Return'
        : session.targetSuite === 'incometax'
        ? 'ITR JSON / Ack'
        : session.targetSuite === 'banking'
        ? 'Bank Statement'
        : session.targetSuite === 'accounting' || session.targetSuite === 'audit'
        ? 'Audit Report'
        : 'Other Supporting Doc',
    title: `[Universal Import] ${session.fileName}`,
    refNo: batchId,
    docDate: todayISO(),
    fileName: session.fileName,
    fileSize: `${Math.max(1, Math.round(session.fileSizeBytes / 1024))} KB`,
    version: 1,
    retentionYears: 8,
    status: session.aiUnavailableNotice ? 'Pending Review' : 'Verified',
    remarks: `${session.detectedDocType} (${session.applicableAct} Act) · ${selectedRows.length} row(s) committed by ${actor}`,
    updatedAt: new Date().toISOString(),
    linkedImportId: batchId,
  };
  documents = [vaultDoc, ...documents];
  createdIds.push({ collection: 'documents', id: docId });

  let importedCount = 0;

  // 2. Domain-specific insertion based on parsed session
  if (session.xmlReport) {
    const rep = session.xmlReport;
    const autoProvision = resolveOrAutoCreateClientForUpload({
      state: { ...prev, clients, deductors },
      preferredClientCode: resolvedClientCode,
      companyNameHint: rep.companyName,
      fileName: session.fileName,
      suiteKey: 'accounting',
      actor,
    });
    resolvedClientCode = autoProvision.resolvedCode;
    clients = autoProvision.clients;
    deductors = autoProvision.deductors;
    if (autoProvision.autoCreated) {
      createdIds.push({ collection: 'clients', id: resolvedClientCode });
      createdSummary.push(`Auto-created Client ${resolvedClientCode} (${autoProvision.client.name})`);
    }
    documents = documents.map((d) => (d.id === docId ? { ...d, code: resolvedClientCode } : d));

    const newGroups: AccountGroup[] = rep.groups.map((g) => ({ ...g, code: resolvedClientCode }));
    const existingGrpNames = new Set(accountGroups.map((g) => `${g.code}|${g.name.toLowerCase()}`));
    newGroups.forEach((g) => {
      if (!existingGrpNames.has(`${g.code}|${g.name.toLowerCase()}`)) {
        accountGroups.push(g);
        createdIds.push({ collection: 'accountGroups', id: g.id });
      }
    });

    const existingLdgNames = new Set(ledgerAccounts.map((l) => `${l.code}|${l.name.toLowerCase()}`));
    rep.ledgers.forEach((l) => {
      const boundLedger = { ...l, code: resolvedClientCode };
      if (!existingLdgNames.has(`${boundLedger.code}|${boundLedger.name.toLowerCase()}`)) {
        ledgerAccounts.push(boundLedger);
        createdIds.push({ collection: 'ledgerAccounts', id: boundLedger.id });
      }
    });

    rep.vouchers.forEach((v) => {
      const boundV = { ...v, code: resolvedClientCode };
      accountingVouchers.unshift(boundV);
      createdIds.push({ collection: 'accountingVouchers', id: boundV.id });
      importedCount++;
    });

    rep.fixedAssets.forEach((fa) => {
      const boundFa = { ...fa, code: resolvedClientCode };
      fixedAssets.unshift(boundFa);
      createdIds.push({ collection: 'fixedAssets', id: boundFa.id });
      importedCount++;
    });

    if (importedCount === 0 && rep.ledgers.length > 0) {
      importedCount = rep.ledgers.length;
    }

    const acctBatch: AccountingImportBatch = {
      id: `impb-${uid()}`,
      timestamp: new Date().toISOString(),
      code: resolvedClientCode,
      sourceSoftware:
        rep.format === 'TallyPrime XML'
          ? 'TallyPrime XML'
          : rep.format === 'Financial Statements XML'
          ? 'Financial Statements XML'
          : 'Generic Accounting XML',
      fileName: session.fileName,
      ledgersImported: rep.ledgers.length,
      vouchersImported: rep.vouchers.length,
      duplicatesSkipped: skippedDuplicates,
      summary: `${rep.format} (${autoProvision.client.name}): ${rep.ledgers.length} ledgers, ${rep.vouchers.length} vouchers, ${rep.fixedAssets.length} fixed assets`,
    };
    accountingImports.unshift(acctBatch);
    createdIds.push({ collection: 'accountingImports', id: acctBatch.id });
    createdSummary.push(acctBatch.summary);
    destination = {
      suiteId: 'accounting',
      subTab: 'statements',
      clientCode: resolvedClientCode,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Schedule III Financial Statements',
    };
  } else if (session.gstParsed) {
    session.gstParsed.gstReturnsToAdd.forEach((r) => {
      const rec = { ...r, code: resolvedClientCode, fy: effectiveFy };
      gstReturns.unshift(rec);
      createdIds.push({ collection: 'gstReturns', id: rec.id });
      importedCount++;
    });
    session.gstParsed.gstReconToAdd.forEach((r) => {
      const rec: Gst2bReconItem = { ...r, code: resolvedClientCode, fy: effectiveFy };
      gstRecon.unshift(rec);
      createdIds.push({ collection: 'gstRecon', id: rec.id });
      importedCount++;
    });
    const imp: GstJsonImportRecord = { ...session.gstParsed.importRecord, code: resolvedClientCode };
    gstImports.unshift(imp);
    createdIds.push({ collection: 'gstImports', id: imp.id });
    createdSummary.push(`GST: ${session.gstParsed.gstReturnsToAdd.length} return(s), ${session.gstParsed.gstReconToAdd.length} 2B recon item(s)`);
    const hasRecon = session.gstParsed.gstReconToAdd.length > 0;
    destination = {
      suiteId: 'gst',
      subTab: hasRecon ? 'workspace' : 'returns_hub',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: hasRecon ? 'GST 2B Recon & Register' : 'GST Returns Hub',
    };
  } else if (session.itParsed) {
    const profile = session.itParsed.clientProfile;
    const cleanPan = (profile?.pan || session.itParsed.importLog?.pan || '').toUpperCase().trim();
    const cleanName = (profile?.name || '').trim().toLowerCase();
    const syncedBase = syncClientsAndDeductors(deductors, clients);
    deductors = syncedBase.deductors;
    clients = syncedBase.clients;

    const existingClient =
      (resolvedClientCode &&
        resolvedClientCode !== 'GENERAL' &&
        clients.find((c) => c.code === resolvedClientCode)) ||
      (cleanPan ? clients.find((c) => (c.pan || '').toUpperCase() === cleanPan) : undefined) ||
      (cleanName.length > 2
        ? clients.find((c) => (c.name || '').trim().toLowerCase() === cleanName)
        : undefined);

    if (existingClient) {
      resolvedClientCode = existingClient.code;
      const enriched: ClientMaster = {
        ...existingClient,
        name: existingClient.name || profile?.name || existingClient.pan || existingClient.code,
        pan: existingClient.pan || cleanPan,
        suitesActive: { ...existingClient.suitesActive, incometax: true },
        updatedAt: new Date().toISOString(),
      };
      clients = clients.map((c) => (c.code === existingClient.code ? enriched : c));
    } else if (profile && (cleanPan || profile.name)) {
      const allUsedCodes = [
        ...deductors,
        ...clients.map((c) => ({ ...clientToDeductor(c), code: c.code })),
      ];
      resolvedClientCode = nextCode(allUsedCodes);
      const newClient: ClientMaster = {
        clientId: deriveClientId(resolvedClientCode),
        code: resolvedClientCode,
        name: profile.name || cleanPan || resolvedClientCode,
        tradeName: profile.tradeName || profile.name || cleanPan || resolvedClientCode,
        pan: cleanPan,
        tan: '',
        gstin: '',
        constitution: profile.constitution || 'Individual / Sole Proprietor',
        address: profile.address || '',
        state: profile.state || '',
        pinCode: profile.pinCode || '',
        contactPerson: profile.name || '',
        mobile: profile.mobile || '',
        email: profile.email || '',
        dateOfIncorporation: profile.dateOfIncorporation || '',
        category: profile.category || 'Individual / HUF',
        active: true,
        archived: false,
        suitesActive: { gst: false, incometax: true, tds: false },
        itWardCircle: profile.itWardCircle || '',
        authorizedSignatory: profile.authorizedSignatory || profile.name || '',
        signatoryPan: profile.signatoryPan || cleanPan,
        updatedAt: new Date().toISOString(),
        auditHistory: [
          {
            id: uid(),
            timestamp: new Date().toISOString(),
            action: 'Created',
            fieldSummary: `Auto-created via Universal Import (${session.fileName})`,
            actor,
          },
        ],
      };
      clients.unshift(newClient);
      createdIds.push({ collection: 'clients', id: resolvedClientCode });
    }
    const syncedClientsPair = syncClientsAndDeductors(deductors, clients);
    deductors = syncedClientsPair.deductors;
    clients = syncedClientsPair.clients;
    documents = documents.map((d) => (d.id === docId ? { ...d, code: resolvedClientCode } : d));

    let createdItrId: string | undefined;
    if (session.itParsed.itrRecord) {
      const rec: ItrFilingRecord = {
        ...session.itParsed.itrRecord,
        code: resolvedClientCode,
        fy: effectiveFy,
        applicableAct: session.applicableAct,
      };
      itrFilings.unshift(rec);
      createdIds.push({ collection: 'itrFilings', id: rec.id });
      createdItrId = rec.id;
      importedCount++;
    }
    let createdCompId: string | undefined;
    if (session.itParsed.computationRecord) {
      const comp: TaxComputationRecord = {
        ...session.itParsed.computationRecord,
        code: resolvedClientCode,
        fy: effectiveFy,
        assesseeName:
          session.itParsed.computationRecord.assesseeName || profile?.name || resolvedClientCode,
        linkedItrId: createdItrId || session.itParsed.computationRecord.linkedItrId,
      };
      taxComputations.unshift(comp);
      createdIds.push({ collection: 'taxComputations', id: comp.id });
      createdCompId = comp.id;
    }
    session.itParsed.reconItems.forEach((ri) => {
      const item: TdsReconRecord = { ...ri, code: resolvedClientCode, fy: effectiveFy };
      reconItems.unshift(item);
      createdIds.push({ collection: 'reconItems', id: item.id });
      importedCount++;
    });
    const impLog: ItImportedRecord = {
      ...session.itParsed.importLog,
      code: resolvedClientCode,
      fy: effectiveFy,
      linkedDocumentId: docId,
      linkedItrId: createdItrId,
      linkedCompId: createdCompId,
    };
    itImports.unshift(impLog);
    createdIds.push({ collection: 'itImports', id: impLog.id });
    createdSummary.push(`Income Tax (${session.applicableAct} Act): ${impLog.docType} imported`);
    const itSubTab = 'tracker';
    destination = {
      suiteId: 'incometax',
      subTab: itSubTab,
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      recordId: createdItrId,
      label: session.itParsed.itrRecord
        ? `ITR Workbench (${session.applicableAct} Act)`
        : 'IT Computation & 26AS Tracker',
    };
  } else if (session.fvuParsed) {
    const fvuRec: FvuProcessingRecord = {
      ...session.fvuParsed,
      id: `fvu-u-${uid()}`,
      code: resolvedClientCode,
      fy: effectiveFy,
    };
    const yearMode = session.applicableAct === '2025' ? 'ty' : prev.ui?.yearMode || 'fy';
    const targetQuarter = (
      QK.includes(fvuRec.quarter as QuarterKey) ? fvuRec.quarter : prev.ui?.qtab || 'Q1'
    ) as QuarterKey;
    const syncOutcome = buildFilingSyncFromFvuBatch({
      fvuInput: fvuRec,
      deductors,
      existingRecords: records,
      targetCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      targetFy: effectiveFy,
      targetQuarter,
      yearMode,
      mode: 'replace',
      defaultClient: prev.ui?.client,
    });

    if (syncOutcome) {
      fvuRec.code = syncOutcome.resolvedCode;
      fvuRec.targetCode = syncOutcome.resolvedCode;
      fvuRec.targetFy = syncOutcome.resolvedFy;
      fvuRec.targetQuarter = syncOutcome.resolvedQ;
      resolvedClientCode = syncOutcome.resolvedCode;

      if (syncOutcome.autoCreatedDeductor) {
        deductors = [syncOutcome.autoCreatedDeductor, ...deductors];
        const syncedPair = syncClientsAndDeductors(deductors, clients);
        deductors = syncedPair.deductors;
        clients = syncedPair.clients;
        createdIds.push({ collection: 'deductors', id: syncOutcome.autoCreatedDeductor.code });
      }

      const recExists = records.some((r) => r.id === syncOutcome.filingRecord.id);
      records = recExists
        ? records.map((r) => (r.id === syncOutcome.filingRecord.id ? syncOutcome.filingRecord : r))
        : [syncOutcome.filingRecord, ...records];
      if (!recExists) {
        createdIds.push({ collection: 'records', id: syncOutcome.filingRecord.id });
      }

      destination = {
        suiteId: 'tds',
        subTab: 'filing',
        clientCode: syncOutcome.resolvedCode,
        fy: syncOutcome.resolvedFy,
        act: session.applicableAct,
        quarter: syncOutcome.resolvedQ,
        form: syncOutcome.normalizedForm,
        recordId: syncOutcome.recordId,
        label: `TDS Filing (${syncOutcome.normalizedForm} · ${syncOutcome.resolvedQ})`,
      };
    } else {
      destination = {
        suiteId: 'tds',
        subTab: 'fvu',
        clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
        fy: effectiveFy,
        act: session.applicableAct,
        label: 'TDS FVU / RPU Inspector',
      };
    }

    fvuRecords.unshift(fvuRec);
    createdIds.push({ collection: 'fvuRecords', id: fvuRec.id });
    importedCount += session.fvuParsed.deducteeCount + session.fvuParsed.challanCount;
    createdSummary.push(
      `TDS FVU/RPU (${session.applicableAct} Act): ${fvuRec.deducteeCount} deductees, ${fvuRec.challanCount} challans -> ${destination.label}`
    );
  } else if (session.targetSuite === 'banking') {
    const bankCompanyHint =
      String(
        selectedRows.find((r) => r.data.clientName || r.data.accountHolder || r.data.companyName)?.data.clientName ||
          ''
      ).trim() || undefined;
    const combinedPreview = `${session.rawTextPreview || ''}\n${session.rawText || ''}`.toUpperCase();
    const panHint = combinedPreview.match(/\b([A-Z]{5}[0-9]{4}[A-Z])\b/)?.[1];
    const tanHint = combinedPreview.match(/\b([A-Z]{4}[0-9]{5}[A-Z])\b/)?.[1];
    const gstinHint = combinedPreview.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/)?.[1];
    const autoProvisionBank = resolveOrAutoCreateClientForUpload({
      state: { ...prev, clients, deductors },
      preferredClientCode: resolvedClientCode,
      companyNameHint: bankCompanyHint,
      panHint,
      tanHint,
      gstinHint,
      fileName: session.fileName,
      suiteKey: 'accounting',
      actor,
    });
    resolvedClientCode = autoProvisionBank.resolvedCode;
    clients = autoProvisionBank.clients;
    deductors = autoProvisionBank.deductors;
    if (autoProvisionBank.autoCreated) {
      createdIds.push({ collection: 'clients', id: resolvedClientCode });
      createdSummary.push(`Auto-created Client ${resolvedClientCode} (${autoProvisionBank.client.name})`);
    }
    documents = documents.map((d) => (d.id === docId ? { ...d, code: resolvedClientCode } : d));

    let targetBank = bankAccounts.find((b) => b.code === resolvedClientCode);
    if (!targetBank) {
      const detectedBankTitle =
        session.fileName
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 36) || 'Primary Current Account';
      const newBankId = `bank-${resolvedClientCode}-${uid().slice(0, 6)}`;
      const createdBank: BankAccountRecord = {
        id: newBankId,
        code: resolvedClientCode,
        accountHolderName: autoProvisionBank.client.name || resolvedClientCode,
        bankName: detectedBankTitle,
        bankCategory: 'Private Sector',
        branchName: 'Main Branch',
        accountNumber: `AC-${resolvedClientCode}-01`,
        accountType: 'Current',
        ifscCode: '',
        openingBalance: 0,
        openingBalanceDate: `${effectiveFy.slice(0, 4)}-04-01`,
        active: true,
        lastImportDate: todayISO(),
      };
      bankAccounts.unshift(createdBank);
      targetBank = createdBank;
      createdIds.push({ collection: 'bankAccounts', id: newBankId });
    }

    selectedRows.forEach((row) => {
      const dr = Math.abs(Number(row.data.debit || row.data.withdrawal || 0));
      const cr = Math.abs(Number(row.data.credit || row.data.deposit || (dr === 0 ? row.data.amount : 0) || 0));
      const narration = String(row.data.particulars || row.data.description || row.data.narration || row.data.ledgerName || session.fileName);
      const cls = classifyBankNarrationSuggestion(narration, dr, cr);
      const id = `bsl-u-${uid()}`;
      const txnDate = String(row.data.date || row.data.txnDate || todayISO()).slice(0, 10);
      const line: BankStatementLine = {
        id,
        code: resolvedClientCode,
        fy: effectiveFy,
        bankAccountId: targetBank.id,
        batchId,
        txnDate,
        valueDate: txnDate,
        narration,
        referenceNo: String(row.data.voucherNo || row.data.referenceNo || ''),
        debit: dr,
        credit: cr,
        closingBalance: Number(row.data.balance || row.data.closingBalance || 0),
        suggestedLedger: cls.ledger,
        suggestedCategory: cls.category,
        reviewStatus: 'Pending Review',
        reconStatus: 'Unmatched',
      };
      bankStatementLines.unshift(line);
      createdIds.push({ collection: 'bankStatementLines', id });
      importedCount++;
    });
    createdSummary.push(
      `Banking (${resolvedClientCode} · FY ${effectiveFy}): ${importedCount} bank statement line(s) staged into ${targetBank.bankName}`
    );
    destination = {
      suiteId: 'banking',
      subTab: 'import',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Banking Statement Staging',
    };
  } else if (session.targetSuite === 'accounting') {
    const zohoCompanyHint = session.rawText ? extractZohoCompanyName(session.rawText) : '';
    const tbParsed = parseTrialBalanceRowsToAccounting({
      rows: selectedRows.map((r) => r.data),
      clientCode: resolvedClientCode,
      fy: effectiveFy,
    });

    const autoProvision = resolveOrAutoCreateClientForUpload({
      state: { ...prev, clients, deductors },
      preferredClientCode: resolvedClientCode,
      companyNameHint: zohoCompanyHint || tbParsed.companyNameHint,
      fileName: session.fileName,
      suiteKey: 'accounting',
      actor,
    });
    resolvedClientCode = autoProvision.resolvedCode;
    clients = autoProvision.clients;
    deductors = autoProvision.deductors;
    if (autoProvision.autoCreated) {
      createdIds.push({ collection: 'clients', id: resolvedClientCode });
      createdSummary.push(`Auto-created Client ${resolvedClientCode} (${autoProvision.client.name})`);
    }
    documents = documents.map((d) => (d.id === docId ? { ...d, code: resolvedClientCode } : d));

    const zohoVouchers =
      session.rawText && (/zoho|journal_date|debit_or_credit/i.test(session.fileName + session.rawText))
        ? parseZohoBooksPayload(session.rawText, resolvedClientCode, effectiveFy)
        : [];

    if (zohoVouchers.length > 0) {
      zohoVouchers.forEach((v) => {
        accountingVouchers.unshift(v);
        createdIds.push({ collection: 'accountingVouchers', id: v.id });
        importedCount++;
      });
      const acctBatch: AccountingImportBatch = {
        id: `impb-${uid()}`,
        timestamp: new Date().toISOString(),
        code: resolvedClientCode,
        sourceSoftware: session.sourceFormat === 'JSON' ? 'Zoho Books JSON' : 'Zoho Books CSV',
        fileName: session.fileName,
        ledgersImported: 0,
        vouchersImported: zohoVouchers.length,
        duplicatesSkipped: skippedDuplicates,
        summary: `Zoho Books (${autoProvision.client.name}): ${zohoVouchers.length} vouchers imported`,
      };
      accountingImports.unshift(acctBatch);
      createdIds.push({ collection: 'accountingImports', id: acctBatch.id });
      createdSummary.push(acctBatch.summary);
    } else if (tbParsed.ledgers.length > 0) {
      const existingGrpNames = new Set(accountGroups.map((g) => `${g.code}|${g.name.toLowerCase()}`));
      tbParsed.groups.forEach((g) => {
        const boundG = { ...g, code: resolvedClientCode };
        if (!existingGrpNames.has(`${boundG.code}|${boundG.name.toLowerCase()}`)) {
          accountGroups.push(boundG);
          createdIds.push({ collection: 'accountGroups', id: boundG.id });
        }
      });
      const existingLdgMap = new Map(
        ledgerAccounts
          .filter((l) => l.code === resolvedClientCode)
          .map((l) => [l.name.toLowerCase(), l])
      );
      tbParsed.ledgers.forEach((l) => {
        const boundL = { ...l, code: resolvedClientCode };
        if (!existingLdgMap.has(boundL.name.toLowerCase())) {
          ledgerAccounts.push(boundL);
          createdIds.push({ collection: 'ledgerAccounts', id: boundL.id });
          importedCount++;
        }
      });
      const acctBatch: AccountingImportBatch = {
        id: `impb-${uid()}`,
        timestamp: new Date().toISOString(),
        code: resolvedClientCode,
        sourceSoftware: 'Trial Balance Spreadsheet',
        fileName: session.fileName,
        ledgersImported: importedCount,
        vouchersImported: 0,
        duplicatesSkipped: skippedDuplicates,
        summary: `Trial Balance (${autoProvision.client.name}): ${importedCount} ledger accounts imported`,
      };
      accountingImports.unshift(acctBatch);
      createdIds.push({ collection: 'accountingImports', id: acctBatch.id });
      createdSummary.push(acctBatch.summary);
    } else {
      selectedRows.forEach((row, idx) => {
        const dr = Math.abs(Number(row.data.debit || 0));
        const cr = Math.abs(Number(row.data.credit || 0));
        const amt = dr > 0 ? dr : cr > 0 ? cr : Math.abs(Number(row.data.amount || 0));
        if (amt <= 0) return;
        const partyLedger = String(row.data.ledgerName || row.data.particulars || 'Suspense Imported A/c').slice(0, 80);
        const contraLedger = dr > 0 ? 'Main Current Bank Account' : 'Cash / Clearing Control';
        const vId = `vch-u-${uid()}`;
        const vch: AccountingVoucher = {
          id: vId,
          code: resolvedClientCode,
          fy: effectiveFy,
          voucherNo: String(row.data.voucherNo || `IMP-${idx + 1}`),
          voucherType: 'Journal',
          voucherDate: String(row.data.date || todayISO()).slice(0, 10),
          narration: `[${batchId}] ${String(row.data.particulars || session.fileName)}`,
          lines: [
            { id: `ln-${uid()}`, ledgerId: partyLedger, ledgerName: partyLedger, drCr: dr >= cr ? 'Dr' : 'Cr', amount: amt },
            { id: `ln-${uid()}`, ledgerId: contraLedger, ledgerName: contraLedger, drCr: dr >= cr ? 'Cr' : 'Dr', amount: amt },
          ],
          totalDebit: amt,
          totalCredit: amt,
          status: 'Approved',
          createdBy: `Universal Import (${actor})`,
          createdAt: new Date().toISOString(),
        };
        accountingVouchers.unshift(vch);
        createdIds.push({ collection: 'accountingVouchers', id: vId });
        importedCount++;
      });
      createdSummary.push(`Accounting (${autoProvision.client.name}): ${importedCount} double-entry vouchers created`);
    }

    destination = {
      suiteId: 'accounting',
      subTab: 'statements',
      clientCode: resolvedClientCode,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Schedule III Financial Statements',
    };
  } else if (session.targetSuite === 'payroll') {
    selectedRows.forEach((row, idx) => {
      const name = String(row.data.ledgerName || row.data.clientName || row.data.fullName || '').trim();
      if (!name) return;
      const id = `emp-u-${uid()}`;
      const emp: PayrollEmployeeRecord = {
        id,
        code: resolvedClientCode,
        empCode: String(row.data.voucherNo || `EMP-${idx + 1}`),
        fullName: name,
        pan: String(row.data.pan || '').toUpperCase(),
        designation: String(row.data.particulars || 'Staff'),
        department: 'Imported',
        doj: String(row.data.date || todayISO()).slice(0, 10),
        taxRegime: 'New',
        monthlyBasic: Number(row.data.amount || 35000),
        monthlyHra: 0,
        monthlyAllowances: 0,
        perquisitesAnnual: 0,
        pfApplicable: true,
        esiApplicable: false,
        ptMonthly: 200,
        declared80C: 0,
        declared80D: 0,
        active: true,
      };
      payrollEmployees.unshift(emp);
      createdIds.push({ collection: 'payrollEmployees', id });
      importedCount++;
    });
    createdSummary.push(`Payroll: ${importedCount} employee master records imported`);
    destination = {
      suiteId: 'payroll',
      subTab: 'employees',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Payroll Employees Register',
    };
  } else if (session.targetSuite === 'audit') {
    const wpId = `wp-u-${uid()}`;
    const wp: AuditEngagementPaper = {
      id: wpId,
      code: resolvedClientCode,
      fy: effectiveFy,
      area: 'Audit Evidence',
      saReference: 'SA 500',
      governingItAct: session.applicableAct === '2025' ? 'ACT_2025' : 'ACT_1961',
      riskLevel: 'Medium',
      materialityAmount: 0,
      sampleTested: `${selectedRows.length} imported record(s) from ${session.fileName}`,
      exceptionsFound: session.validationIssues.filter((i) => i.severity === 'error').length,
      conclusion: session.aiSummary || session.rawTextPreview.slice(0, 240),
      supportingDocRef: docId,
      status: 'Open',
      preparedBy: actor,
      reviewedBy: '',
      approvedBy: '',
      updatedAt: new Date().toISOString(),
    };
    auditWorkpapers.unshift(wp);
    createdIds.push({ collection: 'auditWorkpapers', id: wpId });
    importedCount++;
    createdSummary.push(`Audit: Logged SA 500 Audit Evidence paper`);
    destination = {
      suiteId: 'audit',
      subTab: 'workpapers',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Audit Workpapers',
    };
  } else if (session.targetSuite === 'proformas') {
    const profId = `prof-u-${uid()}`;
    const prof: ProformaEntryRecord = {
      id: profId,
      templateId: 'A1',
      templateName: `Imported Proforma Schedule (${session.fileName})`,
      category: 'A',
      code: resolvedClientCode,
      clientName: resolvedClientCode,
      entityType: 'Company',
      fy: effectiveFy,
      ay: ayOf(effectiveFy),
      ty: effectiveFy,
      governingAct: session.applicableAct === '2025' ? 'ACT_2025' : 'ACT_1961',
      applicableAct: session.applicableAct,
      actVersion: session.applicableAct === '2025' ? '2025_ACT' : '1961_ACT',
      applicableRules: session.applicableAct === '2025' ? 'Income-tax Rules, 2026' : 'Income-tax Rules, 1962',
      classification: 'Internal',
      revisionNo: 1,
      status: 'Draft',
      preparedBy: actor,
      checkedBy: '',
      approvedBy: '',
      supportingDocRef: docId,
      rows: selectedRows.slice(0, 50).map((r, idx) => ({
        id: uid(),
        slNo: idx + 1,
        particulars: String(r.data.particulars || r.data.ledgerName || `Line ${idx + 1}`),
        scheduleRef: String(r.data.voucherNo || ''),
        cyAmount: Number(r.data.amount || r.data.debit || r.data.credit || 0),
        pyAmount: 0,
      })),
      notes: `Imported via Universal Importer (${batchId})`,
      updatedAt: new Date().toISOString(),
      revisionHistory: [{ rev: 1, timestamp: new Date().toISOString(), actor, summary: `Imported from ${session.fileName}` }],
    };
    proformaRecords.unshift(prof);
    createdIds.push({ collection: 'proformaRecords', id: profId });
    importedCount += prof.rows.length;
    createdSummary.push(`Proformas: ${prof.rows.length} schedule line(s) created`);
    destination = {
      suiteId: 'proformas',
      subTab: 'saved',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Proforma Saved Entries',
    };
  } else if (session.detectedDocType === 'CLIENT_MASTER') {
    selectedRows.forEach((row) => {
      const name = String(row.data.clientName || row.data.ledgerName || '').trim();
      const pan = String(row.data.pan || '').toUpperCase().trim();
      if (!name && !pan) return;
      const code = nextCode(clients as any);
      const cm: ClientMaster = {
        clientId: deriveClientId(code),
        code,
        name: name || pan,
        tradeName: name || pan,
        pan,
        gstin: String(row.data.gstin || '').toUpperCase(),
        tan: String(row.data.tan || '').toUpperCase(),
        cin: '',
        category: 'Individual / HUF',
        constitution: 'Individual',
        state: '',
        pinCode: '',
        address: '',
        contactPerson: '',
        mobile: '',
        email: '',
        itWardCircle: '',
        dateOfIncorporation: '',
        authorizedSignatory: '',
        signatoryPan: '',
        suitesActive: { gst: true, incometax: true, tds: true },
        active: true,
        archived: false,
        auditHistory: [],
        updatedAt: new Date().toISOString(),
      };
      clients.unshift(cm);
      createdIds.push({ collection: 'clients', id: cm.code });
      importedCount++;
    });
    const syncedClientsPair = syncClientsAndDeductors(deductors, clients);
    deductors = syncedClientsPair.deductors;
    clients = syncedClientsPair.clients;
    createdSummary.push(`Client Master: ${importedCount} client(s) added`);
    destination = {
      suiteId: 'utilities',
      subTab: 'clients',
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'Utilities Client Master',
    };
  } else if (session.targetSuite === 'tds' && selectedRows.length > 0) {
    const builtFvu = buildFvuRecordFromTdsRows(
      selectedRows.map((r) => r.data),
      session.fileName,
      effectiveFy,
      session.applicableAct === '2025' ? 'ty' : prev.ui?.yearMode || 'fy'
    );
    if (builtFvu) {
      const fvuRec: FvuProcessingRecord = {
        ...builtFvu,
        id: `fvu-u-${uid()}`,
        code: resolvedClientCode,
        fy: effectiveFy,
      };
      const yearMode = session.applicableAct === '2025' ? 'ty' : prev.ui?.yearMode || 'fy';
      const targetQuarter = (
        QK.includes(fvuRec.quarter as QuarterKey) ? fvuRec.quarter : prev.ui?.qtab || 'Q1'
      ) as QuarterKey;
      const syncOutcome = buildFilingSyncFromFvuBatch({
        fvuInput: fvuRec,
        deductors,
        existingRecords: records,
        targetCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
        targetFy: effectiveFy,
        targetQuarter,
        yearMode,
        mode: 'replace',
        defaultClient: prev.ui?.client,
      });
      if (syncOutcome) {
        fvuRec.code = syncOutcome.resolvedCode;
        fvuRec.targetCode = syncOutcome.resolvedCode;
        fvuRec.targetFy = syncOutcome.resolvedFy;
        fvuRec.targetQuarter = syncOutcome.resolvedQ;
        resolvedClientCode = syncOutcome.resolvedCode;
        if (syncOutcome.autoCreatedDeductor) {
          deductors = [syncOutcome.autoCreatedDeductor, ...deductors];
          const syncedPair = syncClientsAndDeductors(deductors, clients);
          deductors = syncedPair.deductors;
          clients = syncedPair.clients;
          createdIds.push({ collection: 'deductors', id: syncOutcome.autoCreatedDeductor.code });
        }
        const recExists = records.some((r) => r.id === syncOutcome.filingRecord.id);
        records = recExists
          ? records.map((r) => (r.id === syncOutcome.filingRecord.id ? syncOutcome.filingRecord : r))
          : [syncOutcome.filingRecord, ...records];
        if (!recExists) createdIds.push({ collection: 'records', id: syncOutcome.filingRecord.id });
        destination = {
          suiteId: 'tds',
          subTab: 'filing',
          clientCode: syncOutcome.resolvedCode,
          fy: syncOutcome.resolvedFy,
          act: session.applicableAct,
          quarter: syncOutcome.resolvedQ,
          form: syncOutcome.normalizedForm,
          recordId: syncOutcome.recordId,
          label: `TDS Filing (${syncOutcome.normalizedForm} · ${syncOutcome.resolvedQ})`,
        };
      } else {
        destination = {
          suiteId: 'tds',
          subTab: 'fvu',
          clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
          fy: effectiveFy,
          act: session.applicableAct,
          label: 'TDS FVU / RPU Inspector',
        };
      }
      fvuRecords.unshift(fvuRec);
      createdIds.push({ collection: 'fvuRecords', id: fvuRec.id });
      importedCount += fvuRec.deducteeCount + fvuRec.challanCount;
      createdSummary.push(`TDS Mapped Import: ${fvuRec.deducteeCount} deductees, ${fvuRec.challanCount} challans`);
    } else {
      importedCount = 1;
      createdSummary.push(`TDS Staging Document archived (${session.fileName})`);
      destination = {
        suiteId: 'tds',
        subTab: 'fvu',
        clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
        fy: effectiveFy,
        act: session.applicableAct,
        label: 'TDS FVU / RPU Inspector',
      };
    }
  } else if (session.targetSuite === 'gst' && selectedRows.length > 0) {
    let totalTaxable = 0;
    let totalTax = 0;
    let reconCount = 0;
    let sampleGstin = '';
    selectedRows.forEach((row, idx) => {
      const d = row.data;
      const gstin = String(d.gstin || d.supplierGstin || '').toUpperCase().trim();
      if (!sampleGstin && okGstin(gstin)) sampleGstin = gstin;
      const taxable = Math.abs(Number(d.taxableValue || d.amount || d.debit || d.credit || 0));
      const taxAmt = Math.abs(Number(d.taxAmount || d.igst || d.cgst || d.itc || 0));
      totalTaxable += taxable;
      totalTax += taxAmt;
      const invNo = String(d.voucherNo || d.invoiceNo || '').trim();
      if (gstin || invNo) {
        const recId = `g2b-u-${uid()}`;
        const item: Gst2bReconItem = {
          id: recId,
          code: resolvedClientCode,
          fy: effectiveFy,
          period: String(d.period || 'Imported'),
          supplierName: String(d.ledgerName || d.particulars || d.clientName || `Supplier ${idx + 1}`),
          supplierGstin: gstin,
          invoiceNo: invNo || `INV-${idx + 1}`,
          invoiceDate: String(d.date || todayISO()).slice(0, 10),
          booksItc: taxAmt,
          gstr2bItc: taxAmt,
          status: 'Matched',
          remarks: `Imported via Universal Importer (${batchId})`,
        };
        gstRecon.unshift(item);
        createdIds.push({ collection: 'gstRecon', id: recId });
        reconCount++;
        importedCount++;
      }
    });
    const retId = `gret-u-${uid()}`;
    const gstRet: GstReturnRecord = {
      id: retId,
      code: resolvedClientCode,
      fy: effectiveFy,
      gstin: sampleGstin || (clients.find((c) => c.code === resolvedClientCode)?.gstin || ''),
      period: 'Imported Batch',
      returnType: reconCount > 0 ? 'GSTR-2B' : 'GSTR-1',
      dueDate: todayISO(),
      filedDate: '',
      arn: '',
      taxableValue: totalTaxable,
      outputTax: reconCount > 0 ? 0 : totalTax,
      itcClaimed: reconCount > 0 ? totalTax : 0,
      cashPaid: 0,
      status: 'Data Pending',
      remarks: `${selectedRows.length} tabular row(s) from ${session.fileName}`,
    };
    gstReturns.unshift(gstRet);
    createdIds.push({ collection: 'gstReturns', id: retId });
    if (importedCount === 0) importedCount = 1;
    const gImpId = `gimp-u-${uid()}`;
    const gImp: GstJsonImportRecord = {
      id: gImpId,
      timestamp: new Date().toISOString(),
      fileName: session.fileName,
      code: resolvedClientCode,
      gstin: gstRet.gstin,
      formType: gstRet.returnType,
      period: gstRet.period,
      mappedCount: selectedRows.length,
      unmappedFields: session.unmappedData.map((u) => ({ path: u.keyPath, valueSummary: u.valuePreview })),
      summary: `Tabular GST import: ${selectedRows.length} rows -> ${gstRet.returnType}`,
    };
    gstImports.unshift(gImp);
    createdIds.push({ collection: 'gstImports', id: gImpId });
    createdSummary.push(`GST: ${reconCount} recon line(s), 1 return entry (${gstRet.returnType})`);
    destination = {
      suiteId: 'gst',
      subTab: reconCount > 0 ? 'workspace' : 'returns_hub',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: reconCount > 0 ? 'GST 2B Recon & Register' : 'GST Returns Hub',
    };
  } else if (session.targetSuite === 'incometax' && selectedRows.length > 0) {
    let salary = 0;
    let pgbp = 0;
    let cg = 0;
    let other = 0;
    let tdsAmt = 0;
    let pan = '';
    selectedRows.forEach((row) => {
      const d = row.data;
      if (!pan && okPan(String(d.pan || ''))) pan = String(d.pan).toUpperCase();
      const amt = Math.abs(Number(d.amount || d.credit || d.debit || 0));
      const tdsVal = Math.abs(Number(d.tdsAmount || d.taxAmount || 0));
      tdsAmt += tdsVal;
      const desc = String(d.particulars || d.ledgerName || '').toLowerCase();
      if (/salary|192|payroll/.test(desc)) salary += amt;
      else if (/capital|ltcg|stcg|gain|equity|property/.test(desc)) cg += amt;
      else if (/interest|dividend|other|fd|commission/.test(desc)) other += amt;
      else pgbp += amt;
    });
    const grossTotal = salary + pgbp + cg + other;
    const compId = `comp-u-${uid()}`;
    const compRec: TaxComputationRecord = {
      id: compId,
      code: resolvedClientCode,
      fy: effectiveFy,
      assesseeName:
        clients.find((c) => c.code === resolvedClientCode)?.name || resolvedClientCode,
      pan,
      category: 'Individual (<60)',
      salaryIncome: salary,
      housePropertyIncome: 0,
      businessIncome: pgbp,
      capitalGains: cg,
      otherSources: other,
      deductions80C: 0,
      deductions80D: 0,
      deductionsOther: 0,
      tdsAndAdvanceTax: tdsAmt,
      recommendedRegime: 'New',
      oldRegimeTax: 0,
      newRegimeTax: 0,
      notes: `Mapped from ${session.fileName} (${selectedRows.length} rows)`,
      updatedAt: new Date().toISOString(),
    };
    taxComputations.unshift(compRec);
    createdIds.push({ collection: 'taxComputations', id: compId });
    const impId = `itimp-u-${uid()}`;
    const impLog: ItImportedRecord = {
      id: impId,
      timestamp: new Date().toISOString(),
      docType: 'PrefilledITR',
      fileName: session.fileName,
      code: resolvedClientCode,
      pan,
      ay: ayOf(effectiveFy),
      fy: effectiveFy,
      mappedFieldsCount: selectedRows.length,
      summary: `Tabular IT import (${session.applicableAct} Act): Gross ₹${grossTotal.toLocaleString('en-IN')}, TDS ₹${tdsAmt.toLocaleString('en-IN')}`,
      mappedSummary: [
        { field: 'Gross Income', target: 'Tax Computation', value: String(grossTotal) },
        { field: 'TDS Credit', target: '26AS / Pre-paid', value: String(tdsAmt) },
      ],
      unmappedData: session.unmappedData,
      linkedDocumentId: docId,
      linkedCompId: compId,
    };
    itImports.unshift(impLog);
    createdIds.push({ collection: 'itImports', id: impId });
    importedCount = selectedRows.length;
    createdSummary.push(`Income Tax (${session.applicableAct} Act): ${selectedRows.length} row(s) mapped into Tax Computation`);
    destination = {
      suiteId: 'incometax',
      subTab: 'tracker',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label: 'IT Computation & 26AS Tracker',
    };
  } else {
    importedCount = 1;
    createdSummary.push(`Vault Document archived (${session.fileName})`);
    const fallbackSuite =
      session.targetSuite && session.targetSuite !== 'welcome' ? session.targetSuite : 'utilities';
    const fallbackSubTabMap: Partial<Record<SuiteId, string>> = {
      gst: 'returns_hub',
      incometax: 'imports',
      tds: 'fvu',
      accounting: 'vouchers',
      banking: 'import',
      payroll: 'employees',
      audit: 'workpapers',
      proformas: 'saved',
      mis: 'dashboard',
      utilities: 'vault',
      updates: 'overview',
    };
    destination = {
      suiteId: fallbackSuite,
      subTab: fallbackSubTabMap[fallbackSuite] || 'dashboard',
      clientCode: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
      fy: effectiveFy,
      act: session.applicableAct,
      label:
        fallbackSuite === 'utilities'
          ? 'Records Storage Vault'
          : `Open ${fallbackSuite.toUpperCase()} Workspace`,
    };
  }

  const batch: UniversalImportBatchRecord = {
    id: batchId,
    sessionId: session.sessionId,
    timestamp: new Date().toISOString(),
    code: resolvedClientCode,
    fy: effectiveFy,
    act: session.applicableAct,
    targetSuite: session.targetSuite,
    docType: session.detectedDocType,
    sourceFormat: session.sourceFormat,
    fileName: session.fileName,
    fileSizeBytes: session.fileSizeBytes,
    totalExtracted: session.rows.length,
    importedCount,
    skippedDuplicates,
    unmappedCount: session.unmappedData.length,
    reversible: true,
    createdIds,
    linkedDocumentId: docId,
    summary: createdSummary.join(' · ') || `Committed ${session.fileName}`,
  };

  const histItem: ImportExportHistoryItem = {
    id: histId,
    timestamp: batch.timestamp,
    direction: 'Import',
    suite: vaultDoc.suite as ImportExportHistoryItem['suite'],
    format: session.sourceFormat === 'XML' ? 'XML' : session.sourceFormat === 'JSON' ? 'JSON' : 'XLSX',
    fileName: session.fileName,
    recordCount: importedCount,
    status: 'Success',
    notes: `${batch.summary} [Batch ${batchId}]`,
  };

  const baseCommittedState: AppState = {
    ...prev,
    accountGroups,
    ledgerAccounts,
    accountingVouchers,
    fixedAssets,
    accountingImports,
    bankAccounts,
    bankStatementLines,
    gstReturns,
    gstRecon,
    gstImports,
    itrFilings,
    taxComputations,
    itImports,
    reconItems,
    fvuRecords,
    records,
    deductors,
    payrollEmployees,
    auditWorkpapers,
    proformaRecords,
    clients,
    documents,
    universalImportBatches: [batch, ...(prev.universalImportBatches || [])].slice(0, 80),
    importHistory: [histItem, ...(prev.importHistory || [])].slice(0, 100),
    ui: {
      ...(prev.ui || ({} as AppState['ui'])),
      fy: effectiveFy || prev.ui?.fy || '2026-27',
      ty: tyOf(effectiveFy || prev.ui?.fy || '2026-27'),
      yearMode: session.applicableAct === '2025' ? 'ty' : prev.ui?.yearMode || 'fy',
      ...(destination.quarter ? { qtab: destination.quarter } : {}),
      ...(resolvedClientCode && resolvedClientCode !== 'GENERAL' ? { client: resolvedClientCode } : {}),
    },
    auditLogs: [
      {
        id: uid(),
        timestamp: batch.timestamp,
        module: 'Universal Import' as const,
        summary: `${batch.fileName} -> ${destination.label} (${batch.importedCount} imported, batch ${batchId})`,
        code: resolvedClientCode,
      },
      ...(prev.auditLogs || []),
    ].slice(0, 200),
  };

  const hintPan =
    session.itParsed?.clientProfile?.pan || session.itParsed?.importLog?.pan || undefined;
  const hintTan = session.fvuParsed?.tan || undefined;
  const hintGstin = session.gstParsed?.importRecord?.gstin || undefined;
  const hintEntityName =
    session.xmlReport?.companyName || session.itParsed?.clientProfile?.name || undefined;

  const centralReg = registerRecognizedUploadIntoState(baseCommittedState, {
    fileName: session.fileName,
    mimeType:
      session.sourceFormat === 'JSON'
        ? 'application/json'
        : session.sourceFormat === 'XML'
        ? 'application/xml'
        : 'application/octet-stream',
    fileSizeBytes: session.fileSizeBytes,
    textSample: session.rawTextPreview,
    originSuiteId: destination.suiteId,
    sourceUploader: 'Universal Data Importer',
    clientCodeHint: resolvedClientCode !== 'GENERAL' ? resolvedClientCode : undefined,
    fyHint: effectiveFy,
    linkedLegacyDocId: docId,
    actorName: actor,
    hints: {
      pan: hintPan,
      tan: hintTan,
      gstin: hintGstin,
      entityName: hintEntityName,
    },
  });

  const nextState: AppState = {
    ...centralReg.nextState,
    ui: {
      ...centralReg.nextState.ui,
      client:
        resolvedClientCode && resolvedClientCode !== 'GENERAL'
          ? resolvedClientCode
          : centralReg.resolvedClient.code,
    },
  };

  return {
    nextState,
    batch,
    destination: {
      ...destination,
      clientCode: destination.clientCode || centralReg.resolvedClient.code,
    },
    reconciliation: {
      totalRowsInFile: session.rows.length,
      selectedRows: selectedRows.length,
      importedCount,
      skippedDuplicates,
      createdCollectionsSummary: createdSummary,
    },
  };
}

/**
 * Fully rolls back a committed Universal Import Batch using recorded createdIds.
 */
export function rollbackUniversalImportBatch(
  prev: AppState,
  batchId: string,
  reason = 'Rolled back by authorized operator',
  actor = 'Practice Admin'
): AppState {
  const batch = (prev.universalImportBatches || []).find((b) => b.id === batchId);
  if (!batch || batch.rolledBackAt) return prev;

  const idsByCollection = new Map<string, Set<string>>();
  batch.createdIds.forEach((c) => {
    const set = idsByCollection.get(c.collection) || new Set<string>();
    set.add(c.id);
    idsByCollection.set(c.collection, set);
  });

  const filterOut = <T extends { id: string }>(arr: T[] | undefined, col: string): T[] => {
    const set = idsByCollection.get(col);
    if (!set || set.size === 0) return arr || [];
    return (arr || []).filter((item) => !set.has(item.id));
  };

  return {
    ...prev,
    documents: filterOut(prev.documents, 'documents'),
    accountGroups: filterOut(prev.accountGroups, 'accountGroups'),
    ledgerAccounts: filterOut(prev.ledgerAccounts, 'ledgerAccounts'),
    accountingVouchers: filterOut(prev.accountingVouchers, 'accountingVouchers'),
    fixedAssets: filterOut(prev.fixedAssets, 'fixedAssets'),
    accountingImports: filterOut(prev.accountingImports, 'accountingImports'),
    bankAccounts: filterOut(prev.bankAccounts, 'bankAccounts'),
    bankStatementLines: filterOut(prev.bankStatementLines, 'bankStatementLines'),
    gstReturns: filterOut(prev.gstReturns, 'gstReturns'),
    gstRecon: filterOut(prev.gstRecon, 'gstRecon'),
    gstImports: filterOut(prev.gstImports, 'gstImports'),
    itrFilings: filterOut(prev.itrFilings, 'itrFilings'),
    taxComputations: filterOut(prev.taxComputations, 'taxComputations'),
    itImports: filterOut(prev.itImports, 'itImports'),
    reconItems: filterOut(prev.reconItems, 'reconItems'),
    fvuRecords: filterOut(prev.fvuRecords, 'fvuRecords'),
    records: filterOut(prev.records, 'records'),
    deductors: (prev.deductors || []).filter((d) => !idsByCollection.get('deductors')?.has(d.code)),
    payrollEmployees: filterOut(prev.payrollEmployees, 'payrollEmployees'),
    auditWorkpapers: filterOut(prev.auditWorkpapers, 'auditWorkpapers'),
    proformaRecords: filterOut(prev.proformaRecords, 'proformaRecords'),
    clients: (prev.clients || []).filter(
      (c) => !(idsByCollection.get('clients')?.has(c.code) || idsByCollection.get('clients')?.has(c.clientId))
    ),
    universalImportBatches: (prev.universalImportBatches || []).map((b) =>
      b.id === batchId
        ? { ...b, rolledBackAt: new Date().toISOString(), rolledBackReason: `${reason} (${actor})` }
        : b
    ),
    auditLogs: [
      {
        id: uid(),
        timestamp: new Date().toISOString(),
        module: 'Universal Import' as const,
        summary: `Rolled back batch ${batchId} (${batch.fileName}) — ${reason}`,
        code: batch.code,
      },
      ...(prev.auditLogs || []),
    ].slice(0, 200),
  };
}
