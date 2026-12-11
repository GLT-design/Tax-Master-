import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  AppState,
  CanonicalItrFormId,
  ClientMaster,
  ComplianceDocument,
  ConfidenceLevel,
  DocumentAisCategoryLine,
  DocumentAisExtract,
  DocumentBankStatementExtract,
  DocumentBatchRecord,
  DocumentExtractedFinancialSummary,
  DocumentExtractedTable,
  DocumentExtractionQualityReport,
  DocumentForm16AExtract,
  DocumentForm16Extract,
  DocumentForm168Extract,
  DocumentForm26AsExtract,
  DocumentForm26AsPartARow,
  DocumentForm26AsPartCRow,
  DocumentIntelligenceCategory,
  DocumentIntelligenceRecord,
  DocumentInterpretedTransaction,
  DocumentItrExtract,
  DocumentManualCorrection,
  DocumentPanExtract,
  DocumentProcessingErrorEntry,
  DocumentReconciliationItem,
  DocumentSupportingExtract,
  DocumentTisExtract,
  ItImportedRecord,
  ItrFilingRecord,
  ItrFormType,
  NullableFinancial,
  TaxChallan280Record,
  TaxComputationRecord,
} from '../types';
import { ayOf, is2025Act, todayISO, tyOf, uid } from './tds';
import { parseIncomeTaxImportFile } from './parsers';
import {
  computeCanonicalReturnTaxSummary,
  createEmptyCanonicalItrReturn,
  inspectItrFileStructure,
} from './itrPrefillPipeline';
import { computeOldVsNewTax } from './practiceSuites';
import { decodeUploadedTextBuffer } from './xmlFinancialEngine';
import {
  detectTrueFormatSignature,
  extractHtmlTablesAndText,
  extractPdfViaPdfjs,
  extractWordDocumentContent,
  mapSpreadsheetHeadersToSemanticFields,
} from './documentSemanticMapper';
import {
  buildInterpretedTransactionsFromExtracts,
  buildQualityReportForDocument,
  classifyDocumentCategoryAdaptive,
  extractStructuredXmlContent,
  parseAisAdaptive,
  parseDelimitedGrid,
  parseForm16AAdaptive,
  parseForm16Adaptive,
  parseForm168Adaptive,
  parseForm26AsAdaptive,
  parseSupportingDocumentAdaptive,
  parseTisAdaptive,
} from './documentProfileParsers';

export const DOC_INTEL_PARSER_VERSION = 'DI-2026.12.2';

const PAN_REGEX = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/g;
const TAN_REGEX = /\b([A-Z]{4}[0-9]{5}[A-Z])\b/g;
const GSTIN_REGEX = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const DISALLOWED_EXECUTABLE_EXTS = new Set(['exe', 'bat', 'cmd', 'msi', 'sh', 'ps1', 'vbs', 'dll', 'scr', 'com', 'js']);

export interface UploadedRawFileInput {
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  buffer: ArrayBuffer;
  previewDataUrl?: string;
  password?: string;
}

export interface BatchProcessOptions {
  selectedClientCode?: string;
  defaultFy?: string;
  defaultAy?: string;
  categoryOverride?: DocumentIntelligenceCategory | 'AUTO';
  uploaderName: string;
  clients?: ClientMaster[];
  existingRecords?: DocumentIntelligenceRecord[];
  passwordsByFile?: Record<string, string>;
  ocrFallback?: (params: {
    fileName: string;
    mimeType: string;
    buffer: ArrayBuffer;
    textHint?: string;
  }) => Promise<{
    text?: string;
    rows?: Array<Record<string, unknown>>;
    summary?: string;
    detectedPan?: string;
    detectedTan?: string;
    detectedPeriod?: string;
  } | null>;
}

export interface BatchProcessOutput {
  batch: DocumentBatchRecord;
  newRecords: DocumentIntelligenceRecord[];
  errorEntries: DocumentProcessingErrorEntry[];
  reconciliations: DocumentReconciliationItem[];
}

export function formatFinancialValue(value: NullableFinancial | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Not Available';
  }
  return `₹ ${Math.round(value).toLocaleString('en-IN')}`;
}

export function emptyFinancialSummary(): DocumentExtractedFinancialSummary {
  return {
    salaryIncome: null,
    housePropertyIncome: null,
    businessIncome: null,
    capitalGainsIncome: null,
    otherSourcesIncome: null,
    interestIncome: null,
    dividendIncome: null,
    grossTotalIncome: null,
    chapterViaDeductions: null,
    taxableIncome: null,
    tdsAmount: null,
    tcsAmount: null,
    advanceSelfTax: null,
    totalTaxPaidOrCredit: null,
    totalTaxLiability: null,
    bankCreditsTotal: null,
    bankDebitsTotal: null,
  };
}

export async function computeBufferSha256(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  if (cryptoObj?.subtle) {
    try {
      const digest = await cryptoObj.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fall through
    }
  }
  // Fallback deterministic SHA-like digest when subtle crypto is unavailable
  try {
    const nodeCrypto = await import('node:crypto');
    return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
  } catch {
    let h1 = 0x811c9dc5;
    let h2 = 0xdeadbeef;
    for (let i = 0; i < bytes.length; i++) {
      h1 ^= bytes[i];
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (bytes[i] + i) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`.padEnd(64, '0');
  }
}

function getExt(fileName: string): string {
  const clean = fileName.split(/[\\/]/).pop() || fileName;
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

function sanitizeStoredFileName(docId: string, originalFileName: string): string {
  const base = originalFileName.split(/[\\/]/).pop() || 'document';
  const safeBase = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${docId}__${safeBase}`;
}

function normalizeYearPair(rawAy?: string | null, rawFy?: string | null, fallbackFy?: string): {
  ay: string | null;
  fy: string | null;
  taxYear: string | null;
  governingAct: 'ACT_1961' | 'ACT_2025' | null;
} {
  let fy = rawFy ? rawFy.trim() : null;
  let ay = rawAy ? rawAy.trim() : null;

  const normalizeFourTwo = (val: string): string | null => {
    const m = val.match(/(20\d{2})\s*[-–/]\s*(\d{2,4})/);
    if (!m) return null;
    const start = Number(m[1]);
    const endRaw = m[2].length === 4 ? Number(m[2]) % 100 : Number(m[2]);
    if (Number.isNaN(start) || Number.isNaN(endRaw)) return null;
    return `${start}-${String(endRaw).padStart(2, '0')}`;
  };

  if (ay) ay = normalizeFourTwo(ay);
  if (fy) fy = normalizeFourTwo(fy);

  if (!fy && ay) {
    const start = Number(ay.slice(0, 4)) - 1;
    if (!Number.isNaN(start)) {
      fy = `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
    }
  }
  if (!ay && fy) {
    ay = ayOf(fy);
  }
  if (!fy && fallbackFy) {
    const startYear = Number(fallbackFy.slice(0, 4));
    if (!Number.isNaN(startYear)) {
      // Do not fabricate FY onto extracted metadata if caller passed none; fallback only if needed later
    }
  }

  const refYear = fy || ay;
  let taxYear: string | null = null;
  let governingAct: 'ACT_1961' | 'ACT_2025' | null = null;
  if (fy) {
    const startY = Number(fy.slice(0, 4));
    if (startY >= 2026 || is2025Act(fy, 'fy')) {
      governingAct = 'ACT_2025';
      taxYear = tyOf(fy);
    } else {
      governingAct = 'ACT_1961';
    }
  } else if (refYear) {
    const startY = Number(refYear.slice(0, 4));
    governingAct = startY >= 2027 ? 'ACT_2025' : 'ACT_1961';
    if (governingAct === 'ACT_2025') {
      taxYear = tyOf(fy || `${startY - 1}-${String(startY % 100).padStart(2, '0')}`);
    }
  }

  return { ay, fy, taxYear, governingAct };
}

function parseStrictNumber(v: unknown): NullableFinancial {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[₹,\s]/g, '').trim();
    if (!cleaned || /^n\/?a$/i.test(cleaned) || cleaned === '-' || cleaned === '--') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function firstPresentNumber(...values: unknown[]): NullableFinancial {
  for (const v of values) {
    const parsed = parseStrictNumber(v);
    if (parsed !== null) return parsed;
  }
  return null;
}

function extractRegexYearMetadata(text: string): { ay: string | null; fy: string | null } {
  const ayMatch = text.match(/(?:Assessment\s*Year|A\.?\s*Y\.?)\s*[:\-]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const fyMatch = text.match(/(?:Financial\s*Year|F\.?\s*Y\.?|Previous\s*Year)\s*[:\-]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const tyMatch = text.match(/(?:Tax\s*Year|T\.?\s*Y\.?)\s*[:\-]?\s*(20\d{2}\s*[-–/]\s*\d{2,4})/i);
  const norm = normalizeYearPair(ayMatch?.[1] || null, fyMatch?.[1] || tyMatch?.[1] || null);
  return { ay: norm.ay, fy: norm.fy };
}

function extractPanFromText(text: string): string | null {
  const m = text.toUpperCase().match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/);
  return m ? m[0] : null;
}

function extractTanFromText(text: string): string | null {
  const m = text.toUpperCase().match(/\b[A-Z]{4}[0-9]{5}[A-Z]\b/);
  return m ? m[0] : null;
}

function extractGstinFromText(text: string): string | null {
  const m = text.toUpperCase().match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
  return m ? m[0] : null;
}

/**
 * Pure PDF text extractor working in both Node.js and Vite browser runtimes.
 * Decompresses FlateDecode streams via standard Web DecompressionStream / zlib
 * and parses PDF literal strings (Tj/TJ) + hex strings cleanly.
 */
async function inflatePdfStream(bytes: Uint8Array): Promise<string | null> {
  // Try standard DecompressionStream('deflate') (Web & Node >= 18)
  if (typeof DecompressionStream !== 'undefined') {
    for (const fmt of ['deflate', 'deflate-raw'] as const) {
      try {
        const ds = new DecompressionStream(fmt);
        const writer = ds.writable.getWriter();
        void writer.write(bytes.slice()).then(() => writer.close()).catch(() => {});
        const out = await new Response(ds.readable).arrayBuffer();
        return new TextDecoder('latin1').decode(out);
      } catch {
        // try next
      }
    }
  }
  // Node zlib fallback
  try {
    const zlib = await import('node:zlib');
    try {
      return zlib.inflateSync(bytes).toString('latin1');
    } catch {
      return zlib.inflateRawSync(bytes).toString('latin1');
    }
  } catch {
    return null;
  }
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';
  if (clean.length >= 4 && clean.toUpperCase().startsWith('FEFF')) {
    let out = '';
    for (let i = 4; i + 3 < clean.length; i += 4) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    }
    return out;
  }
  let out = '';
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
    else if (code === 10 || code === 13 || code === 9) out += ' ';
  }
  return out;
}

function extractOperatorsFromPdfContent(content: string): string[] {
  const chunks: string[] = [];
  // Match BT ... ET blocks or standalone Tj / TJ operators
  const litRe = /\(((?:\\.|[^\\()])*)\)\s*Tj/g;
  const arrRe = /\[((?:[^[\]]|\((?:\\.|[^\\()])*\))*)\]\s*TJ/g;
  const hexRe = /<([0-9A-Fa-f\s]+)>\s*Tj/g;

  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    let lineText = '';
    let m: RegExpExecArray | null;
    litRe.lastIndex = 0;
    while ((m = litRe.exec(line)) !== null) {
      lineText += decodePdfLiteralString(m[1]);
    }
    arrRe.lastIndex = 0;
    while ((m = arrRe.exec(line)) !== null) {
      const inner = m[1];
      const innerLit = /\(((?:\\.|[^\\()])*)\)/g;
      let im: RegExpExecArray | null;
      while ((im = innerLit.exec(inner)) !== null) {
        lineText += decodePdfLiteralString(im[1]);
      }
      const innerHex = /<([0-9A-Fa-f\s]+)>/g;
      while ((im = innerHex.exec(inner)) !== null) {
        lineText += decodePdfHexString(im[1]);
      }
    }
    hexRe.lastIndex = 0;
    while ((m = hexRe.exec(line)) !== null) {
      lineText += decodePdfHexString(m[1]);
    }
    const trimmed = lineText.replace(/\s+/g, ' ').trim();
    if (trimmed) chunks.push(trimmed);
  }

  // Also preserve multi-line TJ/Tj text when single lines didn't terminate on operator
  if (chunks.length === 0) {
    let m: RegExpExecArray | null;
    litRe.lastIndex = 0;
    while ((m = litRe.exec(content)) !== null) {
      const t = decodePdfLiteralString(m[1]).trim();
      if (t) chunks.push(t);
    }
    arrRe.lastIndex = 0;
    while ((m = arrRe.exec(content)) !== null) {
      const innerLit = /\(((?:\\.|[^\\()])*)\)/g;
      let part = '';
      let im: RegExpExecArray | null;
      while ((im = innerLit.exec(m[1])) !== null) {
        part += decodePdfLiteralString(im[1]);
      }
      if (part.trim()) chunks.push(part.trim());
    }
  }
  return chunks;
}

export async function extractPdfTextBestEffort(buffer: ArrayBuffer): Promise<{
  isValidPdfHeader: boolean;
  text: string;
  isScannedOrImage: boolean;
  pageCountEstimate: number;
}> {
  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);
  const isValidPdfHeader = latin1.slice(0, 16).includes('%PDF-');
  if (!isValidPdfHeader) {
    return { isValidPdfHeader: false, text: '', isScannedOrImage: false, pageCountEstimate: 0 };
  }

  const pageMatches = latin1.match(/\/Type\s*\/Page\b/g);
  const pageCountEstimate = Math.max(1, pageMatches?.length || 1);
  const hasImageObjects = /\/Subtype\s*\/Image\b/.test(latin1);

  const collected: string[] = [];

  // 1. Direct uncompressed content operators
  collected.push(...extractOperatorsFromPdfContent(latin1));

  // 2. Compressed /FlateDecode streams
  let cursor = 0;
  while (cursor < latin1.length) {
    const streamIdx = latin1.indexOf('stream', cursor);
    if (streamIdx < 0) break;
    let dataStart = streamIdx + 6;
    if (latin1[dataStart] === '\r' && latin1[dataStart + 1] === '\n') dataStart += 2;
    else if (latin1[dataStart] === '\n' || latin1[dataStart] === '\r') dataStart += 1;
    const endIdx = latin1.indexOf('endstream', dataStart);
    if (endIdx < 0) break;

    const dictWindow = latin1.slice(Math.max(0, streamIdx - 280), streamIdx);
    const isImageStream = /\/Subtype\s*\/Image\b/.test(dictWindow);
    if (!isImageStream && /FlateDecode/i.test(dictWindow)) {
      let dataEnd = endIdx;
      while (dataEnd > dataStart && (latin1[dataEnd - 1] === '\n' || latin1[dataEnd - 1] === '\r')) {
        dataEnd -= 1;
      }
      if (dataEnd > dataStart && dataEnd - dataStart < 4_000_000) {
        const inflated = await inflatePdfStream(bytes.slice(dataStart, dataEnd));
        if (inflated) {
          const ops = extractOperatorsFromPdfContent(inflated);
          if (ops.length > 0) collected.push(...ops);
        }
      }
    }
    cursor = endIdx + 9;
  }

  const combined = collected.join('\n').trim();
  const isScannedOrImage = combined.length < 20;
  return {
    isValidPdfHeader: true,
    text: combined,
    isScannedOrImage,
    pageCountEstimate,
  };
}

function classifyDocumentCategoryFromHints(params: {
  fileName: string;
  text: string;
  jsonObj?: Record<string, any> | null;
  categoryOverride?: DocumentIntelligenceCategory | 'AUTO';
}): { category: DocumentIntelligenceCategory; confidence: ConfidenceLevel } {
  if (params.categoryOverride && params.categoryOverride !== 'AUTO') {
    return { category: params.categoryOverride, confidence: 'High' };
  }

  const lowerName = params.fileName.toLowerCase();
  const textUpper = params.text.toUpperCase();
  const obj = params.jsonObj;

  // Content-first detection for JSON
  if (obj && typeof obj === 'object') {
    if (obj.ITR && typeof obj.ITR === 'object') {
      const hasAck = Boolean(obj.ITR[Object.keys(obj.ITR)[0]]?.Verification?.AckNo || obj.ackNo);
      return { category: hasAck ? 'FiledITR' : 'PrefilledITR', confidence: 'High' };
    }
    if (obj.TIS || obj.tisCategories || obj.tisSummary || obj.derivedValue !== undefined) {
      return { category: 'TIS', confidence: 'High' };
    }
    if (
      obj.sftDetails ||
      obj.sftInformation ||
      obj.tdsTcsDetails ||
      obj.tdsInformation ||
      obj.tdsTcsSummary ||
      obj.aisCategories ||
      obj.informationCategories ||
      obj.aisData ||
      obj.AIS ||
      (Array.isArray(obj.records) && obj.records.some((r: any) => r?.informationCode || r?.sftCode || r?.sourceName))
    ) {
      return { category: 'AIS', confidence: 'High' };
    }
    if (obj.form26as || obj.partA || obj.partB || obj.partC || obj.tdsonSalary || obj.tdsonOtherThanSalary || (obj.tdsDetails && obj.challans)) {
      return { category: 'Form26AS', confidence: 'High' };
    }
    if (obj.grossSalarySec17_1 !== undefined || obj.form16 !== undefined || obj.certificateNo !== undefined) {
      return { category: 'Form16', confidence: 'High' };
    }
    if (obj.transactions || obj.bankName || obj.accountNumber) {
      return { category: 'BankStatement', confidence: 'High' };
    }
    if (obj.gstin && (obj.b2b || obj.gstr1 || obj.gstr2b || obj.gstr3b)) {
      return { category: 'GSTStatement', confidence: 'High' };
    }
    if (obj.pan && (obj.salary !== undefined || obj.totalIncome !== undefined || obj.grossTotalIncome !== undefined || obj.form)) {
      return { category: 'PrefilledITR', confidence: 'Medium' };
    }
  }

  // Content-first detection for text / PDF / Excel
  if (textUpper.includes('ANNUAL INFORMATION STATEMENT') || /\bAIS\b/.test(textUpper) && textUpper.includes('TAXPAYER')) {
    return { category: 'AIS', confidence: 'High' };
  }
  if (textUpper.includes('TAXPAYER INFORMATION SUMMARY') || /\bTIS\b/.test(textUpper) && textUpper.includes('PROCESSED VALUE')) {
    return { category: 'TIS', confidence: 'High' };
  }
  if (textUpper.includes('FORM 26AS') || textUpper.includes('ANNUAL TAX STATEMENT') || textUpper.includes('TRACES')) {
    return { category: 'Form26AS', confidence: 'High' };
  }
  if (textUpper.includes('FORM NO. 16A') || textUpper.includes('FORM 16A')) {
    return { category: 'Form16A', confidence: 'High' };
  }
  if (textUpper.includes('FORM NO. 16') || textUpper.includes('FORM 16') || textUpper.includes('CERTIFICATE UNDER SECTION 203')) {
    return { category: 'Form16', confidence: 'High' };
  }
  if (textUpper.includes('FORM NO. 3CD') || textUpper.includes('TAX AUDIT REPORT')) {
    return { category: 'Audit3CD', confidence: 'High' };
  }
  if (textUpper.includes('PERMANENT ACCOUNT NUMBER') || (textUpper.includes('INCOME TAX DEPARTMENT') && !textUpper.includes('ACKNOWLEDGEMENT'))) {
    return { category: 'PANCard', confidence: 'High' };
  }
  if (textUpper.includes('ACCOUNT STATEMENT') || textUpper.includes('OPENING BALANCE') && textUpper.includes('CLOSING BALANCE') || (textUpper.includes('IFSC') && textUpper.includes('DEBIT') && textUpper.includes('CREDIT'))) {
    return { category: 'BankStatement', confidence: 'High' };
  }
  if (textUpper.includes('GSTR-') || textUpper.includes('GOODS AND SERVICES TAX')) {
    return { category: 'GSTStatement', confidence: 'Medium' };
  }
  if (textUpper.includes('ITR-V') || textUpper.includes('INDIAN INCOME TAX RETURN') || textUpper.includes('ACKNOWLEDGEMENT NUMBER')) {
    return { category: 'FiledITR', confidence: 'Medium' };
  }

  // Filename heuristic fallback
  if (lowerName.includes('26as') || lowerName.includes('traces')) return { category: 'Form26AS', confidence: 'Medium' };
  if (lowerName.includes('tis')) return { category: 'TIS', confidence: 'Medium' };
  if (lowerName.includes('ais')) return { category: 'AIS', confidence: 'Medium' };
  if (lowerName.includes('16a')) return { category: 'Form16A', confidence: 'Medium' };
  if (lowerName.includes('form16') || lowerName.includes('form_16') || lowerName.includes('f16')) return { category: 'Form16', confidence: 'Medium' };
  if (lowerName.includes('bank') || lowerName.includes('stmt') || lowerName.includes('statement')) return { category: 'BankStatement', confidence: 'Medium' };
  if (lowerName.includes('pan')) return { category: 'PANCard', confidence: 'Medium' };
  if (lowerName.includes('3cd')) return { category: 'Audit3CD', confidence: 'Medium' };
  if (lowerName.includes('gst')) return { category: 'GSTStatement', confidence: 'Medium' };
  if (lowerName.includes('itr') || lowerName.includes('prefill')) return { category: 'PrefilledITR', confidence: 'Medium' };

  return { category: 'Other', confidence: 'Low' };
}

function parseAisJsonObject(obj: Record<string, any>, fallbackName?: string | null): {
  aisExtract: DocumentAisExtract;
  tisExtract?: DocumentTisExtract;
  financials: DocumentExtractedFinancialSummary;
} {
  const root = obj.aisData || obj.AIS || obj;
  const taxpayerInfo = root.taxpayerInfo || obj.taxpayerInfo || root.assessee || obj.assessee || {};
  const pan =
    (String(
      root.pan || obj.pan || taxpayerInfo.pan || taxpayerInfo.PAN || ''
    )
      .trim()
      .toUpperCase()) || null;
  const taxpayerName =
    (String(
      root.taxpayerName || root.nameOfAssessee || root.assesseeName || root.name || obj.taxpayerName || obj.nameOfAssessee || obj.name || taxpayerInfo.name || taxpayerInfo.taxpayerName || fallbackName || ''
    ).trim()) || null;

  const yearPair = normalizeYearPair(
    root.ay || root.assessmentYear || obj.ay || obj.assessmentYear || null,
    root.fy || root.financialYear || root.taxYear || obj.fy || obj.financialYear || null
  );

  const lines: DocumentAisCategoryLine[] = [];
  const pushLines = (arr: unknown, defaultCat: string) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const reportedAmount = firstPresentNumber(
        item.reportedValue,
        item.reportedAmount,
        item.amountPaid,
        item.amount,
        item.grossAmount,
        item.value,
        item.transactionAmount
      );
      const processedAmount = firstPresentNumber(
        item.processedValue,
        item.modifiedValue,
        item.acceptedValue,
        item.derivedValue,
        reportedAmount
      );
      const tdsOrTcsAmount = firstPresentNumber(
        item.tdsAmount,
        item.tcsAmount,
        item.tdsDeducted,
        item.taxDeducted,
        item.tds
      );
      lines.push({
        id: `ais-${uid()}`,
        category: String(item.category || item.infoCategory || defaultCat),
        informationCode: item.informationCode || item.infoCode || item.sftCode || item.sectionCode || undefined,
        description: String(item.description || item.informationDescription || item.nature || item.infoType || defaultCat),
        sourceName: String(item.sourceName || item.deductorName || item.reportingEntity || item.employerName || 'Reported Entity'),
        sourceTanOrPan: item.tan || item.deductorTan || item.reportingEntityPan || item.pan || undefined,
        reportedAmount,
        processedAmount,
        tdsOrTcsAmount,
        dateOfPaymentOrTxn: item.date || item.transactionDate || item.dateOfCredit || undefined,
        statusTag: item.status || item.feedbackStatus || 'Reported',
      });
    }
  };

  pushLines(root.tdsTcsDetails, 'TDS / TCS Information');
  pushLines(root.tdsInformation, 'TDS / TCS Information');
  pushLines(root.sftDetails, 'SFT Information');
  pushLines(root.sftInformation, 'SFT Information');
  pushLines(root.aisCategories, 'AIS Category');
  pushLines(root.informationCategories, 'AIS Information');
  pushLines(root.records, 'AIS Record');
  if (root.partB && typeof root.partB === 'object') {
    pushLines(root.partB.tdsTcsDetails, 'Part B — TDS / TCS');
    pushLines(root.partB.sftDetails, 'Part B — SFT');
    pushLines(root.partB.otherInformation, 'Part B — Other Info');
    pushLines(root.partB.demandAndRefund, 'Part B — Demand / Refund');
  }

  const sumMatching = (pred: (l: DocumentAisCategoryLine) => boolean): NullableFinancial => {
    const matched = lines.filter(pred);
    if (matched.length === 0) return null;
    let total = 0;
    let hasNum = false;
    for (const l of matched) {
      if (l.reportedAmount !== null) {
        total += l.reportedAmount;
        hasNum = true;
      }
    }
    return hasNum ? total : null;
  };

  const salaryReported = firstPresentNumber(
    root.Salary,
    root.salary,
    root.salaryIncome,
    obj.Salary,
    obj.salary,
    sumMatching((l) => /salary|192\b/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`))
  );
  const interestReported = firstPresentNumber(
    root.Interest,
    root.interest,
    root.interestIncome,
    obj.Interest,
    obj.interest,
    sumMatching((l) => /interest|\bint\b|194a|sft-005|sft-016|savings/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`))
  );
  const dividendReported = firstPresentNumber(
    root.Dividend,
    root.dividend,
    root.dividendIncome,
    obj.Dividend,
    obj.dividend,
    sumMatching((l) => /dividend|194\b/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`))
  );
  const securitiesReported = sumMatching((l) =>
    /securit|mutual fund|equity|sft-017|capital/i.test(`${l.category} ${l.description} ${l.informationCode || ''}`)
  );
  const gstTurnoverReported = sumMatching((l) => /gst|turnover|gstr/i.test(`${l.category} ${l.description}`));

  let totalTdsTcs = firstPresentNumber(
    root.TdsTotal,
    root.tdsTotal,
    root.totalTdsTcs,
    root.tdsTcsSummary?.totalTdsDeposited,
    root.tdsTcsSummary?.totalTds,
    obj.TdsTotal,
    obj.tdsTotal
  );
  if (totalTdsTcs === null && lines.length > 0) {
    const tdsNums = lines.map((l) => l.tdsOrTcsAmount).filter((x): x is number => x !== null);
    if (tdsNums.length > 0) totalTdsTcs = tdsNums.reduce((a, b) => a + b, 0);
  }

  let totalReportedGross = firstPresentNumber(root.totalReportedGross, root.totalIncome, obj.totalReportedGross);
  if (totalReportedGross === null && lines.length > 0) {
    const repNums = lines.map((l) => l.reportedAmount).filter((x): x is number => x !== null);
    if (repNums.length > 0) totalReportedGross = repNums.reduce((a, b) => a + b, 0);
  }

  const sftCount = Array.isArray(root.sftDetails)
    ? root.sftDetails.length
    : Array.isArray(root.sftInformation)
    ? root.sftInformation.length
    : lines.filter((l) => /sft/i.test(l.category) || /SFT/i.test(l.informationCode || '')).length;
  const tdsTcsCount = Array.isArray(root.tdsTcsDetails)
    ? root.tdsTcsDetails.length
    : lines.filter((l) => /tds|tcs|192|194/i.test(`${l.category} ${l.informationCode || ''}`)).length;

  const financials = emptyFinancialSummary();
  financials.salaryIncome = salaryReported;
  financials.interestIncome = interestReported;
  financials.dividendIncome = dividendReported;
  financials.otherSourcesIncome =
    interestReported !== null || dividendReported !== null
      ? (interestReported || 0) + (dividendReported || 0)
      : null;
  financials.capitalGainsIncome = securitiesReported;
  financials.grossTotalIncome = totalReportedGross;
  financials.tdsAmount = totalTdsTcs;
  financials.totalTaxPaidOrCredit = totalTdsTcs;

  const aisExtract: DocumentAisExtract = {
    taxpayerName,
    pan,
    ay: yearPair.ay,
    fy: yearPair.fy,
    partBFeedbackStatus: root.partBFeedbackStatus || null,
    sftCount,
    tdsTcsCount,
    totalReportedGross,
    totalTdsTcs,
    salaryReported,
    interestReported,
    dividendReported,
    securitiesReported,
    gstTurnoverReported,
    lines,
  };

  return { aisExtract, financials };
}

function parseTisJsonObject(obj: Record<string, any>, fallbackName?: string | null): {
  tisExtract: DocumentTisExtract;
  financials: DocumentExtractedFinancialSummary;
} {
  const root = obj.TIS || obj.tisSummary || obj;
  const taxpayerInfo = root.taxpayerInfo || obj.taxpayerInfo || {};
  const pan =
    (String(root.pan || obj.pan || taxpayerInfo.pan || '').trim().toUpperCase()) || null;
  const taxpayerName =
    (String(root.taxpayerName || root.name || taxpayerInfo.name || fallbackName || '').trim()) || null;
  const yearPair = normalizeYearPair(
    root.ay || root.assessmentYear || obj.ay || null,
    root.fy || root.financialYear || root.taxYear || obj.fy || null
  );

  const rawCats = Array.isArray(root.tisCategories)
    ? root.tisCategories
    : Array.isArray(root.categories)
    ? root.categories
    : Array.isArray(obj.tisCategories)
    ? obj.tisCategories
    : [];

  const categories: DocumentTisExtract['categories'] = rawCats.map((c: any) => ({
    category: String(c.category || c.description || c.head || 'Income Category'),
    reportedValue: firstPresentNumber(c.reportedValue, c.processedBySystem, c.amount),
    modifiedValue: firstPresentNumber(c.modifiedValue, c.acceptedValue),
    acceptedValue: firstPresentNumber(c.acceptedValue, c.derivedValue, c.modifiedValue, c.reportedValue),
  }));

  const findCat = (re: RegExp): NullableFinancial => {
    const m = categories.find((c: DocumentTisExtract['categories'][number]) => re.test(c.category));
    return m ? m.acceptedValue ?? m.reportedValue : null;
  };

  const salaryProcessed = firstPresentNumber(root.salary, root.salaryProcessed, findCat(/salary/i));
  const interestProcessed = firstPresentNumber(root.interest, root.interestProcessed, findCat(/interest/i));
  const dividendProcessed = firstPresentNumber(root.dividend, root.dividendProcessed, findCat(/dividend/i));
  const businessProcessed = firstPresentNumber(root.business, root.businessProcessed, findCat(/business|profession|44ad/i));
  const capitalGainsProcessed = firstPresentNumber(root.capitalGains, findCat(/capital|securities/i));
  const otherIncomeProcessed = firstPresentNumber(
    root.otherIncome,
    findCat(/other sources/i),
    interestProcessed !== null || dividendProcessed !== null ? (interestProcessed || 0) + (dividendProcessed || 0) : null
  );

  const catTotal =
    categories.length > 0
      ? categories.reduce((sum: number, c: DocumentTisExtract['categories'][number]) => sum + (c.acceptedValue ?? c.reportedValue ?? 0), 0)
      : null;

  const processedTotalIncome = firstPresentNumber(
    root.processedTotalIncome,
    root.derivedTotalIncome,
    root.totalIncome,
    catTotal
  );

  const financials = emptyFinancialSummary();
  financials.salaryIncome = salaryProcessed;
  financials.interestIncome = interestProcessed;
  financials.dividendIncome = dividendProcessed;
  financials.businessIncome = businessProcessed;
  financials.capitalGainsIncome = capitalGainsProcessed;
  financials.otherSourcesIncome = otherIncomeProcessed;
  financials.grossTotalIncome = processedTotalIncome;
  financials.taxableIncome = processedTotalIncome;

  return {
    tisExtract: {
      taxpayerName,
      pan,
      ay: yearPair.ay,
      fy: yearPair.fy,
      processedTotalIncome,
      derivedTotalIncome: firstPresentNumber(root.derivedTotalIncome, processedTotalIncome),
      salaryProcessed,
      interestProcessed,
      dividendProcessed,
      businessProcessed,
      capitalGainsProcessed,
      otherIncomeProcessed,
      categories,
    },
    financials,
  };
}

function parseForm26AsFromTextOrJson(params: {
  text?: string;
  jsonObj?: Record<string, any> | null;
}): {
  form26AsExtract: DocumentForm26AsExtract;
  financials: DocumentExtractedFinancialSummary;
} {
  const partARows: DocumentForm26AsPartARow[] = [];
  const partBCollectorRows: DocumentForm26AsPartARow[] = [];
  const partCChallanRows: DocumentForm26AsPartCRow[] = [];
  const partDRefunds: Array<{ ay: string; mode: string; amount: NullableFinancial; dateIssued?: string }> = [];

  let pan: string | null = null;
  let assesseeName: string | null = null;
  let ay: string | null = null;
  let fy: string | null = null;

  if (params.jsonObj) {
    const root = params.jsonObj.form26as || params.jsonObj;
    pan = (String(root.pan || root.PAN || '').trim().toUpperCase()) || null;
    assesseeName = (String(root.assesseeName || root.name || root.taxpayerName || '').trim()) || null;
    const yp = normalizeYearPair(root.ay || root.assessmentYear || null, root.fy || root.financialYear || null);
    ay = yp.ay;
    fy = yp.fy;

    const pA = Array.isArray(root.partA) ? root.partA : Array.isArray(root.tdsDetails) ? root.tdsDetails : [];
    for (const r of pA) {
      partARows.push({
        id: `26as-a-${uid()}`,
        deductorName: String(r.deductorName || r.name || 'Deductor'),
        deductorTan: String(r.deductorTan || r.tan || r.TAN || '').toUpperCase(),
        sectionCode: String(r.sectionCode || r.section || '194J'),
        transactionDate: r.transactionDate || r.date || undefined,
        amountPaidCredited: firstPresentNumber(r.amountPaidCredited, r.amountPaid, r.grossAmount, r.amount),
        taxDeducted: firstPresentNumber(r.taxDeducted, r.tdsDeducted, r.tds),
        tdsDeposited: firstPresentNumber(r.tdsDeposited, r.taxDeposited, r.taxDeducted, r.tds),
        bookingStatus: r.bookingStatus || 'F',
      });
    }

    const pB = Array.isArray(root.partB) ? root.partB : Array.isArray(root.tcsDetails) ? root.tcsDetails : [];
    for (const b of pB) {
      partBCollectorRows.push({
        id: `26as-b-${uid()}`,
        deductorName: String(b.collectorName || b.deductorName || b.name || 'Collector'),
        deductorTan: String(b.collectorTan || b.deductorTan || b.tan || b.TAN || '').toUpperCase(),
        sectionCode: String(b.sectionCode || b.section || '206C'),
        transactionDate: b.transactionDate || b.date || undefined,
        amountPaidCredited: firstPresentNumber(b.amountPaidCredited, b.amountPaid, b.grossAmount, b.amount),
        taxDeducted: firstPresentNumber(b.taxCollected, b.tcsCollected, b.tcs),
        tdsDeposited: firstPresentNumber(b.tcsDeposited, b.taxDeposited, b.taxCollected, b.tcs),
        bookingStatus: b.bookingStatus || 'F',
      });
    }

    const pC = Array.isArray(root.partC) ? root.partC : Array.isArray(root.challans) ? root.challans : [];
    for (const c of pC) {
      partCChallanRows.push({
        id: `26as-c-${uid()}`,
        majorHead: String(c.majorHead || '0021'),
        minorHead: String(c.minorHead || c.type || '100 Advance Tax'),
        bsrCode: String(c.bsrCode || ''),
        challanDate: String(c.challanDate || c.date || ''),
        challanSerialNo: String(c.challanSerialNo || c.serialNo || ''),
        amountDeposited: firstPresentNumber(c.amountDeposited, c.amount),
      });
    }
  } else if (params.text) {
    const text = params.text;
    pan = extractPanFromText(text);
    const yp = extractRegexYearMetadata(text);
    ay = yp.ay;
    fy = yp.fy;

    const nameMatch = text.match(/(?:Name of Assessee|Assessee Name|Name)\s*[:\-|]\s*([A-Za-z0-9 .&()'-]{3,80})/i);
    if (nameMatch) assesseeName = nameMatch[1].trim();

    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      // 1. TRACES caret delimited lines: ^DeductorName^TAN^Section^Gross^TDS^Deposited...
      if (trimmed.includes('^')) {
        const parts = trimmed.split('^').map((p) => p.trim());
        const tanFound = parts.find((p) => /^[A-Z]{4}[0-9]{5}[A-Z]$/i.test(p));
        if (tanFound) {
          const tanIdx = parts.indexOf(tanFound);
          const nums = parts.slice(tanIdx + 1).map((p) => parseStrictNumber(p)).filter((n): n is number => n !== null);
          partARows.push({
            id: `26as-a-${uid()}`,
            deductorName: parts[tanIdx - 1] || parts[0] || 'Deductor',
            deductorTan: tanFound.toUpperCase(),
            sectionCode: parts.find((p) => /^19[24][A-Z]?$|^206/i.test(p)) || '194',
            amountPaidCredited: nums[0] ?? null,
            taxDeducted: nums[1] ?? null,
            tdsDeposited: nums[2] ?? nums[1] ?? null,
          });
          continue;
        }
      }

      // 2. Text / PDF line containing TAN + numeric columns
      const tanM = trimmed.toUpperCase().match(/\b([A-Z]{4}[0-9]{5}[A-Z])\b/);
      if (tanM) {
        const tan = tanM[1];
        const tanPos = trimmed.toUpperCase().indexOf(tan);
        const namePart = trimmed.slice(0, tanPos).replace(/[|,]+$/g, '').replace(/^\d+[.)\s]+/, '').trim();
        const afterTan = trimmed.slice(tanPos + 10);
        const secM = afterTan.match(/\b(19[23456][A-Z]{0,2}|206[A-Z]{0,2}|39[23])\b/i);
        const rawNums = [...afterTan.matchAll(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{3,})(?:\.[0-9]{1,2})?/g)]
          .map((m) => parseStrictNumber(m[0]))
          .filter((n): n is number => n !== null);
        // Filter out section number itself if matched as first integer
        const secNum = secM ? Number(secM[1].replace(/\D/g, '')) : -1;
        const amounts = rawNums.filter((n) => n !== secNum);
        if (amounts.length > 0 || namePart) {
          partARows.push({
            id: `26as-a-${uid()}`,
            deductorName: namePart || 'Deductor',
            deductorTan: tan,
            sectionCode: secM?.[1]?.toUpperCase() || '194',
            amountPaidCredited: amounts[0] ?? null,
            taxDeducted: amounts[1] ?? amounts[0] ?? null,
            tdsDeposited: amounts[2] ?? amounts[1] ?? amounts[0] ?? null,
          });
          continue;
        }
      }

      // 3. Advance Tax / Self-Assessment Tax BSR Challan line
      if (/advance\s*tax|self[\s-]*assessment|challan/i.test(trimmed) && /\b\d{7}\b/.test(trimmed)) {
        const bsrM = trimmed.match(/\b(\d{7})\b/);
        const nums = [...trimmed.matchAll(/(?:Rs\.?|INR|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]{4,})(?:\.[0-9]{1,2})?/g)]
          .map((m) => parseStrictNumber(m[0]))
          .filter((n): n is number => n !== null);
        if (bsrM && nums.length > 0) {
          partCChallanRows.push({
            id: `26as-c-${uid()}`,
            majorHead: '0021',
            minorHead: /self/i.test(trimmed) ? '300 Self Assessment Tax' : '100 Advance Tax',
            bsrCode: bsrM[1],
            challanDate: trimmed.match(/\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\b/)?.[1] || '',
            challanSerialNo: trimmed.match(/\b\d{5}\b/)?.[0] || '',
            amountDeposited: nums[nums.length - 1],
          });
        }
      }
    }

    // Fallback totals from summary lines if row lines weren't structured
    if (partARows.length === 0) {
      const tdsSummary = firstPresentNumber(
        text.match(/Total\s+(?:Tax\s+Deducted|TDS(?:\s+Deposited)?)\s*[:\-=]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      const grossSummary = firstPresentNumber(
        text.match(/Total\s+Amount\s+(?:Paid|Credited)\s*[:\-=]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      if (tdsSummary !== null || grossSummary !== null) {
        partARows.push({
          id: `26as-sum-${uid()}`,
          deductorName: 'Summary Total (Form 26AS)',
          deductorTan: extractTanFromText(text) || 'NOT_AVAILABLE',
          sectionCode: 'ALL',
          amountPaidCredited: grossSummary,
          taxDeducted: tdsSummary,
          tdsDeposited: tdsSummary,
        });
      }
    }
  }

  const totalPartAGross =
    partARows.some((r) => r.amountPaidCredited !== null)
      ? partARows.reduce((s, r) => s + (r.amountPaidCredited || 0), 0)
      : null;
  const totalTdsDeposited =
    partARows.some((r) => (r.tdsDeposited ?? r.taxDeducted) !== null)
      ? partARows.reduce((s, r) => s + (r.tdsDeposited ?? r.taxDeducted ?? 0), 0)
      : null;
  const totalTcsCollected =
    partBCollectorRows.some((r) => (r.tdsDeposited ?? r.taxDeducted) !== null)
      ? partBCollectorRows.reduce((s, r) => s + (r.tdsDeposited ?? r.taxDeducted ?? 0), 0)
      : null;
  const totalAdvanceSelfTax =
    partCChallanRows.some((r) => r.amountDeposited !== null)
      ? partCChallanRows.reduce((s, r) => s + (r.amountDeposited || 0), 0)
      : null;

  const financials = emptyFinancialSummary();
  financials.grossTotalIncome = totalPartAGross;
  financials.tdsAmount = totalTdsDeposited;
  financials.tcsAmount = totalTcsCollected;
  financials.advanceSelfTax = totalAdvanceSelfTax;
  if (totalTdsDeposited !== null || totalTcsCollected !== null || totalAdvanceSelfTax !== null) {
    financials.totalTaxPaidOrCredit = (totalTdsDeposited || 0) + (totalTcsCollected || 0) + (totalAdvanceSelfTax || 0);
  }

  return {
    form26AsExtract: {
      assesseeName,
      pan,
      ay,
      fy,
      partARows,
      partBCollectorRows,
      partCChallanRows,
      partDRefunds,
      totalPartAGross,
      totalTdsDeposited,
      totalTcsCollected,
      totalAdvanceSelfTax,
    },
    financials,
  };
}

function parseForm16FromText(text: string): {
  form16Extract: DocumentForm16Extract;
  financials: DocumentExtractedFinancialSummary;
} {
  const yp = extractRegexYearMetadata(text);
  const tans = text.toUpperCase().match(TAN_REGEX) || [];
  const pans = text.toUpperCase().match(PAN_REGEX) || [];

  const employerName =
    text.match(/(?:Name and address of the Employer|Employer Name|Deductor)\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,80})/i)?.[1]?.trim() || null;
  const employeeName =
    text.match(/(?:Name and address of the Employee|Employee Name)\s*[:\-]?\s*([A-Za-z0-9 .,&()'-]{3,80})/i)?.[1]?.trim() || null;
  const certNo = text.match(/Certificate\s*No\.?\s*[:\-]?\s*([A-Z0-9/-]{5,30})/i)?.[1]?.trim() || null;

  // Distinguish Employee PAN vs Deductor PAN when both appear
  const empPanMatch = text.match(/(?:PAN of the Employee|Employee PAN)\s*[:\-]?\s*([A-Z]{5}[0-9]{4}[A-Z])/i);
  const employeePan = (empPanMatch?.[1] || pans[pans.length - 1] || null)?.toUpperCase() || null;

  const numAfter = (re: RegExp): NullableFinancial => {
    const m = text.match(re);
    return m ? parseStrictNumber(m[1]) : null;
  };

  const grossSalarySec17_1 = numAfter(/(?:Gross\s+Salary|Salary\s+as\s+per\s+provisions\s+contained\s+in\s+section\s*17\(1\))[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const perquisitesSec17_2 = numAfter(/(?:perquisites\s+under\s+section\s*17\(2\)|Value\s+of\s+perquisites)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const exemptAllowancesSec10 = numAfter(/(?:Allowances\s+exempt\s+under\s+section\s*10|Exemption\s+under\s+section\s*10)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const standardDeduction16ia = numAfter(/(?:Standard\s+deduction(?:\s+under\s+section\s*16\(ia\))?)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const professionalTax16iii = numAfter(/(?:Tax\s+on\s+employment|Professional\s+Tax)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const netTaxableSalary = numAfter(/(?:Income\s+chargeable\s+under\s+the\s+head\s+"?Salaries"?|Net\s+Taxable\s+Salary)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const chapterViaTotal = numAfter(/(?:Aggregate\s+of\s+deductible\s+amount\s+under\s+Chapter\s+VI-?A|Chapter\s+VI-?A\s+Deductions)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);
  const totalTaxDeducted = numAfter(/(?:Total\s+(?:\(Rs\.\)\s+)?Tax\s+Deducted|TDS\s+Deducted)[^\d]{0,40}([0-9,]+(?:\.[0-9]+)?)/i);

  const financials = emptyFinancialSummary();
  financials.salaryIncome = netTaxableSalary ?? grossSalarySec17_1;
  financials.grossTotalIncome = netTaxableSalary ?? grossSalarySec17_1;
  financials.chapterViaDeductions = chapterViaTotal;
  financials.tdsAmount = totalTaxDeducted;
  financials.totalTaxPaidOrCredit = totalTaxDeducted;

  return {
    form16Extract: {
      employeeName,
      employeePan,
      employerName,
      employerTan: tans[0] || null,
      certificateNo: certNo,
      ay: yp.ay,
      fy: yp.fy,
      grossSalarySec17_1,
      perquisitesSec17_2,
      exemptAllowancesSec10,
      standardDeduction16ia,
      professionalTax16iii,
      netTaxableSalary,
      chapterViaTotal,
      totalTaxDeducted,
      quarters: [],
    },
    financials,
  };
}

function parsePanCardFromText(text: string): {
  panExtract: DocumentPanExtract;
  financials: DocumentExtractedFinancialSummary;
} {
  const pan = extractPanFromText(text);
  const nameMatch = text.match(/(?:Name\s*[:\-]\s*|NAME\s*\n\s*)([A-Z][A-Za-z .'-]{2,70})/i);
  const fatherMatch = text.match(/(?:Father'?s?\s*Name\s*[:\-]\s*)([A-Z][A-Za-z .'-]{2,70})/i);
  const dobMatch = text.match(/(?:Date\s+of\s+(?:Birth|Incorporation)|DOB|D\.O\.B\.?)\s*[:\-]?\s*(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})/i);

  const fourthChar = pan ? pan[3] : '';
  const holderCategory =
    fourthChar === 'P'
      ? 'Individual'
      : fourthChar === 'C'
      ? 'Company'
      : fourthChar === 'H'
      ? 'HUF'
      : fourthChar === 'F'
      ? 'Partnership Firm / LLP'
      : fourthChar === 'A'
      ? 'AOP'
      : fourthChar === 'T'
      ? 'Trust'
      : null;

  return {
    panExtract: {
      pan,
      name: nameMatch?.[1]?.trim() || null,
      fatherName: fatherMatch?.[1]?.trim() || null,
      dateOfBirthOrIncorp: dobMatch?.[1]?.trim() || null,
      holderCategory,
    },
    financials: emptyFinancialSummary(),
  };
}

function parseBankStatementSpreadsheetOrText(params: {
  rows?: any[][];
  text?: string;
}): {
  bankExtract: DocumentBankStatementExtract;
  financials: DocumentExtractedFinancialSummary;
  pan: string | null;
  ay: string | null;
  fy: string | null;
} {
  const txns: DocumentBankStatementExtract['sampleTransactions'] = [];
  let totalCredits = 0;
  let totalDebits = 0;
  let hasCredit = false;
  let hasDebit = false;
  let interestEarned = 0;
  let hasInterest = false;
  let dividend = 0;
  let hasDividend = false;
  let bankName: string | null = null;
  let accountHolderName: string | null = null;
  let accountMasked: string | null = null;
  let ifscCode: string | null = null;
  let openingBalance: NullableFinancial = null;
  let closingBalance: NullableFinancial = null;

  const combinedText =
    params.text ||
    (params.rows || [])
      .slice(0, 25)
      .map((r) => r.join(' '))
      .join('\n');

  const pan = extractPanFromText(combinedText);
  const yp = extractRegexYearMetadata(combinedText);
  const ifscMatch = combinedText.toUpperCase().match(/\b([A-Z]{4}0[A-Z0-9]{6})\b/);
  if (ifscMatch) ifscCode = ifscMatch[1];

  const bankMatch = combinedText.match(/\b(HDFC\s+Bank|ICICI\s+Bank|State\s+Bank\s+of\s+India|SBI|Axis\s+Bank|Kotak\s+Mahindra\s+Bank|Bank\s+of\s+Baroda|Punjab\s+National\s+Bank|Canara\s+Bank|Yes\s+Bank|IndusInd\s+Bank)\b/i);
  if (bankMatch) bankName = bankMatch[1].replace(/\s+/g, ' ').trim();

  const accHolderM = combinedText.match(/(?:Account\s*Holder|Customer\s*Name|Name)\s*[:\-]\s*([A-Za-z0-9 .,&()'-]{3,70})/i);
  if (accHolderM) accountHolderName = accHolderM[1].trim();

  const accNoM = combinedText.match(/(?:Account\s*(?:No|Number)|A\/c\s*No\.?)\s*[:\-]?\s*([X*\d]{4,20})/i);
  if (accNoM) {
    const rawAcc = accNoM[1].trim();
    accountMasked = rawAcc.length > 4 ? `****${rawAcc.slice(-4)}` : rawAcc;
  }

  if (params.rows && params.rows.length > 0) {
    // Locate header row using semantic vocabulary (supports varied bank & third-party spreadsheet headings)
    let headerIdx = -1;
    let headers: string[] = [];
    for (let i = 0; i < Math.min(params.rows.length, 30); i++) {
      const cells = params.rows[i].map((c) => String(c || '').trim().toLowerCase());
      const mappedCheck = mapSpreadsheetHeadersToSemanticFields(params.rows[i]);
      if (
        (cells.some((c) => /date|txn/.test(c)) || mappedCheck.date >= 0) &&
        (cells.some((c) => /debit|withdrawal|dr\b|credit|deposit|cr\b|amount|amt/.test(c)) ||
          mappedCheck.debit >= 0 ||
          mappedCheck.credit >= 0 ||
          mappedCheck.grossAmount >= 0)
      ) {
        headerIdx = i;
        headers = cells;
        break;
      }
    }

    if (headerIdx >= 0) {
      const semMap = mapSpreadsheetHeadersToSemanticFields(params.rows[headerIdx]);
      const idxDate = semMap.date >= 0 ? semMap.date : headers.findIndex((h) => /date|txn/.test(h));
      const idxNarr =
        semMap.description >= 0 ? semMap.description : headers.findIndex((h) => /narr|desc|partic|remark|detail/.test(h));
      const idxDr = semMap.debit >= 0 ? semMap.debit : headers.findIndex((h) => /debit|withdrawal|\bdr\b|dr\s*amt/.test(h));
      const idxCr = semMap.credit >= 0 ? semMap.credit : headers.findIndex((h) => /credit|deposit|\bcr\b|cr\s*amt/.test(h));
      const idxBal = semMap.balance >= 0 ? semMap.balance : headers.findIndex((h) => /bal/.test(h));
      const idxAmt = semMap.grossAmount >= 0 ? semMap.grossAmount : headers.findIndex((h) => /^amount/.test(h));
      const idxType = headers.findIndex((h) => /type|dr\/cr/.test(h));

      for (const row of params.rows.slice(headerIdx + 1)) {
        const nonEmpty = row.some((c) => String(c ?? '').trim() !== '');
        if (!nonEmpty) continue;
        const dateVal = String(row[idxDate >= 0 ? idxDate : 0] || '').trim();
        if (/^total|^opening|^closing/i.test(dateVal)) {
          if (/opening/i.test(dateVal) && idxBal >= 0) openingBalance = parseStrictNumber(row[idxBal]);
          if (/closing/i.test(dateVal) && idxBal >= 0) closingBalance = parseStrictNumber(row[idxBal]);
          continue;
        }
        const narration = String(row[idxNarr >= 0 ? idxNarr : 1] || '').trim();
        let dr = idxDr >= 0 ? parseStrictNumber(row[idxDr]) : null;
        let cr = idxCr >= 0 ? parseStrictNumber(row[idxCr]) : null;
        if (dr === null && cr === null && idxAmt >= 0) {
          const amt = parseStrictNumber(row[idxAmt]);
          const tp = String(row[idxType >= 0 ? idxType : 0] || '').toUpperCase();
          if (amt !== null) {
            if (tp.includes('CR') || amt > 0 && !tp.includes('DR')) cr = amt;
            else dr = Math.abs(amt);
          }
        }
        const bal = idxBal >= 0 ? parseStrictNumber(row[idxBal]) : null;
        if (openingBalance === null && bal !== null && txns.length === 0) {
          openingBalance = bal - (cr || 0) + (dr || 0);
        }
        if (bal !== null) closingBalance = bal;

        if (cr !== null) {
          totalCredits += cr;
          hasCredit = true;
          if (/interest|int\.?\s*pd|int\s*cr/i.test(narration)) {
            interestEarned += cr;
            hasInterest = true;
          }
          if (/dividend|div\b/i.test(narration)) {
            dividend += cr;
            hasDividend = true;
          }
        }
        if (dr !== null) {
          totalDebits += dr;
          hasDebit = true;
        }

        if (txns.length < 30 && (dateVal || narration || dr !== null || cr !== null)) {
          txns.push({
            date: dateVal,
            narration: narration || 'Bank Transaction',
            debit: dr,
            credit: cr,
            balance: bal,
          });
        }
      }
    }
    if (params.text) {
      if (openingBalance === null) {
        openingBalance = firstPresentNumber(
          params.text.match(/Opening\s*Balance\s*[:\-|]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
        );
      }
      if (closingBalance === null) {
        closingBalance = firstPresentNumber(
          params.text.match(/Closing\s*Balance\s*[:\-|]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
        );
      }
    }
  } else if (params.text) {
    openingBalance = firstPresentNumber(
      params.text.match(/Opening\s*Balance\s*[:\-|]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
    );
    closingBalance = firstPresentNumber(
      params.text.match(/Closing\s*Balance\s*[:\-|]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
    );
    const crSum = firstPresentNumber(
      params.text.match(/Total\s*Credits?\s*[:\-|]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
    );
    const drSum = firstPresentNumber(
      params.text.match(/Total\s*Debits?\s*[:\-|]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
    );
    if (crSum !== null) {
      totalCredits = crSum;
      hasCredit = true;
    }
    if (drSum !== null) {
      totalDebits = drSum;
      hasDebit = true;
    }
  }

  const financials = emptyFinancialSummary();
  financials.bankCreditsTotal = hasCredit ? totalCredits : null;
  financials.bankDebitsTotal = hasDebit ? totalDebits : null;
  financials.interestIncome = hasInterest ? interestEarned : null;
  financials.dividendIncome = hasDividend ? dividend : null;

  return {
    bankExtract: {
      bankName,
      accountHolderName,
      accountNumberMasked: accountMasked,
      ifscCode,
      statementFrom: txns[0]?.date || null,
      statementTo: txns[txns.length - 1]?.date || null,
      openingBalance,
      closingBalance,
      totalCredits: hasCredit ? totalCredits : null,
      totalDebits: hasDebit ? totalDebits : null,
      transactionCount: txns.length,
      interestEarnedDetected: hasInterest ? interestEarned : null,
      dividendDetected: hasDividend ? dividend : null,
      sampleTransactions: txns,
    },
    financials,
    pan,
    ay: yp.ay,
    fy: yp.fy,
  };
}

/**
 * Resolves Client & PAN mismatch strictly per file without ever silently assigning
 * wrong-PAN data into another client's record.
 */
function resolveIndependentClientMapping(params: {
  extractedPan: string | null;
  extractedName: string | null;
  selectedClientCode?: string;
  clients: ClientMaster[];
}): {
  clientCode: string;
  clientName: string;
  expectedClientPan: string | null;
  panMismatch: boolean;
  panMismatchReason?: string;
  validationWarnings: string[];
  validationErrors: string[];
} {
  const cleanPan = params.extractedPan ? params.extractedPan.trim().toUpperCase() : null;
  const clients = params.clients || [];
  const selectedClient = params.selectedClientCode
    ? clients.find((c) => c.code === params.selectedClientCode)
    : undefined;
  const panMatchedClient = cleanPan
    ? clients.find((c) => String(c.pan || '').trim().toUpperCase() === cleanPan)
    : undefined;

  const warnings: string[] = [];
  const errors: string[] = [];

  if (selectedClient && cleanPan && selectedClient.pan) {
    const selectedPan = selectedClient.pan.trim().toUpperCase();
    if (selectedPan !== cleanPan) {
      const reason = `PAN Mismatch: Uploaded document contains PAN ${cleanPan} (${params.extractedName || 'Unknown'}) which contradicts selected client ${selectedClient.code} (${selectedClient.name}, PAN ${selectedPan}). Auto-assignment blocked.`;
      errors.push(reason);
      return {
        clientCode: panMatchedClient ? 'PAN_MISMATCH_REVIEW' : 'PAN_MISMATCH_REVIEW',
        clientName: params.extractedName || `PAN ${cleanPan} (Mismatch Alert)`,
        expectedClientPan: selectedPan,
        panMismatch: true,
        panMismatchReason: reason,
        validationWarnings: warnings,
        validationErrors: errors,
      };
    }
    return {
      clientCode: selectedClient.code,
      clientName: selectedClient.name,
      expectedClientPan: selectedPan,
      panMismatch: false,
      validationWarnings: warnings,
      validationErrors: errors,
    };
  }

  if (panMatchedClient) {
    return {
      clientCode: panMatchedClient.code,
      clientName: panMatchedClient.name,
      expectedClientPan: panMatchedClient.pan.trim().toUpperCase(),
      panMismatch: false,
      validationWarnings: warnings,
      validationErrors: errors,
    };
  }

  if (selectedClient && !cleanPan) {
    warnings.push(
      `No PAN extracted from file; tentatively linked to selected client ${selectedClient.code} pending human verification.`
    );
    return {
      clientCode: selectedClient.code,
      clientName: selectedClient.name,
      expectedClientPan: selectedClient.pan ? selectedClient.pan.trim().toUpperCase() : null,
      panMismatch: false,
      validationWarnings: warnings,
      validationErrors: errors,
    };
  }

  warnings.push(
    cleanPan
      ? `No matching Client Master found for PAN ${cleanPan}. Queued for review / new client creation.`
      : 'Taxpayer PAN not detected in document; manual client assignment required.'
  );
  return {
    clientCode: 'UNMAPPED',
    clientName: params.extractedName || (cleanPan ? `PAN ${cleanPan} (Unlinked)` : 'Unlinked Taxpayer'),
    expectedClientPan: null,
    panMismatch: false,
    validationWarnings: warnings,
    validationErrors: errors,
  };
}

/**
 * Processes a single raw file (non-ZIP or extracted archive entry) cleanly into a
 * self-contained DocumentIntelligenceRecord without affecting any sibling file.
 */
async function processSingleFileItem(params: {
  input: UploadedRawFileInput;
  batchId: string;
  options: BatchProcessOptions;
  seenHashesInBatch: Map<string, string>;
  existingRecords: DocumentIntelligenceRecord[];
  parentArchiveDocId?: string;
  archiveEntryPath?: string;
}): Promise<{
  record: DocumentIntelligenceRecord;
  errorEntry?: DocumentProcessingErrorEntry;
}> {
  const { input, batchId, options } = params;
  const now = new Date().toISOString();
  const docId = `doc-${uid()}`;
  const ext = getExt(input.fileName);
  const storedFileName = sanitizeStoredFileName(docId, input.fileName);
  const sha256Hash = await computeBufferSha256(input.buffer);
  const fileSizeBytes = input.sizeBytes ?? input.buffer.byteLength;
  const mimeType =
    input.mimeType ||
    (ext === 'json'
      ? 'application/json'
      : ext === 'pdf'
      ? 'application/pdf'
      : ext === 'xlsx' || ext === 'xls' || ext === 'xlsm'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : ext === 'csv'
      ? 'text/csv'
      : ext === 'tsv'
      ? 'text/tab-separated-values'
      : ext === 'html' || ext === 'htm'
      ? 'text/html'
      : ext === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : ext === 'doc'
      ? 'application/msword'
      : ext === 'xml'
      ? 'application/xml'
      : ext === 'png'
      ? 'image/png'
      : ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'tif' || ext === 'tiff'
      ? 'image/tiff'
      : ext === 'bmp'
      ? 'image/bmp'
      : 'application/octet-stream');

  // Security block check for dangerous executables / empty files
  if (DISALLOWED_EXECUTABLE_EXTS.has(ext)) {
    const errMsg = `Security blocked executable file type ".${ext}" (${input.fileName}).`;
    const failedRec: DocumentIntelligenceRecord = {
      docId,
      batchId,
      originalFileName: input.fileName,
      originalExtension: ext,
      storedFileName,
      sha256Hash,
      fileSizeBytes,
      mimeType,
      uploadedAt: now,
      uploadedBy: options.uploaderName,
      parserVersion: DOC_INTEL_PARSER_VERSION,
      documentCategory: 'Other',
      categoryConfidence: 'Low',
      detectedFormat: 'UNKNOWN',
      isScannedOrImage: false,
      clientCode: 'UNMAPPED',
      clientName: 'Security Blocked',
      pan: null,
      extractedTaxpayerName: null,
      tan: null,
      gstin: null,
      ay: null,
      fy: null,
      taxYear: null,
      governingAct: null,
      selectedClientCodeAtUpload: options.selectedClientCode,
      expectedClientPan: null,
      panMismatch: false,
      uploadStatus: 'Failed',
      extractionStatus: 'Failed',
      validationStatus: 'Failed',
      reviewStatus: 'Rejected',
      confidenceLevel: 'Low',
      extractedFinancials: emptyFinancialSummary(),
      missingFields: [],
      unmappedKeys: [],
      validationWarnings: [],
      validationErrors: [errMsg],
      manualCorrections: [],
      auditHistory: [{ id: uid(), timestamp: now, stage: 'Error', actor: options.uploaderName, summary: errMsg }],
      reviewerComments: '',
      versionNumber: 1,
      versionHistory: [],
      retryCount: 0,
      updatedAt: now,
    };
    return {
      record: failedRec,
      errorEntry: {
        id: `derr-${uid()}`,
        docId,
        batchId,
        originalFileName: input.fileName,
        stage: 'Security',
        errorCategory: 'Security Blocked',
        errorDescription: errMsg,
        timestamp: now,
        retryCount: 0,
        parserVersion: DOC_INTEL_PARSER_VERSION,
        userAction: 'Blocked upload for firm safety',
        finalStatus: 'Open',
      },
    };
  }

  // Check duplicate SHA-256 against existing store + earlier items in this batch
  const existingHashMatch =
    params.existingRecords.find((r) => r.sha256Hash === sha256Hash && r.extractionStatus !== 'Failed') ||
    (params.seenHashesInBatch.has(sha256Hash)
      ? params.existingRecords.find((r) => r.docId === params.seenHashesInBatch.get(sha256Hash))
      : undefined);
  const existingSameNameSameBatch = params.seenHashesInBatch.get(sha256Hash);
  const isDuplicateBytes = Boolean(existingHashMatch || existingSameNameSameBatch);

  if (!params.seenHashesInBatch.has(sha256Hash)) {
    params.seenHashesInBatch.set(sha256Hash, docId);
  }

  const priorNameVersions = params.existingRecords.filter(
    (r) => r.originalFileName.toLowerCase() === input.fileName.toLowerCase()
  );
  const versionNumber = priorNameVersions.length > 0 ? Math.max(...priorNameVersions.map((r) => r.versionNumber)) + 1 : 1;

  // True binary/content format detection (even when extension was renamed or mislabeled)
  const formatSig =
    fileSizeBytes > 0
      ? await detectTrueFormatSignature({
          fileName: input.fileName,
          mimeType,
          buffer: input.buffer,
        })
      : { detectedFormat: 'UNKNOWN' as const, signatureLabel: 'Empty File (0 Bytes)' };

  let detectedFormat: DocumentIntelligenceRecord['detectedFormat'] = formatSig.detectedFormat;
  let isScannedOrImage = false;
  let isEncryptedPdf = false;
  let passwordApplied = false;
  let textContent = '';
  let jsonObj: Record<string, any> | null = null;
  let rawJsonString: string | undefined;
  let sheetRows: any[][] | undefined;
  const extractedTables: DocumentExtractedTable[] = [];
  let pagesOrSheetsProcessed = 1;
  let sheetOrSectionNames: string[] = [];
  let extractionMethod = formatSig.signatureLabel;
  let parserProfileUsed = 'Adaptive-Parser-v2';

  let financials = emptyFinancialSummary();
  let aisExtract: DocumentAisExtract | undefined;
  let tisExtract: DocumentTisExtract | undefined;
  let form26AsExtract: DocumentForm26AsExtract | undefined;
  let form168Extract: DocumentForm168Extract | undefined;
  let itrExtract: DocumentItrExtract | undefined;
  let form16Extract: DocumentForm16Extract | undefined;
  let form16AExtract: DocumentForm16AExtract | undefined;
  let bankExtract: DocumentBankStatementExtract | undefined;
  let panCardExtract: DocumentPanExtract | undefined;
  let supportingExtract: DocumentSupportingExtract | undefined;

  let extractedPan: string | null = null;
  let extractedTan: string | null = null;
  let extractedGstin: string | null = null;
  let extractedName: string | null = null;
  let extractedAy: string | null = null;
  let extractedFy: string | null = null;
  const unmappedKeys: string[] = [];
  const validationWarnings: string[] = [];
  const validationErrors: string[] = [];
  const doubtfulFields: string[] = [];
  let errorCategory: DocumentProcessingErrorEntry['errorCategory'] | null = null;
  let extractionStatus: DocumentIntelligenceRecord['extractionStatus'] = 'Extracted';
  let confidenceLevel: ConfidenceLevel = 'High';
  let category: DocumentIntelligenceCategory = 'Other';
  let categoryConfidence: ConfidenceLevel = 'Low';

  if (formatSig.extensionMismatchNote) {
    validationWarnings.push(formatSig.extensionMismatchNote);
  }

  const filePassword =
    input.password ||
    options.passwordsByFile?.[input.fileName] ||
    options.passwordsByFile?.[input.fileName.split(/[\\/]/).pop() || ''];

  const applyStructuredTextOrTableProfile = async (
    targetCat: DocumentIntelligenceCategory,
    txt: string,
    tables: DocumentExtractedTable[],
    rowsFallback?: any[][]
  ) => {
    extractedPan = extractPanFromText(txt) || extractedPan;
    extractedTan = extractTanFromText(txt) || extractedTan;
    extractedGstin = extractGstinFromText(txt) || extractedGstin;
    const yp = extractRegexYearMetadata(txt);
    extractedAy = yp.ay || extractedAy;
    extractedFy = yp.fy || extractedFy;

    if (targetCat === 'AIS') {
      parserProfileUsed = 'AIS-SFT-Feedback-Profile-v2';
      const aisParsed = parseAisAdaptive({ text: txt, tables });
      aisExtract = aisParsed.aisExtract;
      financials = aisParsed.financials;
      extractedPan = aisExtract.pan || extractedPan;
      extractedName = aisExtract.taxpayerName || extractedName;
      extractedAy = aisExtract.ay || extractedAy;
      extractedFy = aisExtract.fy || extractedFy;
      if (aisExtract.lines.length === 0 && financials.grossTotalIncome === null) {
        extractionStatus = 'Partial';
        confidenceLevel = 'Low';
        doubtfulFields.push('AIS Information Lines');
      }
    } else if (targetCat === 'TIS') {
      parserProfileUsed = 'TIS-Processed-Derived-Profile-v2';
      const tisParsed = parseTisAdaptive({ text: txt, tables });
      tisExtract = tisParsed.tisExtract;
      financials = tisParsed.financials;
      extractedPan = tisExtract.pan || extractedPan;
      extractedName = tisExtract.taxpayerName || extractedName;
      extractedAy = tisExtract.ay || extractedAy;
      extractedFy = tisExtract.fy || extractedFy;
      if (tisExtract.categories.length === 0 && financials.grossTotalIncome === null) {
        extractionStatus = 'Partial';
        confidenceLevel = 'Low';
        doubtfulFields.push('TIS Categories');
      }
    } else if (targetCat === 'Form26AS') {
      parserProfileUsed = 'Form26AS-PartABCDE-Profile-v2';
      const f26 = parseForm26AsAdaptive({ text: txt, tables });
      form26AsExtract = f26.form26AsExtract;
      financials = f26.financials;
      extractedPan = form26AsExtract.pan || extractedPan;
      extractedName = form26AsExtract.assesseeName || extractedName;
      extractedAy = form26AsExtract.ay || extractedAy;
      extractedFy = form26AsExtract.fy || extractedFy;
      if (form26AsExtract.partARows.length === 0 && form26AsExtract.partCChallanRows.length === 0 && financials.tdsAmount === null) {
        extractionStatus = 'Partial';
        confidenceLevel = 'Low';
        doubtfulFields.push('Form 26AS Part A / Part C Rows');
        validationWarnings.push('Form 26AS had no structured TDS/Challan rows extracted; inspect original preview.');
      }
    } else if (targetCat === 'Form168') {
      parserProfileUsed = 'Form168-Act2025-AnnualTaxStmt-v1';
      const f168 = parseForm168Adaptive({ text: txt, tables });
      form168Extract = f168.form168Extract;
      financials = f168.financials;
      extractedPan = form168Extract.pan || extractedPan;
      extractedName = form168Extract.assesseeName || extractedName;
      extractedAy = form168Extract.ay || extractedAy;
      extractedFy = form168Extract.fy || extractedFy;
      if (form168Extract.tdsRows.length === 0 && form168Extract.taxesPaidRows.length === 0 && financials.tdsAmount === null) {
        extractionStatus = 'Partial';
        confidenceLevel = 'Low';
        doubtfulFields.push('Form 168 TDS / Taxes Paid Schedules');
      }
    } else if (targetCat === 'Form16A' || targetCat === 'Form131' || targetCat === 'Form132' || targetCat === 'Form133') {
      parserProfileUsed = `${targetCat}-Cert-Profile-v2`;
      const f16a = parseForm16AAdaptive({ text: txt, tables });
      form16AExtract = f16a.form16AExtract;
      financials = f16a.financials;
      if (targetCat === 'Form133' && financials.tdsAmount !== null && financials.tcsAmount === null) {
        financials.tcsAmount = financials.tdsAmount;
      }
      extractedPan = form16AExtract.deducteePan || extractedPan;
      extractedName = form16AExtract.deducteeName || extractedName;
      extractedTan = form16AExtract.deductorTan || extractedTan;
      extractedAy = form16AExtract.ay || extractedAy;
      extractedFy = form16AExtract.fy || extractedFy;
    } else if (targetCat === 'Form16' || targetCat === 'Form130') {
      parserProfileUsed = `${targetCat}-SalaryPartAB-Validator-v2`;
      const f16 = parseForm16Adaptive(txt);
      form16Extract = f16.form16Extract;
      financials = f16.financials;
      validationWarnings.push(...f16.validationWarnings);
      extractedPan = form16Extract.employeePan || extractedPan;
      extractedName = form16Extract.employeeName || extractedName;
      extractedTan = form16Extract.employerTan || extractedTan;
      extractedAy = form16Extract.ay || extractedAy;
      extractedFy = form16Extract.fy || extractedFy;
      if (form16Extract.partABValidatedMatch === false) {
        doubtfulFields.push('Form 16 / 130 Part A vs Part B Identity');
      }
    } else if (targetCat === 'PANCard') {
      parserProfileUsed = 'PAN-Identity-Profile-v2';
      const panParsed = parsePanCardFromText(txt);
      panCardExtract = panParsed.panExtract;
      extractedPan = panCardExtract.pan || extractedPan;
      extractedName = panCardExtract.name || extractedName;
    } else if (targetCat === 'BankStatement') {
      parserProfileUsed = 'Bank-Ledger-Adaptive-v2';
      const txnTable = tables.find((t) => {
        const m = mapSpreadsheetHeadersToSemanticFields(t.headers);
        return m.debit >= 0 || m.credit >= 0 || m.grossAmount >= 0;
      });
      const rowsForBank = txnTable
        ? [txnTable.headers, ...txnTable.rows]
        : rowsFallback || (tables.length > 0 ? [tables[0].headers, ...tables[0].rows] : undefined);
      const b = parseBankStatementSpreadsheetOrText({ rows: rowsForBank, text: txt });
      bankExtract = b.bankExtract;
      financials = b.financials;
      extractedPan = b.pan || extractedPan;
      extractedName = b.bankExtract.accountHolderName || extractedName;
      extractedAy = b.ay || extractedAy;
      extractedFy = b.fy || extractedFy;
    } else if (
      targetCat === 'InterestCertificate' ||
      targetCat === 'CapitalGainsStatement' ||
      targetCat === 'TaxChallan' ||
      targetCat === 'InvestmentProof' ||
      targetCat === 'SalarySlip' ||
      targetCat === 'ForeignIncomeFTC'
    ) {
      parserProfileUsed = `Supporting-${targetCat}-Profile-v2`;
      const sup = parseSupportingDocumentAdaptive({ category: targetCat, text: txt, tables });
      supportingExtract = sup.supportingExtract;
      financials = sup.financials;
      extractedPan = sup.pan || extractedPan;
      extractedTan = sup.tan || extractedTan;
      extractedName = sup.extractedName || extractedName;
      extractedAy = sup.ay || extractedAy;
      extractedFy = sup.fy || extractedFy;
    } else {
      parserProfileUsed = 'Generic-ITR-TaxText-Profile-v2';
      extractedName =
        txt.match(/(?:Assessee\s*Name|Taxpayer\s*Name|Name)\s*[:\-]\s*([A-Za-z0-9 .,&()'-]{3,70})/i)?.[1]?.trim() ||
        extractedName;
      financials.grossTotalIncome = firstPresentNumber(
        txt.match(/Gross\s+Total\s+Income\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      financials.chapterViaDeductions = firstPresentNumber(
        txt.match(/(?:Chapter\s+VI-?A\s+Deductions|Total\s+Deductions)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      financials.taxableIncome = firstPresentNumber(
        txt.match(/Total\s+Income\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      financials.tdsAmount = firstPresentNumber(
        txt.match(/(?:Total\s+(?:TDS|Tax\s+Paid)|TDS\s+Credit)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      financials.totalTaxPaidOrCredit = financials.tdsAmount;
      financials.totalTaxLiability = firstPresentNumber(
        txt.match(/(?:Total\s+Tax\s+Payable|Net\s+Tax\s+Liability|Tax\s+Payable)\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]+)?)/i)?.[1]
      );
      if (targetCat === 'FiledITR' || targetCat === 'PrefilledITR') {
        const ackM = txt.match(/(?:Acknowledgement\s*(?:No\.?|Number)|Ack\.?\s*No\.?)\s*[:\-]?\s*([0-9]{10,20})/i);
        const formM = txt.match(/\b(ITR[-\s]?[1-7U])\b/i);
        const filingDateM = txt.match(/(?:Date\s+of\s+Filing|Filed\s+on)\s*[:\-]?\s*(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})/i);
        itrExtract = {
          formType: formM ? formM[1].toUpperCase().replace(/\s+/, '-') : null,
          schemaVersion: null,
          filingStatus: ackM ? 'Filed' : null,
          regime: /new\s+regime|115BAC/i.test(txt) ? 'New Regime (115BAC)' : /old\s+regime/i.test(txt) ? 'Old Regime' : null,
          taxpayerName: extractedName,
          pan: extractedPan,
          ay: extractedAy,
          fy: extractedFy,
          ackNo: ackM?.[1] || null,
          filingDate: filingDateM?.[1] || null,
          salaryIncome: financials.salaryIncome,
          housePropertyIncome: financials.housePropertyIncome,
          businessIncome: financials.businessIncome,
          capitalGains: financials.capitalGainsIncome,
          otherSourcesIncome: financials.otherSourcesIncome,
          grossTotalIncome: financials.grossTotalIncome,
          deductionsVia: financials.chapterViaDeductions,
          totalIncome: financials.taxableIncome,
          totalTaxPayable: financials.totalTaxLiability,
          tdsCredit: financials.tdsAmount,
          advanceSelfAssessmentTax: financials.advanceSelfTax,
          netPayableOrRefund: null,
          unmappedKeysCount: 0,
          unmappedKeys: [],
        };
      }
      confidenceLevel = financials.grossTotalIncome !== null || extractedPan ? 'Medium' : 'Low';
    }
  };

  try {
    if (fileSizeBytes === 0) {
      throw new Error('Uploaded file is 0 bytes (empty file).');
    }

    if (detectedFormat === 'JSON') {
      extractionMethod = 'Structured JSON Schema Parser';
      const decoded = decodeUploadedTextBuffer(input.buffer);
      rawJsonString = decoded;
      try {
        const parsed = JSON.parse(decoded);
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('JSON root must be an object.');
        }
        jsonObj = parsed;
      } catch (jsonErr: any) {
        errorCategory = 'Corrupt File';
        throw new Error(`Malformed JSON syntax: ${jsonErr?.message || 'Unable to parse JSON'}`);
      }
      textContent = decoded.slice(0, 6000);
      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: textContent,
        jsonObj,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category;
      categoryConfidence = cls.confidence;

      const currentJson = jsonObj as Record<string, any>;
      if (category === 'AIS') {
        parserProfileUsed = 'AIS-JSON-SFT-Feedback-v2';
        const aisParsed = parseAisAdaptive({ jsonObj: currentJson });
        aisExtract = aisParsed.aisExtract;
        financials = aisParsed.financials;
        extractedPan = aisExtract.pan || extractPanFromText(decoded);
        extractedName = aisExtract.taxpayerName;
        extractedAy = aisExtract.ay;
        extractedFy = aisExtract.fy;
      } else if (category === 'TIS') {
        parserProfileUsed = 'TIS-JSON-Processed-Derived-v2';
        const tisParsed = parseTisAdaptive({ jsonObj: currentJson });
        tisExtract = tisParsed.tisExtract;
        financials = tisParsed.financials;
        extractedPan = tisExtract.pan || extractPanFromText(decoded);
        extractedName = tisExtract.taxpayerName;
        extractedAy = tisExtract.ay;
        extractedFy = tisExtract.fy;
      } else if (category === 'Form168') {
        parserProfileUsed = 'Form168-JSON-Act2025-v1';
        const f168 = parseForm168Adaptive({ jsonObj: currentJson });
        form168Extract = f168.form168Extract;
        financials = f168.financials;
        extractedPan = form168Extract.pan || extractPanFromText(decoded);
        extractedName = form168Extract.assesseeName;
        extractedAy = form168Extract.ay;
        extractedFy = form168Extract.fy;
      } else if (category === 'Form26AS') {
        parserProfileUsed = 'Form26AS-JSON-Profile-v2';
        const f26 = parseForm26AsAdaptive({ jsonObj: currentJson });
        form26AsExtract = f26.form26AsExtract;
        financials = f26.financials;
        extractedPan = form26AsExtract.pan || extractPanFromText(decoded);
        extractedName = form26AsExtract.assesseeName;
        extractedAy = form26AsExtract.ay;
        extractedFy = form26AsExtract.fy;
      } else if (category === 'PrefilledITR' || category === 'FiledITR') {
        parserProfileUsed = 'ITR-Schema-1to7U-Pipeline-v2';
        const insp = await inspectItrFileStructure(input.fileName, input.buffer);
        const docHint = 'PrefilledITR' as const;
        try {
          const legacyParsed = parseIncomeTaxImportFile(
            decoded,
            input.fileName,
            docHint,
            options.selectedClientCode || 'UNMAPPED',
            options.defaultFy || '2025-26'
          );
          extractedPan =
            insp.pan ||
            legacyParsed.importLog.pan ||
            legacyParsed.clientProfile?.pan ||
            extractPanFromText(decoded);
          extractedName =
            insp.taxpayerName ||
            legacyParsed.clientProfile?.name ||
            legacyParsed.computationRecord?.assesseeName ||
            null;
          const yp = normalizeYearPair(
            insp.assessmentYear || legacyParsed.importLog.ay || null,
            insp.taxYear || legacyParsed.resolvedFy
          );
          extractedAy = yp.ay;
          extractedFy = yp.fy;
          const comp = legacyParsed.computationRecord;
          const compGti = comp
            ? comp.salaryIncome +
              comp.housePropertyIncome +
              comp.businessIncome +
              comp.capitalGains +
              comp.otherSources
            : null;
          const compDed = comp
            ? comp.deductions80C + comp.deductions80D + comp.deductionsOther
            : null;
          financials.salaryIncome = comp && comp.salaryIncome !== 0 ? comp.salaryIncome : null;
          financials.housePropertyIncome = comp && comp.housePropertyIncome !== 0 ? comp.housePropertyIncome : null;
          financials.businessIncome = comp && comp.businessIncome !== 0 ? comp.businessIncome : null;
          financials.capitalGainsIncome = comp && comp.capitalGains !== 0 ? comp.capitalGains : null;
          financials.otherSourcesIncome = comp && comp.otherSources !== 0 ? comp.otherSources : null;
          financials.grossTotalIncome = firstPresentNumber(
            compGti && compGti > 0 ? compGti : null,
            insp.incomeSummary.grossTotalIncome > 0 ? insp.incomeSummary.grossTotalIncome : null
          );
          financials.chapterViaDeductions = firstPresentNumber(compDed && compDed > 0 ? compDed : null);
          financials.taxableIncome = firstPresentNumber(
            comp && compGti !== null && compGti > 0 ? Math.max(0, compGti - (compDed || 0)) : null,
            legacyParsed.itrRecord?.totalIncome && legacyParsed.itrRecord.totalIncome > 0
              ? legacyParsed.itrRecord.totalIncome
              : null
          );
          const advSum = (comp?.advanceTaxPaid || 0) + (comp?.selfAssessmentTax || 0);
          const rootObjAny = (currentJson.ITR && Object.values(currentJson.ITR)[0] && typeof Object.values(currentJson.ITR)[0] === 'object'
            ? Object.values(currentJson.ITR)[0]
            : currentJson) as Record<string, any>;
          const ttiTaxesPaid =
            rootObjAny?.PartB_TTI?.TaxPaid?.TaxesPaid ||
            rootObjAny?.ITR1_TaxComputation?.TaxesPaid ||
            rootObjAny?.ITR4S_TaxComputation?.TaxesPaid ||
            {};
          const tcsFromRoot = Number(ttiTaxesPaid?.TCS || 0);
          const tdsOnlyFromRoot = Number(ttiTaxesPaid?.TDS || 0);
          const schedTdsList = legacyParsed.importLog.parsedDetails?.tdsSchedule || [];
          const tdsSchedSum = schedTdsList.reduce((s, r) => s + (r.tdsAmount || 0), 0);

          const rawTdsCred =
            tdsOnlyFromRoot > 0
              ? tdsOnlyFromRoot
              : tdsSchedSum > 0
              ? tdsSchedSum
              : comp?.tdsAndAdvanceTax && comp.tdsAndAdvanceTax > advSum
              ? comp.tdsAndAdvanceTax - advSum
              : insp.incomeSummary.tdsAdvanceTax > 0
              ? Math.max(0, insp.incomeSummary.tdsAdvanceTax - advSum)
              : 0;

          financials.tdsAmount = firstPresentNumber(
            rawTdsCred > 0 ? rawTdsCred : null,
            legacyParsed.itrRecord?.tdsAdvancePaid && legacyParsed.itrRecord.tdsAdvancePaid > advSum
              ? legacyParsed.itrRecord.tdsAdvancePaid - advSum
              : null
          );
          financials.tcsAmount = tcsFromRoot > 0 ? tcsFromRoot : null;
          financials.advanceSelfTax = advSum > 0 ? advSum : null;

          const totalCreditCalc =
            (financials.tdsAmount || 0) + (financials.tcsAmount || 0) + (financials.advanceSelfTax || 0);
          financials.totalTaxPaidOrCredit = totalCreditCalc > 0 ? totalCreditCalc : financials.tdsAmount;
          financials.totalTaxLiability = firstPresentNumber(
            legacyParsed.itrRecord?.taxPayable && legacyParsed.itrRecord.taxPayable > 0
              ? legacyParsed.itrRecord.taxPayable
              : null,
            insp.incomeSummary.totalTax > 0 ? insp.incomeSummary.totalTax : null
          );
          unmappedKeys.push(
            ...(legacyParsed.importLog.unmappedData || []).map((u) => u.keyPath)
          );

          const rawItPayments = Array.isArray(rootObjAny?.ScheduleIT?.TaxPayment)
            ? rootObjAny.ScheduleIT.TaxPayment
            : [];
          const challans = rawItPayments
            .map((p: any) => ({
              bsrCode: String(p?.BSRCode || ''),
              dateOfDeposit: String(p?.DateDep || p?.DateOfDeposit || ''),
              challanSerialNo: String(p?.SrlNoOfChaln || p?.ChallanSerialNo || ''),
              amount: Number(p?.Amt || p?.Amount || 0),
            }))
            .filter((c: any) => c.amount > 0 || c.bsrCode || c.challanSerialNo);

          const netPayableOrRefund =
            financials.totalTaxLiability !== null || financials.totalTaxPaidOrCredit !== null
              ? (financials.totalTaxLiability || 0) - (financials.totalTaxPaidOrCredit || 0)
              : null;

          const dedBk = legacyParsed.importLog.parsedDetails?.deductionsBreakdown;

          itrExtract = {
            formType: insp.detectedForm || legacyParsed.itrRecord?.itrForm || null,
            schemaVersion: insp.schemaVersion || null,
            filingStatus: insp.filingStatus || legacyParsed.itrRecord?.status || null,
            regime: legacyParsed.itrRecord?.regime || null,
            taxpayerName: extractedName,
            pan: extractedPan,
            ay: extractedAy,
            fy: extractedFy,
            ackNo: legacyParsed.itrRecord?.ackNo || null,
            filingDate: legacyParsed.itrRecord?.filedDate || null,
            salaryIncome: financials.salaryIncome,
            housePropertyIncome: financials.housePropertyIncome,
            businessIncome: financials.businessIncome,
            capitalGains: financials.capitalGainsIncome,
            otherSourcesIncome: financials.otherSourcesIncome,
            grossTotalIncome: financials.grossTotalIncome,
            deductionsVia: financials.chapterViaDeductions,
            totalIncome: financials.taxableIncome,
            totalTaxPayable: financials.totalTaxLiability,
            tdsCredit: financials.tdsAmount,
            advanceSelfAssessmentTax: financials.advanceSelfTax,
            netPayableOrRefund,
            unmappedKeysCount: unmappedKeys.length,
            unmappedKeys,
            tdsSchedule: schedTdsList.length > 0 ? schedTdsList : undefined,
            challans: challans.length > 0 ? challans : undefined,
            bankAccounts:
              legacyParsed.importLog.parsedDetails?.bankAccounts &&
              legacyParsed.importLog.parsedDetails.bankAccounts.length > 0
                ? legacyParsed.importLog.parsedDetails.bankAccounts
                : undefined,
            deductionsBreakdown:
              dedBk && (dedBk.sec80C || dedBk.sec80D || dedBk.sec80CCD || dedBk.sec80G || dedBk.otherChapVIA)
                ? {
                    sec80C: dedBk.sec80C,
                    sec80D: dedBk.sec80D,
                    sec80CCD: dedBk.sec80CCD,
                    sec80G: dedBk.sec80G,
                    other: dedBk.otherChapVIA,
                  }
                : undefined,
          };
        } catch (itrErr: any) {
          if (insp.isValidItr === false && insp.rejectionReason) {
            errorCategory = 'Schema Mismatch';
            throw new Error(insp.rejectionReason);
          }
          throw itrErr;
        }
      } else if (category === 'BankStatement') {
        const b = parseBankStatementSpreadsheetOrText({ text: decoded });
        bankExtract = b.bankExtract;
        financials = b.financials;
        extractedPan = b.pan || currentJson.pan || extractPanFromText(decoded) || null;
        extractedAy = b.ay;
        extractedFy = b.fy;
      } else {
        extractedPan = extractPanFromText(decoded);
        extractedName = currentJson.name || currentJson.taxpayerName || currentJson.clientName || null;
        const yp = normalizeYearPair(currentJson.ay || null, currentJson.fy || null);
        extractedAy = yp.ay;
        extractedFy = yp.fy;
        financials.grossTotalIncome = firstPresentNumber(currentJson.grossTotalIncome, currentJson.totalIncome);
        financials.tdsAmount = firstPresentNumber(currentJson.tds, currentJson.tdsAmount);
        confidenceLevel = 'Low';
        extractionStatus = 'Partial';
        doubtfulFields.push('JSON Schema Structure');
        validationWarnings.push('Unrecognized JSON schema — extracted top-level metadata only.');
      }
    } else if (detectedFormat === 'PDF') {
      extractionMethod = 'PDF.js Coordinate Layout + Stream Fallback';
      const pdfjsRes = await extractPdfViaPdfjs(input.buffer, filePassword);

      if (pdfjsRes.passwordRequired) {
        isEncryptedPdf = true;
        extractionStatus = 'Password Required';
        confidenceLevel = 'Low';
        errorCategory = 'Encrypted / Password Required';
        validationWarnings.push(
          pdfjsRes.errorMessage || 'PDF is password-protected. Provide authorised password to decrypt and extract.'
        );
        const clsPwd = classifyDocumentCategoryAdaptive({
          fileName: input.fileName,
          text: '',
          categoryOverride: options.categoryOverride,
        });
        category = clsPwd.category;
        categoryConfidence = 'Low';
        doubtfulFields.push('PDF Password Required');
      } else {
        if (filePassword) passwordApplied = true;
        const bestEffort = await extractPdfTextBestEffort(input.buffer);
        if (!bestEffort.isValidPdfHeader && pdfjsRes.text.trim().length === 0) {
          errorCategory = 'Corrupt File';
          throw new Error(`Invalid PDF file header in "${input.fileName}". File may be corrupted or renamed.`);
        }
        pagesOrSheetsProcessed = Math.max(pdfjsRes.pageCount || 1, bestEffort.pageCountEstimate || 1);
        sheetOrSectionNames = Array.from({ length: pagesOrSheetsProcessed }, (_, i) => `Page ${i + 1}`);
        textContent =
          pdfjsRes.text.trim().length >= bestEffort.text.trim().length
            ? pdfjsRes.text.trim()
            : bestEffort.text.trim();
        if (pdfjsRes.text.trim().length > 0 && bestEffort.text.trim().length > pdfjsRes.text.trim().length * 1.4) {
          textContent = bestEffort.text.trim();
        }
        isScannedOrImage = textContent.trim().length < 20;

        // AI OCR fallback for scanned / image-based PDFs
        if (isScannedOrImage && options.ocrFallback) {
          try {
            const ocrRes = await options.ocrFallback({
              fileName: input.fileName,
              mimeType,
              buffer: input.buffer,
              textHint: textContent,
            });
            const ocrCombined = [
              ocrRes?.text || '',
              ocrRes?.summary || '',
              Array.isArray(ocrRes?.rows) && ocrRes.rows.length > 0
                ? ocrRes.rows.map((r) => Object.values(r).join(' | ')).join('\n')
                : '',
            ]
              .filter(Boolean)
              .join('\n')
              .trim();
            if (ocrCombined.length > 20) {
              textContent = ocrCombined;
              if (ocrRes?.detectedPan && !extractedPan) extractedPan = ocrRes.detectedPan;
              if (ocrRes?.detectedTan && !extractedTan) extractedTan = ocrRes.detectedTan;
              isScannedOrImage = false;
              extractionMethod = 'AI Vision OCR Extraction Fallback';
              confidenceLevel = 'Medium';
              validationWarnings.push('Processed via Server AI OCR extraction; verify extracted values before ITR approval.');
            }
          } catch {
            // Non-fatal: continue with OCR / Review Required flag
          }
        }

        const cls = classifyDocumentCategoryAdaptive({
          fileName: input.fileName,
          text: textContent,
          categoryOverride: options.categoryOverride,
        });
        category = cls.category;
        categoryConfidence = cls.confidence;

        if (isScannedOrImage || textContent.trim().length < 15) {
          extractionStatus = 'OCR / Review Required';
          confidenceLevel = 'Low';
          doubtfulFields.push('Scanned PDF Text Layer');
          validationWarnings.push(
            'Scanned / image-based PDF detected with minimal selectable text. OCR extraction or manual verification required before applying to tax return.'
          );
        } else {
          await applyStructuredTextOrTableProfile(category, textContent, extractedTables);
        }
      }
    } else if (detectedFormat === 'XLSX' || detectedFormat === 'XLSM') {
      extractionMethod = 'Multi-Sheet OOXML Workbook Parser';
      let wb: XLSX.WorkBook;
      try {
        wb = XLSX.read(new Uint8Array(input.buffer), { type: 'array' });
      } catch (xlErr: any) {
        errorCategory = 'Corrupt File';
        throw new Error(`Unable to read ${ext.toUpperCase()} workbook: ${xlErr?.message || 'Corrupt file'}`);
      }
      if (!wb.SheetNames || wb.SheetNames.length === 0) {
        errorCategory = 'Empty Extraction';
        throw new Error('Spreadsheet contains zero worksheets.');
      }

      pagesOrSheetsProcessed = wb.SheetNames.length;
      sheetOrSectionNames = [...wb.SheetNames];
      const allSheetTexts: string[] = [];

      for (const sName of wb.SheetNames) {
        const rawGrid = XLSX.utils.sheet_to_json(wb.Sheets[sName], { header: 1, defval: '' }) as any[][];
        const nonEmptyRows = rawGrid.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
        if (nonEmptyRows.length === 0) continue;
        if (!sheetRows) sheetRows = nonEmptyRows;

        // Locate probable header row inside first 15 rows for structured table display
        let hdrIdx = 0;
        for (let i = 0; i < Math.min(12, nonEmptyRows.length); i++) {
          const filledCells = nonEmptyRows[i].filter((c) => String(c ?? '').trim() !== '').length;
          if (filledCells >= 3) {
            hdrIdx = i;
            break;
          }
        }
        const headers = nonEmptyRows[hdrIdx].map((c, idx) => String(c ?? '').trim() || `Col_${idx + 1}`);
        const dataRows = nonEmptyRows.slice(hdrIdx + 1, hdrIdx + 201).map((r) =>
          headers.map((_, cIdx) => String(r[cIdx] ?? '').trim())
        );
        extractedTables.push({
          id: `tbl-xl-${uid()}`,
          sheetOrSectionName: sName,
          headers,
          rows: dataRows,
          totalRowCount: Math.max(0, nonEmptyRows.length - hdrIdx - 1),
        });

        allSheetTexts.push(
          `--- Sheet: ${sName} ---\n` +
            nonEmptyRows
              .slice(0, 120)
              .map((r) => r.map((c) => String(c ?? '').trim()).filter(Boolean).join(' | '))
              .join('\n')
        );
      }

      textContent = allSheetTexts.join('\n\n');
      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: textContent,
        tables: extractedTables,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category === 'Other' ? 'BankStatement' : cls.category;
      categoryConfidence = cls.confidence;
      await applyStructuredTextOrTableProfile(category, textContent, extractedTables, sheetRows);
    } else if (detectedFormat === 'CSV' || detectedFormat === 'TSV') {
      extractionMethod = `${detectedFormat} Delimiter-Aware Grid Parser`;
      const decoded = decodeUploadedTextBuffer(input.buffer);
      const delim = detectedFormat === 'TSV' ? '\t' : ',';
      const parsedGrid = parseDelimitedGrid(decoded, delim);
      if (parsedGrid.length === 0) {
        errorCategory = 'Empty Extraction';
        throw new Error(`${detectedFormat} file contains no tabular rows.`);
      }
      sheetRows = parsedGrid;
      let hdrIdx = 0;
      for (let i = 0; i < Math.min(10, parsedGrid.length); i++) {
        if (parsedGrid[i].filter(Boolean).length >= 3) {
          hdrIdx = i;
          break;
        }
      }
      const headers = parsedGrid[hdrIdx].map((h, i) => h || `Col_${i + 1}`);
      extractedTables.push({
        id: `tbl-delim-${uid()}`,
        sheetOrSectionName: `${detectedFormat} Data`,
        headers,
        rows: parsedGrid.slice(hdrIdx + 1, hdrIdx + 250),
        totalRowCount: Math.max(0, parsedGrid.length - hdrIdx - 1),
      });
      sheetOrSectionNames = [`${detectedFormat} Table`];
      textContent = parsedGrid.slice(0, 120).map((r) => r.join(' | ')).join('\n');

      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: textContent,
        tables: extractedTables,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category === 'Other' ? 'BankStatement' : cls.category;
      categoryConfidence = cls.confidence;
      await applyStructuredTextOrTableProfile(category, textContent, extractedTables, sheetRows);
    } else if (detectedFormat === 'HTML') {
      extractionMethod = 'HTML DOM-Free Table & Text Extractor';
      const htmlRaw = decodeUploadedTextBuffer(input.buffer);
      const htmlParsed = extractHtmlTablesAndText(htmlRaw);
      textContent = htmlParsed.text;
      extractedTables.push(...htmlParsed.tables);
      sheetOrSectionNames = htmlParsed.tables.map((t) => t.sheetOrSectionName);
      pagesOrSheetsProcessed = Math.max(1, htmlParsed.tables.length);
      if (htmlParsed.tables.length > 0) {
        sheetRows = [htmlParsed.tables[0].headers, ...htmlParsed.tables[0].rows];
      }

      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: textContent,
        tables: extractedTables,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category;
      categoryConfidence = cls.confidence;
      await applyStructuredTextOrTableProfile(category, textContent, extractedTables, sheetRows);
    } else if (detectedFormat === 'DOCX' || detectedFormat === 'DOC') {
      extractionMethod = detectedFormat === 'DOCX' ? 'DOCX Mammoth + OOXML Table Parser' : 'Legacy Word Text Extractor';
      const wordRes = await extractWordDocumentContent(input.buffer, detectedFormat);
      textContent = wordRes.text;
      extractedTables.push(...wordRes.tables);
      sheetOrSectionNames = wordRes.tables.map((t) => t.sheetOrSectionName);
      if (wordRes.tables.length > 0) {
        sheetRows = [wordRes.tables[0].headers, ...wordRes.tables[0].rows];
      }

      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: textContent,
        tables: extractedTables,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category;
      categoryConfidence = cls.confidence;
      if (textContent.trim().length < 15 && extractedTables.length === 0) {
        extractionStatus = 'Partial';
        confidenceLevel = 'Low';
        doubtfulFields.push('Word Document Content');
        validationWarnings.push('Word document contained minimal readable text or embedded image scans only.');
      } else {
        await applyStructuredTextOrTableProfile(category, textContent, extractedTables, sheetRows);
      }
    } else if (detectedFormat === 'XML') {
      extractionMethod = 'XXE-Safe XML Tag & Record Extractor';
      const xmlText = decodeUploadedTextBuffer(input.buffer);
      if (/<!DOCTYPE/i.test(xmlText) || /<!ENTITY/i.test(xmlText)) {
        errorCategory = 'Security Blocked';
        throw new Error('Blocked potentially unsafe XML DOCTYPE / ENTITY (XXE protection).');
      }
      const xmlParsed = extractStructuredXmlContent(xmlText);
      textContent = xmlParsed.text || xmlText.slice(0, 6000);
      extractedTables.push(...xmlParsed.tables);
      sheetOrSectionNames = xmlParsed.tables.map((t) => t.sheetOrSectionName);
      if (xmlParsed.tables.length > 0) {
        sheetRows = [xmlParsed.tables[0].headers, ...xmlParsed.tables[0].rows];
      }

      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: `${xmlText.slice(0, 3000)}\n${textContent}`,
        tables: extractedTables,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category;
      categoryConfidence = cls.confidence;
      await applyStructuredTextOrTableProfile(category, textContent, extractedTables, sheetRows);
      if ((confidenceLevel as ConfidenceLevel) === 'Low' && extractedPan) confidenceLevel = 'Medium';
    } else if (detectedFormat === 'TXT') {
      extractionMethod = 'Adaptive Text / Caret / Delimited Parser';
      textContent = decodeUploadedTextBuffer(input.buffer);
      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: textContent,
        categoryOverride: options.categoryOverride,
      });
      category = cls.category === 'Other' && textContent.includes('^') ? 'Form26AS' : cls.category;
      categoryConfidence = cls.confidence;
      await applyStructuredTextOrTableProfile(category, textContent, extractedTables);
    } else if (detectedFormat === 'IMAGE') {
      extractionMethod = 'Raster Image Visual / AI OCR';
      isScannedOrImage = true;
      const cls = classifyDocumentCategoryAdaptive({
        fileName: input.fileName,
        text: '',
        categoryOverride: options.categoryOverride,
      });
      category = cls.category;
      categoryConfidence = cls.confidence;

      if (options.ocrFallback) {
        try {
          const ocrRes = await options.ocrFallback({
            fileName: input.fileName,
            mimeType,
            buffer: input.buffer,
          });
          const ocrCombined = [
            ocrRes?.text || '',
            ocrRes?.summary || '',
            Array.isArray(ocrRes?.rows) && ocrRes.rows.length > 0
              ? ocrRes.rows.map((r) => Object.values(r).join(' | ')).join('\n')
              : '',
          ]
            .filter(Boolean)
            .join('\n')
            .trim();
          if (ocrCombined.length > 10) {
            textContent = ocrCombined;
            isScannedOrImage = false;
            extractionMethod = 'Image AI OCR + Structured Mapper';
            const postCls = classifyDocumentCategoryAdaptive({
              fileName: input.fileName,
              text: textContent,
              categoryOverride: options.categoryOverride,
            });
            if (postCls.category !== 'Other') {
              category = postCls.category;
              categoryConfidence = postCls.confidence;
            }
            await applyStructuredTextOrTableProfile(category, textContent, extractedTables);
            if (!extractedPan && ocrRes?.detectedPan) extractedPan = ocrRes.detectedPan;
            if (!extractedTan && ocrRes?.detectedTan) extractedTan = ocrRes.detectedTan;
            extractionStatus = 'Extracted';
            confidenceLevel = 'Medium';
            validationWarnings.push('Extracted via Image OCR fallback — verify numbers & PAN before final ITR posting.');
          } else {
            extractionStatus = 'OCR / Review Required';
            confidenceLevel = 'Low';
            doubtfulFields.push('Image OCR Text');
          }
        } catch {
          extractionStatus = 'OCR / Review Required';
          confidenceLevel = 'Low';
          doubtfulFields.push('Image OCR Text');
        }
      } else {
        extractionStatus = 'OCR / Review Required';
        confidenceLevel = 'Low';
        doubtfulFields.push('Image OCR Text');
        validationWarnings.push('Image upload requires OCR or manual entry before posting.');
      }
    } else {
      errorCategory = 'Unsupported Format';
      throw new Error(`Unsupported file extension ".${ext || 'unknown'}" for automated extraction.`);
    }
  } catch (err: any) {
    const errMsg = err?.message || `Failed to extract "${input.fileName}".`;
    validationErrors.push(errMsg);
    const errCat: DocumentProcessingErrorEntry['errorCategory'] = errorCategory || 'Parse Error';
    const failedRec: DocumentIntelligenceRecord = {
      docId,
      batchId,
      originalFileName: input.fileName,
      originalExtension: ext,
      storedFileName,
      sha256Hash,
      fileSizeBytes,
      mimeType,
      uploadedAt: now,
      uploadedBy: options.uploaderName,
      parserVersion: DOC_INTEL_PARSER_VERSION,
      documentCategory: category,
      categoryConfidence: 'Low',
      detectedFormat,
      isScannedOrImage,
      extensionMismatchNote: formatSig.extensionMismatchNote,
      clientCode: options.selectedClientCode || 'UNMAPPED',
      clientName: 'Extraction Failed',
      pan: extractedPan,
      extractedTaxpayerName: extractedName,
      tan: extractedTan,
      gstin: extractedGstin,
      ay: extractedAy,
      fy: extractedFy,
      taxYear: null,
      governingAct: null,
      selectedClientCodeAtUpload: options.selectedClientCode,
      expectedClientPan: null,
      panMismatch: false,
      uploadStatus: 'Uploaded',
      extractionStatus: 'Failed',
      validationStatus: 'Failed',
      reviewStatus: 'Needs Clarification',
      confidenceLevel: 'Low',
      extractedFinancials: emptyFinancialSummary(),
      missingFields: ['Extraction failed'],
      unmappedKeys,
      validationWarnings,
      validationErrors,
      rawTextSnippet: textContent.slice(0, 1500) || undefined,
      rawJsonString,
      previewDataUrl: input.previewDataUrl,
      parentArchiveDocId: params.parentArchiveDocId,
      archiveEntryPath: params.archiveEntryPath,
      manualCorrections: [],
      auditHistory: [
        { id: uid(), timestamp: now, stage: 'Error', actor: options.uploaderName, summary: errMsg },
      ],
      reviewerComments: '',
      versionNumber,
      versionHistory: [
        {
          versionNumber,
          uploadedAt: now,
          uploadedBy: options.uploaderName,
          originalFileName: input.fileName,
          sha256Hash,
          fileSizeBytes,
          remarks: `Failed during ${errCat}`,
        },
      ],
      retryCount: 0,
      updatedAt: now,
    };

    return {
      record: failedRec,
      errorEntry: {
        id: `derr-${uid()}`,
        docId,
        batchId,
        originalFileName: input.fileName,
        stage: errCat === 'Security Blocked' ? 'Security' : 'Parse',
        errorCategory: errCat,
        errorDescription: errMsg,
        timestamp: now,
        retryCount: 0,
        parserVersion: DOC_INTEL_PARSER_VERSION,
        userAction: 'Isolated failure — retry individually',
        finalStatus: 'Open',
      },
    };
  }

  // Year & Act resolution (strictly derived from file if present)
  const normYears = normalizeYearPair(extractedAy, extractedFy);
  const resolvedAy = normYears.ay;
  const resolvedFy = normYears.fy;

  // Client & PAN Mismatch Resolution
  const clientRes = resolveIndependentClientMapping({
    extractedPan,
    extractedName,
    selectedClientCode: options.selectedClientCode,
    clients: options.clients || [],
  });
  validationWarnings.push(...clientRes.validationWarnings);
  validationErrors.push(...clientRes.validationErrors);

  if (isDuplicateBytes && existingHashMatch) {
    validationWarnings.push(
      `Duplicate file byte hash detected (matches "${existingHashMatch.originalFileName}"). Created version v${versionNumber} alert without overwriting prior record.`
    );
  }

  const missingFields: string[] = [];
  if (!extractedPan) missingFields.push('PAN');
  if (!resolvedAy && category !== 'PANCard' && category !== 'BankStatement') missingFields.push('Assessment Year');
  if (category === 'Form16' && financials.tdsAmount === null) missingFields.push('Total Tax Deducted');
  if (category === 'Form16A' && financials.tdsAmount === null) missingFields.push('TDS Deducted');
  if (category === 'Form26AS' && financials.tdsAmount === null && financials.advanceSelfTax === null) missingFields.push('TDS Deposited');
  if (category === 'BankStatement' && financials.bankCreditsTotal === null && financials.bankDebitsTotal === null) {
    missingFields.push('Transaction Credits/Debits');
  }

  const validationStatus: DocumentIntelligenceRecord['validationStatus'] =
    validationErrors.length > 0 || clientRes.panMismatch
      ? 'Failed'
      : validationWarnings.length > 0 ||
        missingFields.length > 0 ||
        extractionStatus === 'OCR / Review Required' ||
        extractionStatus === 'Password Required' ||
        extractionStatus === 'Partial'
      ? 'Warning'
      : 'Passed';

  const reviewStatus: DocumentIntelligenceRecord['reviewStatus'] = clientRes.panMismatch
    ? 'PAN Mismatch Blocked'
    : 'Pending Review';

  if (missingFields.length > 1 && confidenceLevel === 'High') {
    confidenceLevel = 'Medium';
  }

  const interpretedTransactions = buildInterpretedTransactionsFromExtracts({
    docId,
    originalFileName: input.fileName,
    category,
    isLowConfidence: confidenceLevel === 'Low',
    aisExtract,
    tisExtract,
    form26AsExtract,
    form16Extract,
    form16AExtract,
    bankExtract,
    supportingExtract,
    itrExtract,
  });

  const qualityReport = buildQualityReportForDocument({
    category,
    signatureLabel: formatSig.signatureLabel,
    extractionMethod,
    parserProfileUsed,
    pagesOrSheetsProcessed,
    sheetOrSectionNames,
    interpretedTransactions,
    financials,
    missingFields,
    doubtfulFields,
    panMismatch: clientRes.panMismatch,
    clientCode: clientRes.clientCode,
    pan: extractedPan,
    extractionStatus,
    confidenceLevel,
    form26AsExtract,
    bankExtract,
    form16Extract,
  });

  const record: DocumentIntelligenceRecord = {
    docId,
    batchId,
    originalFileName: input.fileName,
    originalExtension: ext,
    storedFileName,
    sha256Hash,
    fileSizeBytes,
    mimeType,
    uploadedAt: now,
    uploadedBy: options.uploaderName,
    parserVersion: DOC_INTEL_PARSER_VERSION,
    documentCategory: category,
    categoryConfidence,
    detectedFormat,
    isScannedOrImage,
    isEncryptedPdf,
    passwordApplied,
    extensionMismatchNote: formatSig.extensionMismatchNote,
    clientCode: clientRes.clientCode,
    clientName: clientRes.clientName,
    pan: extractedPan,
    extractedTaxpayerName: extractedName,
    tan: extractedTan,
    gstin: extractedGstin,
    ay: resolvedAy,
    fy: resolvedFy,
    taxYear: normYears.taxYear,
    governingAct: normYears.governingAct,
    selectedClientCodeAtUpload: options.selectedClientCode,
    expectedClientPan: clientRes.expectedClientPan,
    panMismatch: clientRes.panMismatch,
    panMismatchReason: clientRes.panMismatchReason,
    uploadStatus: isDuplicateBytes ? 'Duplicate Detected' : 'Uploaded',
    extractionStatus,
    validationStatus,
    reviewStatus,
    confidenceLevel,
    extractedFinancials: financials,
    aisExtract,
    tisExtract,
    form26AsExtract,
    form168Extract,
    itrExtract,
    form16Extract,
    form16AExtract,
    bankExtract,
    panCardExtract,
    supportingExtract,
    interpretedTransactions,
    extractedTables: extractedTables.length > 0 ? extractedTables : undefined,
    qualityReport,
    missingFields,
    unmappedKeys,
    validationWarnings,
    validationErrors,
    rawTextSnippet: textContent.slice(0, 8000) || undefined,
    rawJsonString,
    previewDataUrl: input.previewDataUrl,
    parentArchiveDocId: params.parentArchiveDocId,
    archiveEntryPath: params.archiveEntryPath,
    manualCorrections: [],
    auditHistory: [
      {
        id: uid(),
        timestamp: now,
        stage: 'Extract',
        actor: options.uploaderName,
        summary: `Extracted "${input.fileName}" (${detectedFormat} -> ${category}) · PAN: ${extractedPan || 'Not Available'} · AY: ${resolvedAy || 'Not Available'} · Txns: ${interpretedTransactions.length}`,
      },
    ],
    reviewerComments: '',
    versionNumber,
    versionHistory: [
      {
        versionNumber,
        uploadedAt: now,
        uploadedBy: options.uploaderName,
        originalFileName: input.fileName,
        sha256Hash,
        fileSizeBytes,
        remarks: isDuplicateBytes ? 'Duplicate hash uploaded (non-destructive version logged)' : 'Initial extraction',
      },
    ],
    isDuplicateOfDocId: existingHashMatch?.docId || existingSameNameSameBatch,
    retryCount: 0,
    updatedAt: now,
  };

  let errorEntry: DocumentProcessingErrorEntry | undefined;
  if (clientRes.panMismatch) {
    errorEntry = {
      id: `derr-${uid()}`,
      docId,
      batchId,
      originalFileName: input.fileName,
      stage: 'PAN Match',
      errorCategory: 'PAN Mismatch',
      errorDescription: clientRes.panMismatchReason || 'PAN mismatch detected',
      timestamp: now,
      retryCount: 0,
      parserVersion: DOC_INTEL_PARSER_VERSION,
      userAction: 'Verify PAN & assign correct client before approval',
      finalStatus: 'Open',
    };
  } else if (isDuplicateBytes) {
    errorEntry = {
      id: `derr-${uid()}`,
      docId,
      batchId,
      originalFileName: input.fileName,
      stage: 'Upload',
      errorCategory: 'Duplicate Upload',
      errorDescription: `Duplicate SHA-256 checksum matching "${existingHashMatch?.originalFileName || 'prior upload'}". Logged as v${versionNumber} without overwriting existing records.`,
      timestamp: now,
      retryCount: 0,
      parserVersion: DOC_INTEL_PARSER_VERSION,
      userAction: 'Duplicate flagged cleanly; review or dismiss',
      finalStatus: 'Open',
    };
  } else if (extractionStatus === 'Password Required') {
    errorEntry = {
      id: `derr-${uid()}`,
      docId,
      batchId,
      originalFileName: input.fileName,
      stage: 'Extract',
      errorCategory: 'Encrypted / Password Required',
      errorDescription: `Password-protected PDF "${input.fileName}" requires authorised PDF password to decrypt and extract.`,
      timestamp: now,
      retryCount: 0,
      parserVersion: DOC_INTEL_PARSER_VERSION,
      userAction: 'Provide PDF password and click Retry with Password',
      finalStatus: 'Open',
    };
  } else if (extractionStatus === 'OCR / Review Required') {
    errorEntry = {
      id: `derr-${uid()}`,
      docId,
      batchId,
      originalFileName: input.fileName,
      stage: 'Extract',
      errorCategory: 'OCR / Scanned Document',
      errorDescription: `Scanned or image document "${input.fileName}" requires OCR verification or manual data review.`,
      timestamp: now,
      retryCount: 0,
      parserVersion: DOC_INTEL_PARSER_VERSION,
      userAction: 'Manual review / OCR verification needed',
      finalStatus: 'Open',
    };
  }

  return { record, errorEntry };
}

/**
 * Main entry point for processing 1 to N uploaded files in an isolated, fault-tolerant batch.
 * Never allows one failing file to abort or overwrite sibling files.
 */
export async function processMultiFileDocumentBatch(
  inputs: UploadedRawFileInput[],
  options: BatchProcessOptions
): Promise<BatchProcessOutput> {
  const now = new Date().toISOString();
  const batchId = `batch-${uid()}`;
  const existingRecords = options.existingRecords || [];
  const seenHashes = new Map<string, string>();
  const newRecords: DocumentIntelligenceRecord[] = [];
  const errorEntries: DocumentProcessingErrorEntry[] = [];

  for (const rawInput of inputs) {
    const ext = getExt(rawInput.fileName);

    if (ext === 'zip' || rawInput.mimeType === 'application/zip') {
      const archiveDocId = `zip-${uid()}`;
      try {
        // Pre-scan raw ZIP Local & Central Directory headers before JSZip normalizes `../` paths
        const rawBytes = new Uint8Array(rawInput.buffer);
        const view = new DataView(rawInput.buffer, 0, rawInput.buffer.byteLength);
        const dec = new TextDecoder('utf-8', { fatal: false });
        const blockedRawPaths = new Set<string>();
        for (let i = 0; i + 30 < rawBytes.length; i++) {
          if (rawBytes[i] === 0x50 && rawBytes[i + 1] === 0x4b) {
            if (rawBytes[i + 2] === 0x03 && rawBytes[i + 3] === 0x04 && i + 30 <= rawBytes.length) {
              const nameLen = view.getUint16(i + 26, true);
              if (nameLen > 0 && i + 30 + nameLen <= rawBytes.length) {
                const rawName = dec.decode(rawBytes.subarray(i + 30, i + 30 + nameLen)).replace(/\\/g, '/');
                if (rawName.startsWith('/') || rawName.split('/').some((seg) => seg === '..')) {
                  blockedRawPaths.add(rawName);
                }
              }
            } else if (rawBytes[i + 2] === 0x01 && rawBytes[i + 3] === 0x02 && i + 46 <= rawBytes.length) {
              const nameLen = view.getUint16(i + 28, true);
              if (nameLen > 0 && i + 46 + nameLen <= rawBytes.length) {
                const rawName = dec.decode(rawBytes.subarray(i + 46, i + 46 + nameLen)).replace(/\\/g, '/');
                if (rawName.startsWith('/') || rawName.split('/').some((seg) => seg === '..')) {
                  blockedRawPaths.add(rawName);
                }
              }
            }
          }
        }
        const blockedLeafNames = new Set<string>();
        blockedRawPaths.forEach((rawName) => {
          const leaf = rawName.split('/').pop() || rawName;
          if (leaf) blockedLeafNames.add(leaf);
          errorEntries.push({
            id: `derr-${uid()}`,
            docId: archiveDocId,
            batchId,
            originalFileName: `${rawInput.fileName}::${rawName}`,
            stage: 'Security',
            errorCategory: 'Security Blocked',
            errorDescription: `Blocked Zip-Slip path traversal entry "${rawName}" inside "${rawInput.fileName}".`,
            timestamp: now,
            retryCount: 0,
            parserVersion: DOC_INTEL_PARSER_VERSION,
            userAction: 'Malicious entry skipped safely',
            finalStatus: 'Open',
          });
        });

        const zip = await JSZip.loadAsync(rawInput.buffer);
        const entries = Object.values(zip.files).filter((e) => !e.dir);
        if (entries.length === 0) {
          errorEntries.push({
            id: `derr-${uid()}`,
            docId: archiveDocId,
            batchId,
            originalFileName: rawInput.fileName,
            stage: 'Parse',
            errorCategory: 'Empty Extraction',
            errorDescription: `ZIP archive "${rawInput.fileName}" contained no files.`,
            timestamp: now,
            retryCount: 0,
            parserVersion: DOC_INTEL_PARSER_VERSION,
            userAction: 'Upload non-empty archive',
            finalStatus: 'Open',
          });
          continue;
        }
        for (const entry of entries) {
          // Zip-Slip path traversal protection (both normalized and JSZip-stripped leaf guard)
          const normPath = entry.name.replace(/\\/g, '/');
          if (normPath.startsWith('/') || normPath.split('/').some((seg) => seg === '..')) {
            if (!blockedRawPaths.has(normPath)) {
              errorEntries.push({
                id: `derr-${uid()}`,
                docId: archiveDocId,
                batchId,
                originalFileName: `${rawInput.fileName}::${entry.name}`,
                stage: 'Security',
                errorCategory: 'Security Blocked',
                errorDescription: `Blocked Zip-Slip path traversal entry "${entry.name}" inside "${rawInput.fileName}".`,
                timestamp: now,
                retryCount: 0,
                parserVersion: DOC_INTEL_PARSER_VERSION,
                userAction: 'Malicious entry skipped safely',
                finalStatus: 'Open',
              });
            }
            continue;
          }
          if (blockedLeafNames.has(normPath) || blockedLeafNames.has(normPath.split('/').pop() || '')) {
            continue;
          }
          const leafName = normPath.split('/').pop() || normPath;
          const entryBuf = await entry.async('arraybuffer');
          const res = await processSingleFileItem({
            input: {
              fileName: leafName,
              buffer: entryBuf,
              sizeBytes: entryBuf.byteLength,
            },
            batchId,
            options,
            seenHashesInBatch: seenHashes,
            existingRecords: [...existingRecords, ...newRecords],
            parentArchiveDocId: archiveDocId,
            archiveEntryPath: normPath,
          });
          newRecords.push(res.record);
          if (res.errorEntry) errorEntries.push(res.errorEntry);
        }
      } catch (zipErr: any) {
        errorEntries.push({
          id: `derr-${uid()}`,
          docId: archiveDocId,
          batchId,
          originalFileName: rawInput.fileName,
          stage: 'Parse',
          errorCategory: 'Corrupt File',
          errorDescription: `Corrupt ZIP archive "${rawInput.fileName}": ${zipErr?.message || 'Unable to unpack archive'}`,
          timestamp: now,
          retryCount: 0,
          parserVersion: DOC_INTEL_PARSER_VERSION,
          userAction: 'Re-upload valid ZIP archive',
          finalStatus: 'Open',
        });
      }
      continue;
    }

    const res = await processSingleFileItem({
      input: rawInput,
      batchId,
      options,
      seenHashesInBatch: seenHashes,
      existingRecords: [...existingRecords, ...newRecords],
    });
    newRecords.push(res.record);
    if (res.errorEntry) errorEntries.push(res.errorEntry);
  }

  const allDocsForRecon = [...newRecords, ...existingRecords];
  const reconciliations = buildDocumentReconciliations(allDocsForRecon, []);

  const batch: DocumentBatchRecord = {
    batchId,
    createdAt: now,
    uploadedBy: options.uploaderName,
    selectedClientCode: options.selectedClientCode || 'AUTO',
    selectedAyOrFy: options.defaultAy || options.defaultFy || '',
    totalFiles: newRecords.length,
    extractedCount: newRecords.filter((r) => r.extractionStatus === 'Extracted').length,
    warningCount: newRecords.filter((r) => r.validationStatus === 'Warning').length,
    failedCount: newRecords.filter((r) => r.extractionStatus === 'Failed').length,
    duplicateCount: newRecords.filter((r) => r.uploadStatus === 'Duplicate Detected').length,
    docIds: newRecords.map((r) => r.docId),
  };

  return { batch, newRecords, errorEntries, reconciliations };
}

/**
 * Reconciles AIS, TIS, Form 26AS, Pre-filled ITR, Form 16/Bank, and Saved Computation
 * separately per Client / PAN & AY / FY.
 */
export function buildDocumentReconciliations(
  records: DocumentIntelligenceRecord[],
  taxComputations: TaxComputationRecord[]
): DocumentReconciliationItem[] {
  const groups = new Map<string, DocumentIntelligenceRecord[]>();
  for (const r of records) {
    if (r.extractionStatus === 'Failed') continue;
    const identity = r.pan || r.clientCode || 'UNMAPPED';
    const yearKey = r.ay || r.fy || 'UNSPECIFIED';
    const key = `${identity}|${yearKey}`;
    const list = groups.get(key) || [];
    list.push(r);
    groups.set(key, list);
  }

  const out: DocumentReconciliationItem[] = [];
  for (const [, docs] of groups.entries()) {
    const pan = docs.find((d) => d.pan)?.pan || null;
    const clientCode = docs.find((d) => d.clientCode && d.clientCode !== 'UNMAPPED' && d.clientCode !== 'PAN_MISMATCH_REVIEW')?.clientCode || docs[0].clientCode;
    const ay = docs.find((d) => d.ay)?.ay || null;
    const fy = docs.find((d) => d.fy)?.fy || null;

    const aisDoc = docs.find((d) => d.documentCategory === 'AIS');
    const tisDoc = docs.find((d) => d.documentCategory === 'TIS');
    const f26Doc = docs.find((d) => d.documentCategory === 'Form26AS' || d.documentCategory === 'Form168');
    const itrDoc = docs.find((d) => d.documentCategory === 'PrefilledITR' || d.documentCategory === 'FiledITR');
    const f16Doc = docs.find((d) =>
      d.documentCategory === 'Form16' ||
      d.documentCategory === 'Form16A' ||
      d.documentCategory === 'Form130' ||
      d.documentCategory === 'Form131' ||
      d.documentCategory === 'Form132' ||
      d.documentCategory === 'Form133' ||
      d.documentCategory === 'SalarySlip'
    );
    const bankDoc = docs.find((d) => d.documentCategory === 'BankStatement' || d.documentCategory === 'InterestCertificate');

    const comp = taxComputations.find(
      (c) => (c.code === clientCode || (pan && c.pan === pan)) && (!fy || c.fy === fy)
    );

    const hasPanMismatch = docs.some((d) => d.panMismatch);
    const sourceDocIds = docs.map((d) => d.docId);

    const metrics: Array<{
      key: string;
      label: string;
      sectionRef: string;
      ais: NullableFinancial;
      tis: NullableFinancial;
      f26: NullableFinancial;
      itr: NullableFinancial;
      supporting: NullableFinancial;
      compVal: NullableFinancial;
    }> = [
      {
        key: 'salary_income',
        label: 'Salary Income',
        sectionRef: 'Sec 15 / 17(1)',
        ais: aisDoc?.extractedFinancials.salaryIncome ?? null,
        tis: tisDoc?.extractedFinancials.salaryIncome ?? null,
        f26: null,
        itr: itrDoc?.extractedFinancials.salaryIncome ?? null,
        supporting: f16Doc?.extractedFinancials.salaryIncome ?? null,
        compVal: comp ? comp.salaryIncome : null,
      },
      {
        key: 'interest_dividend',
        label: 'Interest & Dividend Income',
        sectionRef: 'Sec 56 (Other Sources)',
        ais:
          aisDoc && (aisDoc.extractedFinancials.interestIncome !== null || aisDoc.extractedFinancials.dividendIncome !== null)
            ? (aisDoc.extractedFinancials.interestIncome || 0) + (aisDoc.extractedFinancials.dividendIncome || 0)
            : null,
        tis:
          tisDoc && (tisDoc.extractedFinancials.interestIncome !== null || tisDoc.extractedFinancials.dividendIncome !== null)
            ? (tisDoc.extractedFinancials.interestIncome || 0) + (tisDoc.extractedFinancials.dividendIncome || 0)
            : null,
        f26: null,
        itr: itrDoc?.extractedFinancials.otherSourcesIncome ?? null,
        supporting:
          bankDoc && (bankDoc.extractedFinancials.interestIncome !== null || bankDoc.extractedFinancials.dividendIncome !== null)
            ? (bankDoc.extractedFinancials.interestIncome || 0) + (bankDoc.extractedFinancials.dividendIncome || 0)
            : null,
        compVal: comp ? comp.otherSources : null,
      },
      {
        key: 'gross_total_income',
        label: 'Gross Total Income',
        sectionRef: 'GTI Cross-Source',
        ais: aisDoc?.extractedFinancials.grossTotalIncome ?? null,
        tis: tisDoc?.extractedFinancials.grossTotalIncome ?? null,
        f26: f26Doc?.extractedFinancials.grossTotalIncome ?? null,
        itr: itrDoc?.extractedFinancials.grossTotalIncome ?? null,
        supporting: f16Doc?.extractedFinancials.grossTotalIncome ?? null,
        compVal: comp
          ? comp.salaryIncome +
            comp.housePropertyIncome +
            comp.businessIncome +
            comp.capitalGains +
            comp.otherSources
          : null,
      },
      {
        key: 'tds_credit',
        label: 'TDS Credit Claimed vs Deposited',
        sectionRef: 'Sec 199 / Form 26AS Part A',
        ais: aisDoc?.extractedFinancials.tdsAmount ?? null,
        tis: null,
        f26: f26Doc?.extractedFinancials.tdsAmount ?? null,
        itr: itrDoc?.extractedFinancials.tdsAmount ?? null,
        supporting: f16Doc?.extractedFinancials.tdsAmount ?? null,
        compVal: null,
      },
    ];

    for (const m of metrics) {
      const present = [m.ais, m.tis, m.f26, m.itr, m.supporting, m.compVal].filter(
        (v): v is number => v !== null
      );
      if (present.length === 0) continue;

      const minV = Math.min(...present);
      const maxV = Math.max(...present);
      const variance = maxV - minV;

      let status: DocumentReconciliationItem['status'] = 'Matched';
      let remarks = 'All present statutory sources align cleanly.';

      if (hasPanMismatch) {
        status = 'PAN Mismatch';
        remarks = 'PAN conflict detected in one or more source files.';
      } else if (present.length === 1) {
        status = 'Missing';
        remarks = 'Single-source metric; awaiting cross-check against AIS / 26AS / ITR.';
      } else if (variance > 100) {
        status = 'Amount Variance';
        remarks = `Variance of ₹ ${variance.toLocaleString('en-IN')} detected across sources.`;
      }

      out.push({
        id: `recon-${clientCode}-${ay || fy || 'ay'}-${m.key}`,
        clientCode,
        pan,
        ay,
        fy,
        metricKey: m.key,
        metricLabel: m.label,
        sectionRef: m.sectionRef,
        sourceDocIds,
        aisAmount: m.ais,
        tisAmount: m.tis,
        form26AsAmount: m.f26,
        itrPrefillAmount: m.itr,
        form16OrBankAmount: m.supporting,
        computationAmount: m.compVal,
        varianceAmount: variance,
        status,
        remarks,
      });
    }
  }

  return out;
}

/**
 * Applies a human-reviewed manual field edit with full audit history preservation
 * so original extracted values remain traceable.
 */
export function applyManualCorrectionToDocRecord(params: {
  record: DocumentIntelligenceRecord;
  fieldPath: string;
  fieldLabel: string;
  newValueRaw: string;
  editedBy: string;
  reason: string;
  clients?: ClientMaster[];
}): DocumentIntelligenceRecord {
  const { record, fieldPath, fieldLabel, newValueRaw, editedBy, reason } = params;
  const now = new Date().toISOString();
  let previousValue = 'Not Available';
  const next: DocumentIntelligenceRecord = {
    ...record,
    extractedFinancials: { ...record.extractedFinancials },
    manualCorrections: [...record.manualCorrections],
    auditHistory: [...record.auditHistory],
    updatedAt: now,
  };

  if (fieldPath === 'pan') {
    previousValue = record.pan || 'Not Available';
    const cleaned = newValueRaw.trim().toUpperCase();
    next.pan = cleaned || null;
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, pan: next.pan };
    if (params.clients) {
      const matched = resolveIndependentClientMapping({
        extractedPan: next.pan,
        extractedName: next.extractedTaxpayerName,
        selectedClientCode: next.selectedClientCodeAtUpload,
        clients: params.clients,
      });
      next.clientCode = matched.clientCode;
      next.clientName = matched.clientName;
      next.panMismatch = matched.panMismatch;
      next.panMismatchReason = matched.panMismatchReason;
    }
  } else if (fieldPath === 'extractedTaxpayerName') {
    previousValue = record.extractedTaxpayerName || 'Not Available';
    const cleaned = newValueRaw.trim() || null;
    next.extractedTaxpayerName = cleaned;
    if (cleaned && (next.clientCode === 'UNMAPPED' || !next.clientName || next.clientName.startsWith('PAN '))) {
      next.clientName = cleaned;
    }
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, taxpayerName: cleaned };
  } else if (fieldPath === 'tan') {
    previousValue = record.tan || 'Not Available';
    next.tan = newValueRaw.trim().toUpperCase() || null;
  } else if (fieldPath === 'gstin') {
    previousValue = record.gstin || 'Not Available';
    next.gstin = newValueRaw.trim().toUpperCase() || null;
  } else if (fieldPath === 'ay') {
    previousValue = record.ay || 'Not Available';
    const yp = normalizeYearPair(newValueRaw.trim() || null, null);
    next.ay = yp.ay;
    next.fy = yp.fy || next.fy;
    next.taxYear = yp.taxYear;
    next.governingAct = yp.governingAct;
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, ay: next.ay, fy: next.fy };
  } else if (fieldPath === 'fy') {
    previousValue = record.fy || 'Not Available';
    const yp = normalizeYearPair(null, newValueRaw.trim() || null);
    next.fy = yp.fy;
    next.ay = yp.ay || next.ay;
    next.taxYear = yp.taxYear;
    next.governingAct = yp.governingAct;
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, ay: next.ay, fy: next.fy };
  } else if (fieldPath === 'itrFormType') {
    previousValue = record.itrExtract?.formType || 'Not Available';
    const cleaned = newValueRaw.trim() || null;
    next.itrExtract = {
      ...(next.itrExtract || {
        formType: cleaned,
        schemaVersion: null,
        filingStatus: null,
        regime: null,
        taxpayerName: next.extractedTaxpayerName,
        pan: next.pan,
        ay: next.ay,
        fy: next.fy,
        ackNo: null,
        filingDate: null,
        salaryIncome: next.extractedFinancials.salaryIncome,
        housePropertyIncome: next.extractedFinancials.housePropertyIncome,
        businessIncome: next.extractedFinancials.businessIncome,
        capitalGains: next.extractedFinancials.capitalGainsIncome,
        otherSourcesIncome: next.extractedFinancials.otherSourcesIncome,
        grossTotalIncome: next.extractedFinancials.grossTotalIncome,
        deductionsVia: next.extractedFinancials.chapterViaDeductions,
        totalIncome: next.extractedFinancials.taxableIncome,
        totalTaxPayable: next.extractedFinancials.totalTaxLiability,
        tdsCredit: next.extractedFinancials.tdsAmount,
        advanceSelfAssessmentTax: next.extractedFinancials.advanceSelfTax,
        netPayableOrRefund: null,
        unmappedKeysCount: next.unmappedKeys.length,
        unmappedKeys: next.unmappedKeys,
      }),
      formType: cleaned,
    };
  } else if (fieldPath === 'itrRegime') {
    previousValue = record.itrExtract?.regime || 'Not Available';
    const cleaned = newValueRaw.trim() || null;
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, regime: cleaned };
  } else if (fieldPath === 'itrAckNo') {
    previousValue = record.itrExtract?.ackNo || 'Not Available';
    const cleaned = newValueRaw.trim() || null;
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, ackNo: cleaned };
  } else if (fieldPath === 'itrFilingDate') {
    previousValue = record.itrExtract?.filingDate || 'Not Available';
    const cleaned = newValueRaw.trim() || null;
    if (next.itrExtract) next.itrExtract = { ...next.itrExtract, filingDate: cleaned };
  } else if (fieldPath === 'clientCode') {
    previousValue = record.clientCode || 'UNMAPPED';
    const targetClient = (params.clients || []).find((c) => c.code === newValueRaw.trim());
    next.clientCode = targetClient ? targetClient.code : newValueRaw.trim() || 'UNMAPPED';
    next.clientName = targetClient ? targetClient.name : next.clientName;
    if (targetClient?.pan && next.pan && targetClient.pan.toUpperCase() !== next.pan.toUpperCase()) {
      next.panMismatch = true;
      next.panMismatchReason = `Manually selected client PAN (${targetClient.pan}) still differs from extracted PAN (${next.pan}).`;
      next.reviewStatus = 'PAN Mismatch Blocked';
      next.validationStatus = 'Failed';
    } else {
      next.panMismatch = false;
      next.panMismatchReason = undefined;
      if (next.reviewStatus === 'PAN Mismatch Blocked') {
        next.reviewStatus = 'Pending Review';
      }
      if (next.validationStatus === 'Failed' && next.extractionStatus !== 'Failed') {
        next.validationStatus = next.validationWarnings.length > 0 ? 'Warning' : 'Passed';
      }
    }
  } else if (fieldPath in next.extractedFinancials) {
    const key = fieldPath as keyof DocumentExtractedFinancialSummary;
    const prevVal = next.extractedFinancials[key];
    previousValue = prevVal === null || prevVal === undefined ? 'Not Available' : String(prevVal);
    next.extractedFinancials[key] = parseStrictNumber(newValueRaw);
  }

  const correction: DocumentManualCorrection = {
    id: `mcor-${uid()}`,
    fieldPath,
    fieldLabel,
    previousValue,
    newValue: newValueRaw.trim() || 'Not Available',
    editedBy,
    editedAt: now,
    reason: reason.trim() || 'Practitioner review adjustment',
  };

  next.manualCorrections.unshift(correction);
  next.auditHistory.unshift({
    id: `daud-${uid()}`,
    timestamp: now,
    stage: 'Manual Edit',
    actor: editedBy,
    summary: `Edited ${fieldLabel}: "${previousValue}" -> "${correction.newValue}" (${correction.reason})`,
  });

  if (next.extractionStatus === 'OCR / Review Required') {
    next.extractionStatus = 'Extracted';
    next.confidenceLevel = 'Medium';
  }

  return next;
}

export interface BatchManualCorrectionUpdates {
  clientCode?: string;
  pan?: string;
  extractedTaxpayerName?: string;
  tan?: string;
  gstin?: string;
  ay?: string;
  fy?: string;
  itrFormType?: string;
  itrRegime?: string;
  itrAckNo?: string;
  itrFilingDate?: string;
  salaryIncome?: string;
  housePropertyIncome?: string;
  businessIncome?: string;
  capitalGainsIncome?: string;
  otherSourcesIncome?: string;
  interestIncome?: string;
  dividendIncome?: string;
  grossTotalIncome?: string;
  chapterViaDeductions?: string;
  taxableIncome?: string;
  tdsAmount?: string;
  tcsAmount?: string;
  advanceSelfTax?: string;
  totalTaxPaidOrCredit?: string;
  totalTaxLiability?: string;
  bankCreditsTotal?: string;
  bankDebitsTotal?: string;
}

/**
 * Applies multiple edited fields cleanly in a single practitioner save action,
 * appending an audit trail entry for each field whose value changed.
 */
export function applyBatchManualCorrectionsToDocRecord(params: {
  record: DocumentIntelligenceRecord;
  updates: BatchManualCorrectionUpdates;
  editedBy: string;
  reason: string;
  clients?: ClientMaster[];
}): { updatedRecord: DocumentIntelligenceRecord; changedCount: number } {
  const { record, updates, editedBy, reason, clients } = params;
  let current = record;
  let changedCount = 0;

  const tryApply = (fieldPath: string, fieldLabel: string, currentValRaw: string, nextValRaw?: string) => {
    if (nextValRaw === undefined) return;
    const normCur = currentValRaw.trim();
    const normNew = nextValRaw.trim();
    if (normCur === normNew) return;
    current = applyManualCorrectionToDocRecord({
      record: current,
      fieldPath,
      fieldLabel,
      newValueRaw: normNew,
      editedBy,
      reason: reason.trim() || 'Practitioner multi-field edit & save',
      clients,
    });
    changedCount++;
  };

  tryApply('pan', 'Taxpayer PAN', current.pan || '', updates.pan);
  tryApply('extractedTaxpayerName', 'Taxpayer Name', current.extractedTaxpayerName || '', updates.extractedTaxpayerName);
  tryApply('tan', 'TAN', current.tan || '', updates.tan);
  tryApply('gstin', 'GSTIN', current.gstin || '', updates.gstin);
  tryApply('ay', 'Assessment Year (AY)', current.ay || '', updates.ay);
  tryApply('fy', 'Financial Year (FY)', current.fy || '', updates.fy);
  if (updates.clientCode !== undefined && updates.clientCode.trim() && updates.clientCode.trim() !== current.clientCode) {
    tryApply('clientCode', 'Assigned Client Code', current.clientCode || 'UNMAPPED', updates.clientCode);
  }
  tryApply('itrFormType', 'ITR Form Type', current.itrExtract?.formType || '', updates.itrFormType);
  tryApply('itrRegime', 'Tax Regime', current.itrExtract?.regime || '', updates.itrRegime);
  tryApply('itrAckNo', 'Acknowledgement No', current.itrExtract?.ackNo || '', updates.itrAckNo);
  tryApply('itrFilingDate', 'Filing Date', current.itrExtract?.filingDate || '', updates.itrFilingDate);

  const finPairs: Array<[keyof DocumentExtractedFinancialSummary, string]> = [
    ['salaryIncome', 'Salary Income'],
    ['housePropertyIncome', 'House Property Income'],
    ['businessIncome', 'Business / Profession Income'],
    ['capitalGainsIncome', 'Capital Gains Income'],
    ['otherSourcesIncome', 'Other Sources Income'],
    ['interestIncome', 'Interest Income'],
    ['dividendIncome', 'Dividend Income'],
    ['grossTotalIncome', 'Gross Total Income'],
    ['chapterViaDeductions', 'Chapter VI-A Deductions'],
    ['taxableIncome', 'Taxable Income'],
    ['tdsAmount', 'TDS Credit'],
    ['tcsAmount', 'TCS Collected'],
    ['advanceSelfTax', 'Advance / Self-Assessment Tax'],
    ['totalTaxPaidOrCredit', 'Total Tax Paid / Credit'],
    ['totalTaxLiability', 'Total Tax Liability'],
    ['bankCreditsTotal', 'Bank Credits'],
    ['bankDebitsTotal', 'Bank Debits'],
  ];

  for (const [key, label] of finPairs) {
    const rawNew = (updates as Record<string, string | undefined>)[key];
    if (rawNew === undefined) continue;
    const prevNum = current.extractedFinancials[key];
    const prevStr = prevNum === null || prevNum === undefined ? '' : String(prevNum);
    tryApply(key, label, prevStr, rawNew);
  }

  // Auto-recompute Gross Total Income / Taxable Income / Total Tax Paid if heads were edited and user left summary unchanged
  if (changedCount > 0) {
    const fin = { ...current.extractedFinancials };
    const headVals = [
      fin.salaryIncome,
      fin.housePropertyIncome,
      fin.businessIncome,
      fin.capitalGainsIncome,
      fin.otherSourcesIncome,
    ];
    if (updates.grossTotalIncome === undefined && headVals.some((v) => v !== null)) {
      fin.grossTotalIncome = headVals.reduce<number>((s, v) => s + (v || 0), 0);
    }
    if (updates.taxableIncome === undefined && fin.grossTotalIncome !== null) {
      fin.taxableIncome = Math.max(0, fin.grossTotalIncome - (fin.chapterViaDeductions || 0));
    }
    if (
      updates.totalTaxPaidOrCredit === undefined &&
      (fin.tdsAmount !== null || fin.tcsAmount !== null || fin.advanceSelfTax !== null)
    ) {
      fin.totalTaxPaidOrCredit = (fin.tdsAmount || 0) + (fin.tcsAmount || 0) + (fin.advanceSelfTax || 0);
    }
    current = {
      ...current,
      extractedFinancials: fin,
    };
  }

  return { updatedRecord: current, changedCount };
}

/**
 * Retries extraction for a single failed document using its preserved original raw payload,
 * leaving every other file in AppState completely untouched.
 */
export async function retryFailedDocumentRecord(params: {
  record: DocumentIntelligenceRecord;
  actorName: string;
  clients: ClientMaster[];
  overrideBuffer?: ArrayBuffer;
  password?: string;
}): Promise<{
  updatedRecord: DocumentIntelligenceRecord;
  newErrorEntry?: DocumentProcessingErrorEntry;
}> {
  const { record, actorName, clients, overrideBuffer, password } = params;
  const now = new Date().toISOString();
  let buf = overrideBuffer;

  if (!buf && record.rawJsonString) {
    buf = new TextEncoder().encode(record.rawJsonString).buffer;
  } else if (!buf && record.rawTextSnippet) {
    buf = new TextEncoder().encode(record.rawTextSnippet).buffer;
  }

  if (!buf) {
    const msg = 'No raw file buffer available for automatic retry; please select file to re-parse.';
    return {
      updatedRecord: {
        ...record,
        retryCount: record.retryCount + 1,
        auditHistory: [
          { id: uid(), timestamp: now, stage: 'Retry', actor: actorName, summary: msg },
          ...record.auditHistory,
        ],
        updatedAt: now,
      },
    };
  }

  const single = await processSingleFileItem({
    input: {
      fileName: record.originalFileName,
      mimeType: record.mimeType,
      sizeBytes: buf.byteLength,
      buffer: buf,
      previewDataUrl: record.previewDataUrl,
      password,
    },
    batchId: record.batchId,
    options: {
      selectedClientCode: record.selectedClientCodeAtUpload,
      uploaderName: actorName,
      clients,
      passwordsByFile: password ? { [record.originalFileName]: password } : undefined,
    },
    seenHashesInBatch: new Map(),
    existingRecords: [],
  });

  const retried: DocumentIntelligenceRecord = {
    ...single.record,
    docId: record.docId,
    retryCount: record.retryCount + 1,
    manualCorrections: record.manualCorrections,
    auditHistory: [
      {
        id: uid(),
        timestamp: now,
        stage: 'Retry',
        actor: actorName,
        summary: `Individual retry #${record.retryCount + 1} completed with status "${single.record.extractionStatus}"`,
      },
      ...record.auditHistory,
    ],
  };

  return { updatedRecord: retried, newErrorEntry: single.errorEntry };
}

function nextGeneratedClientCode(clients: ClientMaster[]): string {
  let maxNum = 0;
  for (const c of clients) {
    const m = String(c.code || '').match(/^CL(\d+)$/i);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `CL${String(maxNum + 1).padStart(3, '0')}`;
}

function inferClientFromPanOrRecord(
  record: DocumentIntelligenceRecord,
  code: string
): ClientMaster {
  const pan = (record.pan || '').toUpperCase();
  const pan4 = pan.charAt(3);
  const category: ClientMaster['category'] =
    pan4 === 'C'
      ? 'Corporate'
      : pan4 === 'F'
      ? 'Firm / LLP'
      : pan4 === 'T' || pan4 === 'A' || pan4 === 'B'
      ? 'Trust / AOP'
      : 'Individual / HUF';
  const constitution =
    pan4 === 'C'
      ? 'Private Limited Company'
      : pan4 === 'F'
      ? 'Partnership Firm'
      : pan4 === 'H'
      ? 'HUF'
      : pan4 === 'T'
      ? 'Trust'
      : 'Individual';
  const displayName =
    (record.extractedTaxpayerName || '').trim() ||
    (record.clientName && !record.clientName.startsWith('PAN ') && record.clientName !== 'Unlinked Taxpayer'
      ? record.clientName
      : '') ||
    `Taxpayer (${pan})`;

  return {
    clientId: code,
    code,
    name: displayName,
    tradeName: displayName,
    pan,
    tan: record.tan || '',
    gstin: record.gstin || '',
    category,
    constitution,
    address: '',
    state: 'Maharashtra',
    pinCode: '',
    contactPerson: displayName,
    mobile: '',
    email: '',
    dateOfIncorporation: '',
    active: true,
    archived: false,
    suitesActive: {
      gst: Boolean(record.gstin),
      incometax: true,
      tds: Boolean(record.tan),
      payroll: false,
      accounting: false,
      audit: false,
      banking: false,
      company_tax: pan4 === 'C',
      global_tax: false,
    },
    updatedAt: new Date().toISOString(),
  };
}

function computeCompCategoryFromClient(client?: ClientMaster, pan?: string | null): TaxComputationRecord['category'] {
  const cat = client?.category;
  if (cat === 'Corporate') return 'Domestic Company';
  if (cat === 'Firm / LLP') return 'Firm / LLP';
  const pan4 = (pan || client?.pan || '').toUpperCase().charAt(3);
  if (pan4 === 'C') return 'Domestic Company';
  if (pan4 === 'F') return 'Firm / LLP';
  return 'Individual (<60)';
}

function normalizeItrFormForClient(
  doc: DocumentIntelligenceRecord,
  client?: ClientMaster
): ItrFormType {
  const candidate = doc.itrExtract?.formType;
  if (
    candidate === 'ITR-1' ||
    candidate === 'ITR-2' ||
    candidate === 'ITR-3' ||
    candidate === 'ITR-4' ||
    candidate === 'ITR-5' ||
    candidate === 'ITR-6' ||
    candidate === 'ITR-7' ||
    candidate === 'ITR-U'
  ) {
    return candidate;
  }
  const pan4 = (doc.pan || client?.pan || '').toUpperCase().charAt(3);
  if (pan4 === 'C' || client?.category === 'Corporate') return 'ITR-6';
  if (pan4 === 'F' || client?.category === 'Firm / LLP') return 'ITR-5';
  if (pan4 === 'T' || client?.category === 'Trust / AOP') return 'ITR-7';
  if ((doc.extractedFinancials.businessIncome || 0) > 0) return 'ITR-3';
  if ((doc.extractedFinancials.capitalGainsIncome || 0) > 0) return 'ITR-2';
  return 'ITR-1';
}

function mapDocIntelCatToComplianceDocCategory(cat: DocumentIntelligenceCategory): ComplianceDocument['category'] {
  switch (cat) {
    case 'Form16':
    case 'Form16A':
    case 'Form130':
    case 'Form131':
    case 'Form132':
    case 'Form133':
      return 'Form 16 / 16A Batch';
    case 'AIS':
    case 'TIS':
    case 'Form26AS':
    case 'Form168':
      return 'Form 26AS / AIS Extract';
    case 'PrefilledITR':
    case 'FiledITR':
      return 'ITR JSON / Ack';
    case 'Audit3CD':
      return 'Form 3CD Working Paper';
    case 'BankStatement':
      return 'Bank Statement';
    case 'GSTStatement':
      return 'GST JSON / Return';
    default:
      return 'Other Supporting Doc';
  }
}

/**
 * Synchronizes a verified, non-mismatched Document Intelligence record across all
 * Direct Tax stores (`clients`, `taxComputations`, `itrFilings`, `canonicalItrReturns`,
 * `itChallans280`, `documents`, `itImports`) while strictly isolating other clients' data.
 */
export function syncDocumentIntelligenceRecordToPracticeState(params: {
  state: AppState;
  docId: string;
  actorName: string;
  markApproved?: boolean;
  comments?: string;
  createClientIfMissing?: boolean;
}): {
  nextState: AppState;
  applied: boolean;
  blockedReason?: string;
  syncedClientCode?: string;
  createdClient?: ClientMaster;
} {
  const { state, docId, actorName, markApproved, comments, createClientIfMissing } = params;
  const now = new Date().toISOString();
  const records = state.documentIntelligenceRecords || [];
  const target = records.find((r) => r.docId === docId);
  if (!target) {
    return { nextState: state, applied: false, blockedReason: 'Document record not found.' };
  }
  if (target.panMismatch) {
    return {
      nextState: state,
      applied: false,
      blockedReason:
        target.panMismatchReason ||
        'Cannot sync or approve document while PAN Mismatch is unresolved.',
    };
  }

  let updatedClients = [...(state.clients || [])];
  let createdClient: ClientMaster | undefined;
  let resolvedClientCode = target.clientCode;
  let resolvedClientName = target.clientName;

  if (
    createClientIfMissing &&
    (!resolvedClientCode || resolvedClientCode === 'UNMAPPED') &&
    target.pan &&
    /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(target.pan.toUpperCase())
  ) {
    const existingByPan = updatedClients.find(
      (c) => String(c.pan || '').trim().toUpperCase() === target.pan!.toUpperCase()
    );
    if (existingByPan) {
      resolvedClientCode = existingByPan.code;
      resolvedClientName = existingByPan.name;
    } else {
      const genCode = nextGeneratedClientCode(updatedClients);
      createdClient = inferClientFromPanOrRecord(target, genCode);
      updatedClients = [...updatedClients, createdClient];
      resolvedClientCode = createdClient.code;
      resolvedClientName = createdClient.name;
    }
  }

  if (!resolvedClientCode || resolvedClientCode === 'UNMAPPED' || resolvedClientCode === 'PAN_MISMATCH_REVIEW') {
    return {
      nextState: state,
      applied: false,
      blockedReason: 'Assign or create a verified Client Code before syncing to Direct Tax modules.',
    };
  }

  const clientObj = updatedClients.find((c) => c.code === resolvedClientCode);
  if (clientObj && !resolvedClientName) resolvedClientName = clientObj.name;
  const targetFy = target.fy || state.ui.fy || '2025-26';
  const targetAy = target.ay || ayOf(targetFy);
  const fin = target.extractedFinancials;
  const isItrDoc = target.documentCategory === 'PrefilledITR' || target.documentCategory === 'FiledITR';
  const isIncomeSupportDoc =
    target.documentCategory === 'AIS' ||
    target.documentCategory === 'TIS' ||
    target.documentCategory === 'Form16' ||
    target.documentCategory === 'Form16A' ||
    target.documentCategory === 'Form26AS' ||
    target.documentCategory === 'InterestCertificate' ||
    target.documentCategory === 'CapitalGainsStatement' ||
    target.documentCategory === 'TaxChallan' ||
    target.documentCategory === 'SalarySlip' ||
    target.documentCategory === 'ForeignIncomeFTC';

  const hasFinancialData =
    fin.salaryIncome !== null ||
    fin.housePropertyIncome !== null ||
    fin.businessIncome !== null ||
    fin.capitalGainsIncome !== null ||
    fin.otherSourcesIncome !== null ||
    fin.interestIncome !== null ||
    fin.dividendIncome !== null ||
    fin.grossTotalIncome !== null ||
    fin.taxableIncome !== null ||
    fin.tdsAmount !== null ||
    fin.tcsAmount !== null ||
    fin.advanceSelfTax !== null ||
    fin.totalTaxPaidOrCredit !== null ||
    fin.totalTaxLiability !== null;

  let updatedComps = [...(state.taxComputations || [])];
  let updatedItrs = [...(state.itrFilings || [])];
  const updatedCanonical = { ...(state.canonicalItrReturns || {}) };
  let updatedChallans = [...(state.itChallans280 || [])];
  let updatedDocs = [...(state.documents || [])];
  let updatedItImports = [...(state.itImports || [])];
  let appliedToId: string | undefined = target.appliedToReturnId;

  if (hasFinancialData || isItrDoc || isIncomeSupportDoc) {
    // 1. Sync Tax Computations
    const compIdx = updatedComps.findIndex(
      (c) => c.code === resolvedClientCode && c.fy === targetFy
    );
    const compCat = computeCompCategoryFromClient(clientObj, target.pan);
    const existingComp = compIdx >= 0 ? updatedComps[compIdx] : undefined;

    const sal = fin.salaryIncome ?? existingComp?.salaryIncome ?? 0;
    const hp = fin.housePropertyIncome ?? existingComp?.housePropertyIncome ?? 0;
    const biz = fin.businessIncome ?? existingComp?.businessIncome ?? 0;
    const cg = fin.capitalGainsIncome ?? existingComp?.capitalGains ?? 0;
    const inferredOsFromIntDiv =
      fin.interestIncome !== null || fin.dividendIncome !== null
        ? (fin.interestIncome || 0) + (fin.dividendIncome || 0)
        : null;
    const os = fin.otherSourcesIncome ?? inferredOsFromIntDiv ?? existingComp?.otherSources ?? 0;
    const ded80C = target.itrExtract?.deductionsBreakdown?.sec80C ?? existingComp?.deductions80C ?? 0;
    const ded80D = target.itrExtract?.deductionsBreakdown?.sec80D ?? existingComp?.deductions80D ?? 0;
    const dedViaSum = ded80C + ded80D;
    const dedOther =
      target.itrExtract?.deductionsBreakdown?.other !== undefined || target.itrExtract?.deductionsBreakdown?.sec80CCD !== undefined || target.itrExtract?.deductionsBreakdown?.sec80G !== undefined
        ? (target.itrExtract?.deductionsBreakdown?.sec80CCD || 0) +
          (target.itrExtract?.deductionsBreakdown?.sec80G || 0) +
          (target.itrExtract?.deductionsBreakdown?.other || 0)
        : fin.chapterViaDeductions !== null
        ? Math.max(0, fin.chapterViaDeductions - dedViaSum)
        : existingComp?.deductionsOther ?? 0;

    const totalTaxCredit =
      fin.totalTaxPaidOrCredit ??
      ((fin.tdsAmount || 0) + (fin.tcsAmount || 0) + (fin.advanceSelfTax || 0) > 0
        ? (fin.tdsAmount || 0) + (fin.tcsAmount || 0) + (fin.advanceSelfTax || 0)
        : existingComp?.tdsAndAdvanceTax ?? 0);

    const taxCompRes = computeOldVsNewTax({
      category: compCat,
      salaryIncome: sal,
      housePropertyIncome: hp,
      businessIncome: biz,
      capitalGains: cg,
      otherSources: os,
      deductions80C: ded80C,
      deductions80D: ded80D,
      deductionsOther: dedOther,
    });

    const newCompRec: TaxComputationRecord = {
      id: existingComp?.id || `comp-${uid()}`,
      code: resolvedClientCode,
      fy: targetFy,
      assesseeName: clientObj?.name || resolvedClientName,
      pan: target.pan || existingComp?.pan || clientObj?.pan || '',
      category: compCat,
      salaryIncome: sal,
      housePropertyIncome: hp,
      businessIncome: biz,
      capitalGains: cg,
      otherSources: os,
      deductions80C: ded80C,
      deductions80D: ded80D,
      deductionsOther: dedOther,
      tdsAndAdvanceTax: Math.round(totalTaxCredit),
      advanceTaxPaid: fin.advanceSelfTax ?? existingComp?.advanceTaxPaid ?? 0,
      selfAssessmentTax: existingComp?.selfAssessmentTax ?? 0,
      oldRegimeTax: fin.totalTaxLiability !== null && target.itrExtract?.regime?.includes('Old') ? fin.totalTaxLiability : taxCompRes.oldTotalTax,
      newRegimeTax: fin.totalTaxLiability !== null && !target.itrExtract?.regime?.includes('Old') ? fin.totalTaxLiability : taxCompRes.newTotalTax,
      recommendedRegime: taxCompRes.recommended,
      notes: `${existingComp?.notes ? `${existingComp.notes} · ` : ''}Synced from ${target.documentCategory} (${target.originalFileName})`,
      updatedAt: now,
    };

    appliedToId = newCompRec.id;
    if (compIdx >= 0) {
      updatedComps[compIdx] = newCompRec;
    } else {
      updatedComps = [newCompRec, ...updatedComps];
    }

    // 2. Sync ITR Filings Register
    const itrForm = normalizeItrFormForClient(target, clientObj);
    const itrIdx = updatedItrs.findIndex(
      (r) =>
        r.code === resolvedClientCode &&
        r.fy === targetFy &&
        (isItrDoc ? r.itrForm === itrForm : true)
    );
    const existingItr = itrIdx >= 0 ? updatedItrs[itrIdx] : undefined;
    const computedGti = sal + hp + biz + cg + os;
    const totalDed = ded80C + ded80D + dedOther;
    const derivedTotalIncome =
      fin.taxableIncome ??
      (computedGti > 0 ? Math.max(0, computedGti - totalDed) : existingItr?.totalIncome ?? 0);
    const activeTax =
      fin.totalTaxLiability ??
      (taxCompRes.recommended === 'Old' ? newCompRec.oldRegimeTax : newCompRec.newRegimeTax);
    const regimeLabel: ItrFilingRecord['regime'] =
      target.itrExtract?.regime === 'Old Regime' || taxCompRes.recommended === 'Old'
        ? 'Old Regime'
        : 'New Regime (115BAC)';

    const ackNo = target.itrExtract?.ackNo || existingItr?.ackNo || '';
    const filedDate = target.itrExtract?.filingDate || existingItr?.filedDate || '';
    const nextItrRecord: ItrFilingRecord = {
      id: existingItr?.id || `itr-${uid()}`,
      code: resolvedClientCode,
      fy: targetFy,
      applicableAct: target.governingAct === 'ACT_2025' ? '2025' : '1961',
      pan: target.pan || existingItr?.pan || clientObj?.pan || '',
      itrForm: isItrDoc ? itrForm : existingItr?.itrForm || itrForm,
      regime: target.itrExtract?.regime === 'Old Regime' ? 'Old Regime' : existingItr?.regime || regimeLabel,
      auditRequired: existingItr?.auditRequired ?? (itrForm === 'ITR-5' || itrForm === 'ITR-6' || itrForm === 'ITR-7'),
      totalIncome: Math.round(derivedTotalIncome),
      taxPayable: Math.round(activeTax),
      tdsAdvancePaid: Math.round(totalTaxCredit),
      refundOrPayable: Math.round(totalTaxCredit - activeTax),
      dueDate: existingItr?.dueDate || `${Number(targetAy.slice(0, 4))}-07-31`,
      filedDate,
      ackNo,
      eVerifyStatus: ackNo ? 'e-Verified' : existingItr?.eVerifyStatus || 'Pending',
      status: ackNo ? 'e-Verified' : existingItr?.status || 'Computation Ready',
      remarks: `Synced from ${target.documentCategory} (${target.originalFileName})`,
      headSummary: {
        salary: Math.round(sal),
        houseProperty: Math.round(hp),
        pgbp: Math.round(biz),
        capitalGains: Math.round(cg),
        otherSources: Math.round(os),
        chapVIA: Math.round(totalDed),
      },
    };
    if (itrIdx >= 0) {
      updatedItrs[itrIdx] = nextItrRecord;
    } else {
      updatedItrs = [nextItrRecord, ...updatedItrs];
    }

    // 3. Sync Canonical Form-Wise ITR Return Studio (ITR-1..7 / ITR-U)
    const canonForm = (nextItrRecord.itrForm || 'ITR-1') as CanonicalItrFormId;
    const canonKey = `${resolvedClientCode}|${targetAy}|${canonForm}`;
    const baseCanon = updatedCanonical[canonKey]
      ? (JSON.parse(JSON.stringify(updatedCanonical[canonKey])) as typeof updatedCanonical[string])
      : createEmptyCanonicalItrReturn({
          clientCode: resolvedClientCode,
          formType: canonForm,
          ay: targetAy,
          fy: targetFy,
          client: clientObj,
        });

    if (target.pan) baseCanon.personalInfo.pan = target.pan;
    if (target.extractedTaxpayerName) {
      const parts = target.extractedTaxpayerName.trim().split(/\s+/).filter(Boolean);
      if (parts.length > 1) {
        baseCanon.personalInfo.firstName = parts[0];
        baseCanon.personalInfo.surNameOrOrgName = parts.slice(1).join(' ');
      } else if (parts.length === 1) {
        baseCanon.personalInfo.surNameOrOrgName = parts[0];
      }
    }
    baseCanon.personalInfo.regimeOpted = nextItrRecord.regime === 'Old Regime' ? 'Old' : 'New';
    if (fin.salaryIncome !== null) baseCanon.salary.salary17_1 = Math.max(0, Math.round(fin.salaryIncome));
    if (fin.businessIncome !== null) baseCanon.pgbp.netProfitBooks = Math.round(fin.businessIncome);
    if (fin.capitalGainsIncome !== null) baseCanon.capitalGains.stcgOthers = Math.round(fin.capitalGainsIncome);
    if (fin.interestIncome !== null) baseCanon.otherSources.fdInterest = Math.max(0, Math.round(fin.interestIncome));
    if (fin.dividendIncome !== null) baseCanon.otherSources.dividendIncome = Math.max(0, Math.round(fin.dividendIncome));
    if (fin.otherSourcesIncome !== null && fin.interestIncome === null && fin.dividendIncome === null) {
      baseCanon.otherSources.otherMisc = Math.max(0, Math.round(fin.otherSourcesIncome));
    }
    if (fin.housePropertyIncome !== null && baseCanon.houseProperties.length === 0 && fin.housePropertyIncome !== 0) {
      baseCanon.houseProperties = [
        {
          id: `hp-${uid()}`,
          address: clientObj?.address || 'Property 1',
          pinCode: clientObj?.pinCode || '',
          ownershipType: fin.housePropertyIncome < 0 ? 'Self-Occupied' : 'Let-Out',
          grossRentReceived: fin.housePropertyIncome > 0 ? Math.round(fin.housePropertyIncome / 0.7) : 0,
          unrealizedRent: 0,
          municipalTaxPaid: 0,
          interestBorrowed24b: fin.housePropertyIncome < 0 ? Math.abs(Math.round(fin.housePropertyIncome)) : 0,
          arrearsReceived25A: 0,
        },
      ];
    }
    if (ded80C > 0) baseCanon.deductionsVia.sec80C = ded80C;
    if (ded80D > 0) baseCanon.deductionsVia.sec80D = ded80D;
    if (target.itrExtract?.deductionsBreakdown?.sec80CCD) {
      baseCanon.deductionsVia.sec80CCD1B = target.itrExtract.deductionsBreakdown.sec80CCD;
    }
    if (target.itrExtract?.deductionsBreakdown?.sec80G) {
      baseCanon.deductionsVia.sec80G = target.itrExtract.deductionsBreakdown.sec80G;
    }
    if (target.itrExtract?.tdsSchedule && target.itrExtract.tdsSchedule.length > 0) {
      for (const row of target.itrExtract.tdsSchedule) {
        if (!baseCanon.tdsRows.some((x) => x.tan === row.tan && x.deductorName === row.deductorName && x.tdsClaimedThisYear === row.tdsAmount)) {
          baseCanon.tdsRows.push({
            id: `tds-${uid()}`,
            tan: row.tan || 'UNKNOWNTAN',
            deductorName: row.deductorName,
            section: row.section || '194',
            headOfIncome: 'Total Income',
            grossReceipt: row.grossAmount,
            tdsDeducted: row.tdsAmount,
            tdsClaimedThisYear: row.tdsAmount,
            unclaimedBroughtForward: 0,
            source: 'portal_prefill',
          });
        }
      }
    } else if (target.form26AsExtract?.partARows && target.form26AsExtract.partARows.length > 0) {
      for (const row of target.form26AsExtract.partARows) {
        const amt = row.tdsDeposited ?? row.taxDeducted ?? 0;
        if (!baseCanon.tdsRows.some((x) => x.tan === row.deductorTan && x.tdsClaimedThisYear === amt)) {
          baseCanon.tdsRows.push({
            id: `tds-${uid()}`,
            tan: row.deductorTan || 'UNKNOWNTAN',
            deductorName: row.deductorName,
            section: row.sectionCode || '194',
            headOfIncome: 'Form 26AS Credit',
            grossReceipt: row.amountPaidCredited || 0,
            tdsDeducted: row.taxDeducted || amt,
            tdsClaimedThisYear: amt,
            unclaimedBroughtForward: 0,
            source: 'form_26as',
          });
        }
      }
    }
    if (target.itrExtract?.challans && target.itrExtract.challans.length > 0) {
      for (const ch of target.itrExtract.challans) {
        if (!baseCanon.advanceAndSelfTaxRows.some((x) => x.bsrCode === ch.bsrCode && x.challanSerialNo === ch.challanSerialNo && x.amount === ch.amount)) {
          baseCanon.advanceAndSelfTaxRows.push({
            id: `it-${uid()}`,
            bsrCode: ch.bsrCode,
            dateOfDeposit: ch.dateOfDeposit || todayISO(),
            challanSerialNo: ch.challanSerialNo,
            amount: ch.amount,
            source: 'portal_prefill',
          });
        }
      }
    }
    if (target.itrExtract?.bankAccounts && target.itrExtract.bankAccounts.length > 0) {
      for (const bk of target.itrExtract.bankAccounts) {
        if (!baseCanon.bankAccounts.some((x) => x.accountNumber === bk.accountNo && x.ifsc === bk.ifsc)) {
          baseCanon.bankAccounts.push({
            id: `bk-${uid()}`,
            bankName: bk.bankName,
            ifsc: bk.ifsc,
            accountNumber: bk.accountNo,
            accountType: 'Savings',
            useForRefund: baseCanon.bankAccounts.length === 0,
            source: 'portal_prefill',
          });
        }
      }
    }
    if (target.rawJsonString && isItrDoc) {
      try {
        const parsed = JSON.parse(target.rawJsonString);
        if (parsed?.ITR) baseCanon.preservedRootJson = parsed;
      } catch {
        // ignore invalid json
      }
    }
    baseCanon.lastSavedAt = now;
    computeCanonicalReturnTaxSummary(baseCanon);
    updatedCanonical[canonKey] = baseCanon;

    // 4. Sync Challan 280 Register from Schedule IT / Form 26AS Part C
    const incomingChallans: TaxChallan280Record[] = [];
    for (const ch of target.itrExtract?.challans || []) {
      if (ch.amount > 0) {
        incomingChallans.push({
          id: `ch280-${uid()}`,
          code: resolvedClientCode,
          fy: targetFy,
          pan: target.pan || clientObj?.pan || '',
          paymentType: 'Advance Tax Q4',
          bsrCode: ch.bsrCode || '0000000',
          challanNo: ch.challanSerialNo || '00001',
          depositDate: ch.dateOfDeposit || todayISO(),
          taxAmount: Math.round(ch.amount),
          surcharge: 0,
          cess: 0,
          interest: 0,
          totalAmount: Math.round(ch.amount),
          status: 'Claimed in ITR',
          remarks: `Extracted from ${target.originalFileName}`,
        });
      }
    }
    for (const pC of target.form26AsExtract?.partCChallanRows || []) {
      if ((pC.amountDeposited || 0) > 0) {
        incomingChallans.push({
          id: `ch280-${uid()}`,
          code: resolvedClientCode,
          fy: targetFy,
          pan: target.pan || clientObj?.pan || '',
          paymentType: /300|self/i.test(pC.minorHead) ? 'Self-Assessment Tax (300)' : 'Advance Tax Q4',
          bsrCode: pC.bsrCode || '0000000',
          challanNo: pC.challanSerialNo || '00001',
          depositDate: pC.challanDate || todayISO(),
          taxAmount: Math.round(pC.amountDeposited || 0),
          surcharge: 0,
          cess: 0,
          interest: 0,
          totalAmount: Math.round(pC.amountDeposited || 0),
          status: 'Verified',
          remarks: `Extracted from Form 26AS (${target.originalFileName})`,
        });
      }
    }
    for (const ch of incomingChallans) {
      const dup = updatedChallans.some(
        (existing) =>
          existing.code === ch.code &&
          existing.fy === ch.fy &&
          existing.bsrCode === ch.bsrCode &&
          existing.challanNo === ch.challanNo &&
          existing.totalAmount === ch.totalAmount
      );
      if (!dup) updatedChallans = [ch, ...updatedChallans];
    }
  }

  // 5. Upsert Direct Tax Repository Document (`documents`)
  const vaultDocId = `docint-${target.docId}`;
  const vaultEntry: ComplianceDocument = {
    id: vaultDocId,
    code: resolvedClientCode,
    suite: 'Income Tax',
    fy: targetFy,
    q: 'Annual',
    form: target.itrExtract?.formType || target.documentCategory,
    category: mapDocIntelCatToComplianceDocCategory(target.documentCategory),
    title: target.originalFileName,
    refNo: target.sha256Hash.slice(0, 12).toUpperCase(),
    docDate: target.uploadedAt.slice(0, 10),
    fileName: target.originalFileName,
    fileSize: `${(target.fileSizeBytes / 1024).toFixed(1)} KB`,
    version: target.versionNumber,
    status: markApproved ? 'Verified' : 'Pending Review',
    remarks: `${target.documentCategory} · AY ${targetAy} · PAN ${target.pan || 'N/A'}`,
    updatedAt: now,
    linkedImportId: `di-${target.docId}`,
  };
  const docIdx = updatedDocs.findIndex((d) => d.id === vaultDocId);
  if (docIdx >= 0) updatedDocs[docIdx] = vaultEntry;
  else updatedDocs = [vaultEntry, ...updatedDocs];

  // 6. Upsert Historical IT Import Log (`itImports`) for compatibility with legacy counters
  const legacyType: ItImportedRecord['docType'] =
    target.documentCategory === 'AIS'
      ? 'AIS'
      : target.documentCategory === 'TIS'
      ? 'TIS'
      : target.documentCategory === 'Form26AS'
      ? 'Form26AS'
      : 'PrefilledITR';
  const legacyId = `di-${target.docId}`;
  const legacyEntry: ItImportedRecord = {
    id: legacyId,
    timestamp: target.uploadedAt,
    docType: legacyType,
    fileName: target.originalFileName,
    code: resolvedClientCode,
    pan: target.pan || '',
    ay: targetAy,
    fy: targetFy,
    mappedFieldsCount: Object.values(fin).filter((v) => v !== null && v !== undefined).length,
    summary: `${target.documentCategory} synced (${resolvedClientCode} · PAN ${target.pan || 'N/A'} · AY ${targetAy})`,
    mappedSummary: [
      { field: 'Gross Total Income', target: 'Computation', value: formatFinancialValue(fin.grossTotalIncome) },
      { field: 'Taxable Income', target: 'ITR Filing', value: formatFinancialValue(fin.taxableIncome) },
      { field: 'TDS Credit', target: '26AS / Computation', value: formatFinancialValue(fin.tdsAmount) },
    ],
    unmappedData: target.unmappedKeys.slice(0, 40).map((k) => ({ keyPath: k, valuePreview: 'Preserved' })),
    linkedDocumentId: vaultDocId,
    linkedCompId: appliedToId,
  };
  const impIdx = updatedItImports.findIndex((i) => i.id === legacyId);
  if (impIdx >= 0) updatedItImports[impIdx] = legacyEntry;
  else updatedItImports = [legacyEntry, ...updatedItImports];

  const nextRecords = records.map((r) =>
    r.docId === docId
      ? {
          ...r,
          clientCode: resolvedClientCode,
          clientName: resolvedClientName,
          reviewStatus: (markApproved
            ? 'Applied to Return'
            : r.reviewStatus === 'PAN Mismatch Blocked'
            ? 'Pending Review'
            : r.reviewStatus) as DocumentIntelligenceRecord['reviewStatus'],
          reviewerComments: comments !== undefined ? comments : r.reviewerComments,
          approvedBy: markApproved ? actorName : r.approvedBy,
          approvedAt: markApproved ? now : r.approvedAt,
          appliedToReturnId: appliedToId || r.appliedToReturnId,
          appliedAt: now,
          auditHistory: [
            {
              id: uid(),
              timestamp: now,
              stage: (markApproved ? 'Approve' : 'Upload') as 'Approve' | 'Upload',
              actor: actorName,
              summary: markApproved
                ? `Approved & synced verified data across Direct Tax Suite (${resolvedClientCode}, FY ${targetFy})`
                : `Auto-synced extracted data to Direct Tax modules (${resolvedClientCode}, FY ${targetFy})`,
            },
            ...r.auditHistory,
          ],
          updatedAt: now,
        }
      : r
  );

  const reconciliations = buildDocumentReconciliations(nextRecords, updatedComps);

  return {
    nextState: {
      ...state,
      clients: updatedClients,
      documentIntelligenceRecords: nextRecords,
      taxComputations: updatedComps,
      itrFilings: updatedItrs,
      canonicalItrReturns: updatedCanonical,
      itChallans280: updatedChallans,
      documents: updatedDocs,
      itImports: updatedItImports,
      documentReconciliations: reconciliations,
    },
    applied: true,
    syncedClientCode: resolvedClientCode,
    createdClient,
  };
}

/**
 * Automatically syncs clean, non-mismatched matched-client records from a newly uploaded
 * multi-file batch across all Direct Tax modules without blocking manual review auditability.
 */
export function syncCleanBatchRecordsToState(params: {
  state: AppState;
  docIds: string[];
  actorName: string;
}): { nextState: AppState; syncedCount: number } {
  let cur = params.state;
  let syncedCount = 0;
  for (const docId of params.docIds) {
    const rec = (cur.documentIntelligenceRecords || []).find((r) => r.docId === docId);
    if (!rec) continue;
    if (rec.panMismatch) continue;
    // Strict anti-contamination guard: never auto-commit Partial, OCR, Password Required, Failed, or Low-confidence files
    if (rec.extractionStatus !== 'Extracted') continue;
    if (rec.validationStatus === 'Failed') continue;
    if (rec.confidenceLevel === 'Low') continue;
    if (!rec.clientCode || rec.clientCode === 'UNMAPPED' || rec.clientCode === 'PAN_MISMATCH_REVIEW') continue;
    const res = syncDocumentIntelligenceRecordToPracticeState({
      state: cur,
      docId,
      actorName: params.actorName,
      markApproved: false,
    });
    if (res.applied) {
      cur = res.nextState;
      syncedCount++;
    }
  }
  return { nextState: cur, syncedCount };
}

/**
 * Explicit Human-in-the-Loop Approval (and optional controlled apply into permanent
 * TaxComputation / ITR record ONLY when PAN mismatch is clear).
 */
export function approveDocumentIntelligenceInState(params: {
  state: AppState;
  docId: string;
  actorName: string;
  comments?: string;
  applyToComputation?: boolean;
}): { nextState: AppState; applied: boolean; blockedReason?: string } {
  const { state, docId, actorName, comments, applyToComputation } = params;
  const now = new Date().toISOString();
  const records = state.documentIntelligenceRecords || [];
  const target = records.find((r) => r.docId === docId);
  if (!target) {
    return { nextState: state, applied: false, blockedReason: 'Document record not found.' };
  }
  if (target.panMismatch) {
    return {
      nextState: state,
      applied: false,
      blockedReason:
        target.panMismatchReason ||
        'Cannot approve or apply document while PAN Mismatch is unresolved.',
    };
  }
  if (applyToComputation) {
    const synced = syncDocumentIntelligenceRecordToPracticeState({
      state,
      docId,
      actorName,
      markApproved: true,
      comments,
    });
    return {
      nextState: synced.nextState,
      applied: synced.applied,
      blockedReason: synced.blockedReason,
    };
  }

  const nextRecords = records.map((r) =>
    r.docId === docId
      ? {
          ...r,
          reviewStatus: 'Approved' as DocumentIntelligenceRecord['reviewStatus'],
          reviewerComments: comments !== undefined ? comments : r.reviewerComments,
          approvedBy: actorName,
          approvedAt: now,
          auditHistory: [
            {
              id: uid(),
              timestamp: now,
              stage: 'Approve' as const,
              actor: actorName,
              summary: `Approved extraction review${comments ? `: ${comments}` : ''}`,
            },
            ...r.auditHistory,
          ],
          updatedAt: now,
        }
      : r
  );

  const reconciliations = buildDocumentReconciliations(nextRecords, state.taxComputations || []);

  return {
    nextState: {
      ...state,
      documentIntelligenceRecords: nextRecords,
      documentReconciliations: reconciliations,
    },
    applied: true,
  };
}
