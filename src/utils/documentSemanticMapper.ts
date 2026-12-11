import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ConfidenceLevel,
  DocumentExtractedTable,
  DocumentIntelligenceRecord,
  DocumentInterpretedTransaction,
} from '../types';
import { uid } from './tds';
import { decodeUploadedTextBuffer } from './xmlFinancialEngine';

if (typeof (Promise as any).try !== 'function') {
  (Promise as any).try = function (fn: any, ...args: any[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}

export type TrueDetectedFormat = DocumentIntelligenceRecord['detectedFormat'];

export interface FormatSignatureDetection {
  detectedFormat: TrueDetectedFormat;
  signatureLabel: string;
  extensionMismatchNote?: string;
}

/**
 * Inspects file magic bytes and leading content before trusting extension,
 * ensuring files renamed across .txt/.xls/.csv/.html/.json/.pdf/.docx/.xlsx route accurately.
 */
export async function detectTrueFormatSignature(params: {
  fileName: string;
  mimeType?: string;
  buffer: ArrayBuffer;
}): Promise<FormatSignatureDetection> {
  const extMatch = (params.fileName.split(/[\\/]/).pop() || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  const bytes = new Uint8Array(params.buffer);
  const mime = (params.mimeType || '').toLowerCase();

  // Binary image magic bytes
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { detectedFormat: 'IMAGE', signatureLabel: 'PNG Image Signature' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { detectedFormat: 'IMAGE', signatureLabel: 'JPEG Image Signature' };
  }
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return { detectedFormat: 'IMAGE', signatureLabel: 'TIFF Image Signature' };
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { detectedFormat: 'IMAGE', signatureLabel: 'BMP Image Signature' };
  }

  // PDF magic bytes (%PDF-)
  const headAscii = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 64)));
  if (headAscii.includes('%PDF-')) {
    return {
      detectedFormat: 'PDF',
      signatureLabel: 'PDF Document Header (%PDF-)',
      extensionMismatchNote:
        ext && ext !== 'pdf' ? `Extension ".${ext}" overridden: actual PDF content detected.` : undefined,
    };
  }

  // ZIP / OOXML containers (PK\x03\x04 or empty ZIP PK\x05\x06)
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    try {
      const zip = await JSZip.loadAsync(params.buffer);
      const names = Object.keys(zip.files).map((n) => n.toLowerCase());
      if (names.some((n) => n.startsWith('xl/'))) {
        const isXlsm = ext === 'xlsm' || names.some((n) => n.includes('vbaproject.bin'));
        return {
          detectedFormat: isXlsm ? 'XLSM' : 'XLSX',
          signatureLabel: isXlsm ? 'OOXML Macro-Enabled Workbook (XLSM)' : 'OOXML Excel Workbook (XLSX)',
          extensionMismatchNote:
            ext && !['xlsx', 'xlsm', 'xls'].includes(ext)
              ? `Extension ".${ext}" overridden: OOXML Excel workbook detected.`
              : undefined,
        };
      }
      if (names.some((n) => n.startsWith('word/'))) {
        return {
          detectedFormat: 'DOCX',
          signatureLabel: 'OOXML Word Document (DOCX)',
          extensionMismatchNote:
            ext && ext !== 'docx' ? `Extension ".${ext}" overridden: Word DOCX content detected.` : undefined,
        };
      }
      return {
        detectedFormat: 'ZIP',
        signatureLabel: 'ZIP Archive Container',
      };
    } catch {
      // Malformed ZIP falls back to extension
    }
  }

  // OLE2 legacy Microsoft Compound Document (D0 CF 11 E0 A1 B1 1A E1) -> XLS or DOC
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    if (ext === 'doc') {
      return { detectedFormat: 'DOC', signatureLabel: 'Legacy Word Binary (.doc OLE2)' };
    }
    return { detectedFormat: 'XLSX', signatureLabel: 'Legacy Excel Binary (.xls OLE2)' };
  }

  // Text-based signature sniffing
  const textSample = decodeUploadedTextBuffer(params.buffer.slice(0, Math.min(params.buffer.byteLength, 16384))).trim();
  const sampleLower = textSample.toLowerCase();

  if (textSample.startsWith('{') || textSample.startsWith('[')) {
    try {
      JSON.parse(decodeUploadedTextBuffer(params.buffer));
      return {
        detectedFormat: 'JSON',
        signatureLabel: 'Valid JSON Object / Array',
        extensionMismatchNote:
          ext && ext !== 'json' ? `Extension ".${ext}" overridden: valid JSON payload detected.` : undefined,
      };
    } catch {
      if (ext === 'json' || mime.includes('json')) {
        return { detectedFormat: 'JSON', signatureLabel: 'Malformed JSON Candidate' };
      }
    }
  }

  if (
    sampleLower.startsWith('<!doctype html') ||
    sampleLower.startsWith('<html') ||
    /<(table|thead|tbody|tr|td|div|h1|body)\b/i.test(sampleLower.slice(0, 2000))
  ) {
    return {
      detectedFormat: 'HTML',
      signatureLabel: 'HTML Document / Portal Export Table',
      extensionMismatchNote:
        ext && ext !== 'html' && ext !== 'htm'
          ? `Extension ".${ext}" overridden: HTML content detected (common in IT/TRACES/Bank downloads).`
          : undefined,
    };
  }

  if (sampleLower.startsWith('<?xml') || (/^<[a-zA-Z_][\w:.-]*[\s>]/.test(textSample) && !sampleLower.includes('<html'))) {
    return {
      detectedFormat: 'XML',
      signatureLabel: 'XML Structured Document',
      extensionMismatchNote:
        ext && ext !== 'xml' ? `Extension ".${ext}" overridden: XML content detected.` : undefined,
    };
  }

  // Delimiter detection across non-empty lines
  const sampleLines = textSample
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
  if (sampleLines.length >= 2) {
    const tabCounts = sampleLines.map((l) => (l.match(/\t/g) || []).length);
    if (tabCounts.filter((c) => c >= 2).length >= Math.min(2, sampleLines.length)) {
      return {
        detectedFormat: 'TSV',
        signatureLabel: 'Tab-Separated Values (TSV)',
        extensionMismatchNote:
          ext && ext !== 'tsv' && ext !== 'txt'
            ? `Extension ".${ext}" overridden: tab-delimited structured rows detected.`
            : undefined,
      };
    }
    const commaCounts = sampleLines.map((l) => (l.match(/,/g) || []).length);
    if (
      (ext === 'csv' || commaCounts.filter((c) => c >= 2).length >= Math.min(3, sampleLines.length)) &&
      !textSample.includes('^')
    ) {
      return {
        detectedFormat: 'CSV',
        signatureLabel: 'Comma-Separated Values (CSV)',
        extensionMismatchNote:
          ext && !['csv', 'txt'].includes(ext)
            ? `Extension ".${ext}" overridden: CSV tabular rows detected.`
            : undefined,
      };
    }
  }

  if (ext === 'xlsm') return { detectedFormat: 'XLSM', signatureLabel: 'Macro-Enabled Workbook (.xlsm)' };
  if (ext === 'xlsx' || ext === 'xls') return { detectedFormat: 'XLSX', signatureLabel: `Spreadsheet (.${ext})` };
  if (ext === 'tsv') return { detectedFormat: 'TSV', signatureLabel: 'Tab-Separated Values (.tsv)' };
  if (ext === 'csv') return { detectedFormat: 'CSV', signatureLabel: 'Comma-Separated Values (.csv)' };
  if (ext === 'docx') return { detectedFormat: 'DOCX', signatureLabel: 'Word Document (.docx)' };
  if (ext === 'doc') return { detectedFormat: 'DOC', signatureLabel: 'Legacy Word Document (.doc)' };
  if (ext === 'html' || ext === 'htm') return { detectedFormat: 'HTML', signatureLabel: 'HTML Document' };
  if (ext === 'xml') return { detectedFormat: 'XML', signatureLabel: 'XML Document' };
  if (ext === 'json') return { detectedFormat: 'JSON', signatureLabel: 'JSON Document' };
  if (['png', 'jpg', 'jpeg', 'tif', 'tiff', 'bmp', 'webp'].includes(ext) || mime.startsWith('image/')) {
    return { detectedFormat: 'IMAGE', signatureLabel: `Image (${ext.toUpperCase() || 'Raster'})` };
  }
  if (ext === 'txt' || textSample.length > 0) {
    return { detectedFormat: 'TXT', signatureLabel: 'Structured / Unstructured Text' };
  }

  return { detectedFormat: 'UNKNOWN', signatureLabel: 'Unidentified Binary Format' };
}

/**
 * Extracts text lines cleanly per page using PDF.js with coordinate-order grouping
 * (handling CID/ToUnicode fonts, XRef streams, and password-protected PDFs).
 */
export async function extractPdfViaPdfjs(
  buffer: ArrayBuffer,
  password?: string
): Promise<{
  text: string;
  pageCount: number;
  passwordRequired: boolean;
  incorrectPassword: boolean;
  errorMessage?: string;
}> {
  const safeBytes = new Uint8Array(buffer).slice();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let loadingTask: any = null;

  try {
    if (
      typeof window !== 'undefined' &&
      !(pdfjsLib as any)?.GlobalWorkerOptions?.workerSrc &&
      !(globalThis as any).pdfjsWorker
    ) {
      try {
        (globalThis as any).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs');
      } catch {
        // Ignore in restricted runtimes
      }
    }

    loadingTask = (pdfjsLib as any).getDocument({
      data: safeBytes.slice(),
      password: password || undefined,
      useSystemFonts: true,
      isEvalSupported: false,
      verbosity: 0,
    });

    const work = (async () => {
      const pdf = await loadingTask.promise;
      const totalPages = Math.max(1, pdf.numPages || 1);
      const maxPages = Math.min(totalPages, 25);
      const pageStrings: string[] = [];

      for (let p = 1; p <= maxPages; p++) {
        const page = await pdf.getPage(p);
        const tc = await page.getTextContent();
        // Group spans into rows by Y coordinate so table columns remain on the same line
        const rowsMap = new Map<number, Array<{ x: number; str: string }>>();
        for (const item of tc.items || []) {
          const str = String(item?.str || '').replace(/\s+/g, ' ').trim();
          if (!str) continue;
          const tr = Array.isArray(item?.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
          const x = Number(tr[4] || 0);
          const rawY = Number(tr[5] || 0);
          // Bucket Y within 3 PDF points to keep tabular columns aligned
          const bucketY = Math.round(rawY / 3) * 3;
          const list = rowsMap.get(bucketY) || [];
          list.push({ x, str });
          rowsMap.set(bucketY, list);
        }

        const sortedYs = Array.from(rowsMap.keys()).sort((a, b) => b - a);
        const lines: string[] = [];
        for (const y of sortedYs) {
          const spans = (rowsMap.get(y) || []).sort((a, b) => a.x - b.x);
          const joined = spans.map((s) => s.str).join('  ').trim();
          if (joined) lines.push(joined);
        }
        if (lines.length > 0) {
          pageStrings.push(`--- Page ${p} ---\n${lines.join('\n')}`);
        }
      }

      try {
        await pdf.destroy?.();
      } catch {
        // ignore
      }

      return {
        text: pageStrings.join('\n'),
        pageCount: totalPages,
        passwordRequired: false,
        incorrectPassword: false,
      };
    })();

    const timeout = new Promise<{
      text: string;
      pageCount: number;
      passwordRequired: boolean;
      incorrectPassword: boolean;
      errorMessage?: string;
    }>((resolve) => {
      timer = setTimeout(() => {
        try {
          void loadingTask?.destroy?.();
        } catch {
          // ignore
        }
        resolve({
          text: '',
          pageCount: 1,
          passwordRequired: false,
          incorrectPassword: false,
          errorMessage: 'PDF.js extraction timeout (4.5s)',
        });
      }, 4500);
    });

    return await Promise.race([work, timeout]);
  } catch (err: any) {
    const msg = String(err?.message || '');
    const code = Number(err?.code || 0);
    const isPasswordErr = err?.name === 'PasswordException' || /password/i.test(msg);
    if (isPasswordErr) {
      const incorrect = code === 2 || /incorrect password/i.test(msg);
      return {
        text: '',
        pageCount: 1,
        passwordRequired: true,
        incorrectPassword: incorrect,
        errorMessage: incorrect
          ? 'Incorrect PDF password provided. Enter the authorised password (often PAN+DOB or portal password).'
          : 'Password-protected PDF detected. Enter authorised PDF password to decrypt and extract.',
      };
    }
    return {
      text: '',
      pageCount: 1,
      passwordRequired: false,
      incorrectPassword: false,
      errorMessage: msg || 'PDF.js failed parsing PDF',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

/**
 * Extracts structured tables and readable prose/key-value lines from HTML portal downloads.
 */
export function extractHtmlTablesAndText(html: string): {
  text: string;
  tables: DocumentExtractedTable[];
} {
  const cleanedHtml = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');

  const tables: DocumentExtractedTable[] = [];
  const tableMatches = cleanedHtml.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) || [];

  tableMatches.forEach((tblHtml, idx) => {
    const trMatches = tblHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
    const parsedRows: string[][] = [];
    for (const tr of trMatches) {
      const cellMatches = tr.match(/<(th|td)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
      const rowCells = cellMatches.map((c) => stripTags(c));
      if (rowCells.some((c) => c.length > 0)) {
        parsedRows.push(rowCells);
      }
    }
    if (parsedRows.length >= 2) {
      tables.push({
        id: `tbl-html-${idx + 1}-${uid()}`,
        sheetOrSectionName: `HTML Table ${idx + 1}`,
        headers: parsedRows[0],
        rows: parsedRows.slice(1, 200),
        totalRowCount: Math.max(0, parsedRows.length - 1),
      });
    }
  });

  const blockSeparated = cleanedHtml
    .replace(/<\/(tr|p|div|li|h[1-6]|br|section)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  const textLines = blockSeparated
    .split(/\r?\n/)
    .map((l) => decodeHtmlEntities(l).replace(/^\|\s*|\s*\|$/g, '').trim())
    .filter(Boolean);

  return {
    text: textLines.join('\n'),
    tables,
  };
}

/**
 * Extracts readable prose and structured tables from Word (.docx / .doc) documents.
 */
export async function extractWordDocumentContent(
  buffer: ArrayBuffer,
  format: 'DOCX' | 'DOC'
): Promise<{
  text: string;
  tables: DocumentExtractedTable[];
}> {
  const tables: DocumentExtractedTable[] = [];
  let text = '';

  if (format === 'DOCX') {
    try {
      const res = await mammoth.extractRawText({ arrayBuffer: buffer.slice(0) });
      text = String(res.value || '').trim();
    } catch {
      // Fall back to XML table walk below
    }

    try {
      const zip = await JSZip.loadAsync(buffer);
      const docXmlFile = zip.file('word/document.xml');
      if (docXmlFile) {
        const xmlStr = await docXmlFile.async('string');
        const tblMatches = xmlStr.match(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/gi) || [];
        tblMatches.forEach((tblXml, tIdx) => {
          const rowMatches = tblXml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/gi) || [];
          const gridRows: string[][] = [];
          for (const tr of rowMatches) {
            const cellMatches = tr.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/gi) || [];
            const cells = cellMatches.map((tc) => {
              const tParts = [...tc.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)].map((m) => m[1]);
              return tParts.join(' ').replace(/\s+/g, ' ').trim();
            });
            if (cells.some((c) => c.length > 0)) {
              gridRows.push(cells);
            }
          }
          if (gridRows.length >= 2) {
            tables.push({
              id: `tbl-docx-${tIdx + 1}-${uid()}`,
              sheetOrSectionName: `Word Table ${tIdx + 1}`,
              headers: gridRows[0],
              rows: gridRows.slice(1, 200),
              totalRowCount: Math.max(0, gridRows.length - 1),
            });
          }
        });

        if (!text) {
          const paras = [...xmlStr.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/gi)].map((m) =>
            [...m[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)].map((t) => t[1]).join(' ').trim()
          );
          text = paras.filter(Boolean).join('\n');
        }
      }
    } catch {
      // Ignore ZIP inspection errors
    }
  } else {
    // Legacy binary .doc printable string filter
    const raw = decodeUploadedTextBuffer(buffer);
    text = raw
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 3 && /[A-Za-z0-9]/.test(l))
      .join('\n')
      .slice(0, 40000);
  }

  return { text, tables };
}

export interface SemanticColumnMap {
  date: number;
  bookingDate: number;
  description: number;
  reportingEntity: number;
  pan: number;
  tan: number;
  section: number;
  infoCode: number;
  grossAmount: number;
  reportedValue: number;
  processedValue: number;
  derivedValue: number;
  modifiedValue: number;
  tdsDeducted: number;
  tdsDeposited: number;
  debit: number;
  credit: number;
  balance: number;
  status: number;
  bsrCode: number;
  challanSerialNo: number;
  quarter: number;
}

/**
 * Adaptive semantic header matcher for third-party spreadsheets, portal exports & HTML tables.
 */
export function mapSpreadsheetHeadersToSemanticFields(rawHeaders: unknown[]): SemanticColumnMap {
  const norm = rawHeaders.map((h) => String(h || '').trim().toLowerCase().replace(/\s+/g, ' '));
  const findCol = (patterns: RegExp[], exclude?: RegExp): number => {
    for (const pat of patterns) {
      const idx = norm.findIndex((h) => pat.test(h) && (!exclude || !exclude.test(h)));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  return {
    date: findCol([
      /transaction\s*date|date\s*of\s*(?:payment|credit|txn|deposit)|txn\s*date|challan\s*date/,
      /^date$/,
    ], /booking/),
    bookingDate: findCol([/booking\s*date|date\s*of\s*booking/]),
    description: findCol([
      /info(?:rmation)?\s*desc|nature\s*of\s*payment|particulars|narration|description|transaction\s*type|details/,
      /category|head\s*of\s*income/,
    ]),
    reportingEntity: findCol([
      /deductor\s*name|name\s*of\s*deductor|employer\s*name|reporting\s*entity|source\s*name|collector\s*name|company|bank\s*name|vendor/,
    ]),
    pan: findCol([/\bpan\b|deductee\s*pan|employee\s*pan|reporting\s*pan/]),
    tan: findCol([/\btan\b|deductor\s*tan|employer\s*tan|collector\s*tan/]),
    section: findCol([/section|sec\.?\s*code/]),
    infoCode: findCol([/info(?:rmation)?\s*code|sft\s*code|minor\s*head|major\s*head/]),
    grossAmount: findCol([
      /amount\s*paid|paid\s*\/?\s*credited|gross\s*(?:amount|receipt|total)|transaction\s*amount|total\s*value|^amount$/,
    ], /tds|tax\s*deducted|deposited|modified|derived|processed/),
    reportedValue: findCol([/reported\s*value|reported\s*amount|original\s*value/]),
    processedValue: findCol([/processed\s*value|accepted\s*value/]),
    derivedValue: findCol([/derived\s*value|taxable\s*derived/]),
    modifiedValue: findCol([/modified\s*value|revised\s*value|feedback\s*value/]),
    tdsDeducted: findCol([
      /tax\s*deducted|tds\s*deducted|tax\s*collected|^tds$|^tcs$/,
    ], /deposited|claimed/),
    tdsDeposited: findCol([
      /tds\s*deposited|tax\s*deposited|amount\s*deposited|tds\s*booked|challan\s*amount/,
    ]),
    debit: findCol([/debit|withdrawal|\bdr\b/]),
    credit: findCol([/credit|deposit|\bcr\b/], /tds\s*credit/),
    balance: findCol([/closing\s*bal|\bbalance\b|\bbal\b/]),
    status: findCol([/booking\s*status|feedback\s*status|^status$/]),
    bsrCode: findCol([/bsr\s*code|\bbsr\b/]),
    challanSerialNo: findCol([/challan\s*(?:serial|no|number)|serial\s*no/]),
    quarter: findCol([/quarter|\bqtr\b/]),
  };
}

export interface SemanticInterpretationResult {
  interpretedDescription: string;
  transactionCategory: string;
  applicableTaxCategory: string;
  taxHead: DocumentInterpretedTransaction['taxHead'];
  sectionCode?: string;
  confidence: ConfidenceLevel;
}

/**
 * Recognises real meaning from diverse portal/bank/employer/broker transaction wording
 * while leaving the caller's original description completely untouched.
 */
export function interpretTransactionDescription(params: {
  originalDescription: string;
  sectionCode?: string;
  infoCode?: string;
  sourceDocCategory?: string;
  isDebit?: boolean;
}): SemanticInterpretationResult {
  const raw = (params.originalDescription || '').trim();
  const sec = (params.sectionCode || '').trim().toUpperCase();
  const info = (params.infoCode || '').trim().toUpperCase();
  const combined = `${raw} ${sec} ${info}`.toUpperCase();

  // Tax Challans
  if (
    /\bCHALLAN\b|ADVANCE\s*TAX|SELF[\s-]*ASSESSMENT|MINOR\s*HEAD\s*(?:100|300|400)|OLTAS|BSR\s*\d{7}/.test(combined)
  ) {
    const isSelf = /SELF[\s-]*ASSESSMENT|\b300\b/.test(combined);
    return {
      interpretedDescription: isSelf
        ? 'Self-Assessment Tax Payment (Challan 280 · Minor Head 300)'
        : 'Advance Tax Payment (Challan 280 · Minor Head 100)',
      transactionCategory: 'Tax Payment / Challan 280',
      applicableTaxCategory: isSelf ? 'Tax Paid u/s 140A (Minor Head 300)' : 'Advance Tax Paid u/s 208 (Minor Head 100)',
      taxHead: 'TDS / Tax Credit',
      sectionCode: isSelf ? '140A / 300' : '208 / 100',
      confidence: 'High',
    };
  }

  // Salary
  if (/\b192\b|392|SALARY|PAYROLL|EMOLUMENTS|FORM\s*16|BONUS\s*PAID|LEAVE\s*ENCASH|GRATUITY|PENSION\b/.test(combined)) {
    return {
      interpretedDescription: 'Salary / Employment Remuneration Received from Employer',
      transactionCategory: 'Salary Income',
      applicableTaxCategory: 'Income from Salaries (Sec 15 / 17 / TDS u/s 192 | Act 2025 Cl. 392)',
      taxHead: 'Salary',
      sectionCode: sec || '192',
      confidence: 'High',
    };
  }

  // Foreign Remittance / FTC
  if (/\b195\b|206C\(1G\)|SFT-014|FOREIGN\s*REMIT|LRS\b|FORM\s*67|FOREIGN\s*TAX\s*CREDIT|DTAA|OFFSHORE/.test(combined)) {
    return {
      interpretedDescription: 'Foreign Remittance / Overseas Income or TCS-FTC Transaction',
      transactionCategory: 'Foreign Income / Remittance',
      applicableTaxCategory: 'Foreign Income & Relief u/s 90/91 (Form 67 / Sec 195 / 206C(1G))',
      taxHead: 'Foreign Income / FTC',
      sectionCode: sec || '90 / 91',
      confidence: 'High',
    };
  }

  // Capital Gains / Mutual Fund / Shares
  if (
    /SFT-017|CAPITAL\s*GAIN|MUTUAL\s*FUND|REDEMPTION|EQUITY\s*SHARES|DEPOSITORY|CDSL|NSDL|BROKER\s*P&L|DEMAT|\bSTCG\b|\bLTCG\b|111A|112A|UNITS\s*SOLD/.test(
      combined
    )
  ) {
    const isMf = /MUTUAL\s*FUND|AMC|SIP|REDEMPTION/.test(combined);
    return {
      interpretedDescription: isMf
        ? 'Mutual Fund Unit Sale / Redemption (Capital Gains Scrutiny)'
        : 'Listed Shares / Securities / Broker Settlement Transaction',
      transactionCategory: isMf ? 'Mutual Fund Transactions' : 'Share Trading / Capital Gains',
      applicableTaxCategory: 'Capital Gains (Sec 45 / 111A / 112A · SFT-017)',
      taxHead: 'Capital Gains',
      sectionCode: sec || '111A / 112A',
      confidence: 'High',
    };
  }

  // Immovable Property
  if (/194IA|393.*194IA|SFT-012|IMMOVABLE\s*PROPERTY|SALE\s*OF\s*(?:LAND|PROPERTY|FLAT)|STAMP\s*DUTY\s*VAL/.test(combined)) {
    return {
      interpretedDescription: 'Immovable Property Purchase / Sale Consideration (1% TDS Sec 194-IA)',
      transactionCategory: 'Property Transaction',
      applicableTaxCategory: 'Immovable Property / Capital Gains (Sec 194-IA / SFT-012)',
      taxHead: 'Capital Gains',
      sectionCode: sec || '194IA',
      confidence: 'High',
    };
  }

  // Dividend
  if (/\b194\b(?!\w)|(?:^|[/\s-])DIV(?:IDEND)?(?=[/\s-]|$)|SFT-015|INTERIM\s*DIV|FINAL\s*DIV/.test(combined)) {
    return {
      interpretedDescription: 'Corporate / Mutual Fund Dividend Income Taxable under Other Sources',
      transactionCategory: 'Dividend Income',
      applicableTaxCategory: 'Income from Other Sources (Sec 56(2)(i) / TDS u/s 194)',
      taxHead: 'Other Sources',
      sectionCode: sec || '194',
      confidence: 'High',
    };
  }

  // Housing Loan Interest
  if (/HOUSING\s*LOAN|HOME\s*LOAN\s*INTEREST|SEC(?:TION)?\s*24\(B\)|80EEA|MORTGAGE\s*INTEREST/.test(combined)) {
    return {
      interpretedDescription: 'Housing Loan Interest Certificate (Self-Occupied / Let-Out Deduction)',
      transactionCategory: 'Housing Loan Interest',
      applicableTaxCategory: 'Deduction under House Property Sec 24(b) (up to ₹2,00,000)',
      taxHead: 'House Property',
      sectionCode: '24(b)',
      confidence: 'High',
    };
  }

  // Interest — Savings vs Deposit/FD
  if (/SAVINGS\s*(?:BANK|ACCOUNT|A\/C|ACC)\s*INTEREST|INT\s*ON\s*SAVINGS|SAVINGS\s*(?:ACC|A\/C).*?\bINT\b|\bINT\b.*?\bSAVINGS\b|SB\s*INT|SFT-016|80TTA|80TTB/.test(combined)) {
    return {
      interpretedDescription: 'Savings Bank Account Interest Income (Eligible u/s 80TTA / 80TTB)',
      transactionCategory: 'Savings Account Interest',
      applicableTaxCategory: 'Income from Other Sources u/s 56 (Deduction u/s 80TTA / 80TTB)',
      taxHead: 'Other Sources',
      sectionCode: sec || '56 / 80TTA',
      confidence: 'High',
    };
  }
  if (/194A|TERM\s*DEPOSIT|FIXED\s*DEPOSIT|\bFD\s*INT|SFT-005|INTEREST\s*(?:OTHER\s*THAN|ON\s*DEPOSIT|PAID|CREDITED)|\bINT\.?\s*PD\b/.test(combined)) {
    return {
      interpretedDescription: 'Interest on Fixed / Term Deposits or Banking Securities',
      transactionCategory: 'Interest on Deposits',
      applicableTaxCategory: 'Income from Other Sources (Sec 56 / TDS u/s 194A)',
      taxHead: 'Other Sources',
      sectionCode: sec || '194A',
      confidence: 'High',
    };
  }

  // Rent
  if (/194I|194IB|RENT\s*(?:PAID|RECEIVED|INCOME)|LEASE\s*RENT|80GG|HRA\s*RENT/.test(combined)) {
    const isDeduction = params.sourceDocCategory === 'InvestmentProof' || /HRA|80GG|RENT\s*RECEIPT/.test(combined);
    return {
      interpretedDescription: isDeduction
        ? 'Rent Receipt Supporting HRA Exemption / Sec 80GG Claim'
        : 'Rental Income / Commercial Lease Receipt (House Property or Sub-let)',
      transactionCategory: 'Rent',
      applicableTaxCategory: isDeduction
        ? 'HRA Exemption Sec 10(13A) / Deduction Sec 80GG'
        : 'Income from House Property / Other Sources (TDS u/s 194I/194IB)',
      taxHead: isDeduction ? 'Deductions / Exemptions' : 'House Property',
      sectionCode: sec || (isDeduction ? '10(13A)' : '194I'),
      confidence: 'High',
    };
  }

  // Professional vs Technical Fees
  if (/194J\(A\)|TECHNICAL\s*SERV|IT\s*CONSULT|SOFTWARE\s*SUPP|\bFTS\b|ROYALTY/.test(combined)) {
    return {
      interpretedDescription: 'Fees for Technical Services (FTS) / IT Engineering Consultancy',
      transactionCategory: 'Technical Services',
      applicableTaxCategory: 'Business / Profession Income (Sec 28 / TDS u/s 194J(a) @ 2%)',
      taxHead: 'Business / Profession',
      sectionCode: sec || '194J(a)',
      confidence: 'High',
    };
  }
  if (/194J|PROFESSIONAL\s*FEES|CONSULTANCY|LEGAL\s*FEES|AUDIT\s*FEES|ARCHITECT|MEDICAL\s*FEES|RETAINER/.test(combined)) {
    return {
      interpretedDescription: 'Professional Fees Receipt (CA / Legal / Medical / Consultancy)',
      transactionCategory: 'Professional Fees',
      applicableTaxCategory: 'Business / Profession Income (Sec 28 / 44ADA / TDS u/s 194J(b) @ 10%)',
      taxHead: 'Business / Profession',
      sectionCode: sec || '194J(b)',
      confidence: 'High',
    };
  }

  // Contractor Work
  if (/194C|CONTRACT\s*(?:RECEIPT|WORK|PAYMENT)|SUB[\s-]*CONTRACT|LABOUR|MAINTENANCE\s*AMC|JOB\s*WORK/.test(combined)) {
    return {
      interpretedDescription: 'Contractual / Works Execution or Maintenance Receipt',
      transactionCategory: 'Contract Receipts',
      applicableTaxCategory: 'Business / Profession Income (Sec 28 / TDS u/s 194C)',
      taxHead: 'Business / Profession',
      sectionCode: sec || '194C',
      confidence: 'High',
    };
  }

  // Commission & Brokerage
  if (/194H|COMMISSION|BROKERAGE|INCENTIVE\s*PAID|AGENCY\s*FEE/.test(combined)) {
    const isBrok = /BROKERAGE/.test(combined);
    return {
      interpretedDescription: isBrok
        ? 'Brokerage / Deal Facilitation Receipt Taxable under PGBP'
        : 'Commission / Agency Sales Fee Taxable under PGBP',
      transactionCategory: isBrok ? 'Brokerage' : 'Commission',
      applicableTaxCategory: 'Business / Profession Income (Sec 28 / TDS u/s 194H)',
      taxHead: 'Business / Profession',
      sectionCode: sec || '194H',
      confidence: 'High',
    };
  }

  // Donations & Insurance
  if (/\b80G\b|DONATION|CHARITABLE\s*TRUST/.test(combined)) {
    return {
      interpretedDescription: 'Charitable Donation Eligible for Chapter VI-A Deduction u/s 80G',
      transactionCategory: 'Donation Receipt (80G)',
      applicableTaxCategory: 'Chapter VI-A Deduction u/s 80G (50% / 100% subject to ARN)',
      taxHead: 'Deductions / Exemptions',
      sectionCode: '80G',
      confidence: 'High',
    };
  }
  if (/\b80C\b|\b80D\b|LIFE\s*INSURANCE|MEDICLAIM|HEALTH\s*INSURANCE|PPF\b|ELSS\b|NPS\b|80CCD/.test(combined)) {
    const is80D = /80D|MEDICLAIM|HEALTH\s*INSURANCE/.test(combined);
    return {
      interpretedDescription: is80D
        ? 'Health Insurance Premium / Preventive Check-up Proof (Sec 80D)'
        : 'Life Insurance / Tax-Saving Investment Proof (Sec 80C / 80CCD)',
      transactionCategory: is80D ? 'Health Insurance (80D)' : 'Investment Proof (80C/80CCD)',
      applicableTaxCategory: is80D ? 'Chapter VI-A Deduction u/s 80D' : 'Chapter VI-A Deduction u/s 80C / 80CCD',
      taxHead: 'Deductions / Exemptions',
      sectionCode: is80D ? '80D' : '80C',
      confidence: 'High',
    };
  }

  // Fallback preserving original wording clearly
  if (params.isDebit) {
    return {
      interpretedDescription: `Bank / Ledger Outflow: ${raw || 'Unclassified Debit'}`,
      transactionCategory: 'Bank Payment / Expense',
      applicableTaxCategory: 'Requires Practitioner Classification (Expense / Transfer / Investment)',
      taxHead: 'Banking / Unclassified',
      sectionCode: sec || undefined,
      confidence: 'Low',
    };
  }

  return {
    interpretedDescription: raw ? `Financial Entry: ${raw}` : 'Unclassified Transaction Entry',
    transactionCategory: sec ? `TDS / Info Section ${sec}` : 'Other Financial Transaction',
    applicableTaxCategory: sec ? `Income / Credit u/s ${sec}` : 'Requires Practitioner Classification',
    taxHead: sec ? 'Other Sources' : 'Banking / Unclassified',
    sectionCode: sec || undefined,
    confidence: sec ? 'Medium' : 'Low',
  };
}
