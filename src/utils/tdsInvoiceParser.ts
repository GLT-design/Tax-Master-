import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import { TdsInvoiceAiExtraction, TdsInvoiceRecord, TdsInvoiceSemanticNatureKey } from '../types';

if (typeof (Promise as any).try !== 'function') {
  (Promise as any).try = function (fn: any, ...args: any[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}

export interface UnpackedInvoiceInput {
  originalFileName: string;
  fileFormat: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
  sha256Hash: string;
  textContent: string;
  base64ForAi?: string;
  isScannedOrImage: boolean;
  archivedFromZip?: string;
}

const SUPPORTED_EXTENSIONS = new Set([
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'tiff',
  'tif',
  'webp',
  'xls',
  'xlsx',
  'csv',
  'doc',
  'docx',
  'xml',
  'json',
  'txt',
]);

export function getFileExtension(name: string): string {
  const clean = String(name || '').trim().toLowerCase();
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1) : '';
}

export function inferMimeFromExtension(ext: string, fallback = 'application/octet-stream'): string {
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'tiff':
    case 'tif':
      return 'image/tiff';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'csv':
      return 'text/csv';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc':
      return 'application/msword';
    case 'xml':
      return 'application/xml';
    case 'json':
      return 'application/json';
    case 'txt':
      return 'text/plain';
    case 'zip':
      return 'application/zip';
    default:
      return fallback;
  }
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunk = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
  }
  return btoa(parts.join(''));
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  // Lightweight FNV-1a deterministic fallback if WebCrypto unavailable (e.g. insecure context)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function decodeSafeText(bytes: Uint8Array): string {
  try {
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes);
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

async function extractTextFromPdfBytes(bytes: Uint8Array): Promise<string> {
  if (!bytes || bytes.byteLength === 0) return '';
  let timer: any = null;
  let loadingTask: any = null;
  try {
    // Ensure PDF.js v6 has a working handler in browsers even if GlobalWorkerOptions.workerSrc wasn't pre-set
    if (
      typeof window !== 'undefined' &&
      !(pdfjsLib as any)?.GlobalWorkerOptions?.workerSrc &&
      !(globalThis as any).pdfjsWorker
    ) {
      try {
        (globalThis as any).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs');
      } catch {
        // Ignore if blocked in test runner
      }
    }

    const workPromise = (async () => {
      loadingTask = (pdfjsLib as any).getDocument({
        data: bytes.slice(),
      });
      const pdf = await loadingTask.promise;
      const chunks: string[] = [];
      const maxPages = Math.min(pdf.numPages || 1, 15);
      for (let p = 1; p <= maxPages; p++) {
        const page = await pdf.getPage(p);
        const tc = await page.getTextContent();
        const pageText = (tc.items || [])
          .map((it: any) => String(it?.str || ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (pageText) chunks.push(`--- Page ${p} ---\n${pageText}`);
      }
      try {
        await pdf.destroy?.();
      } catch {
        // ignore
      }
      return chunks.join('\n');
    })();

    const timeoutPromise = new Promise<string>((resolve) => {
      timer = setTimeout(() => {
        try {
          void loadingTask?.destroy?.();
        } catch {
          // ignore
        }
        resolve('');
      }, 3500);
    });

    return await Promise.race([workPromise, timeoutPromise]);
  } catch {
    return '';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractReadableStringsFromLegacyDoc(bytes: Uint8Array): string {
  const raw = decodeSafeText(bytes);
  // Filter printable characters & lines so binary headers don't pollute text
  const cleaned = raw
    .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.slice(0, 20000);
}

export async function extractSingleFilePayload(params: {
  fileName: string;
  mimeType?: string;
  bytes: Uint8Array;
  archivedFromZip?: string;
}): Promise<UnpackedInvoiceInput> {
  // Defensive clone so downstream PDF/XLSX engines can never detach or shrink our canonical buffer to 0 B
  const safeBytes = params.bytes.slice();
  const ext = getFileExtension(params.fileName);
  const mime = params.mimeType || inferMimeFromExtension(ext);
  const sha256Hash = await computeSha256Hex(safeBytes);

  let textContent = '';
  let base64ForAi: string | undefined;
  let isScannedOrImage = false;

  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp' || ext === 'tiff' || ext === 'tif') {
    isScannedOrImage = true;
    base64ForAi = uint8ArrayToBase64(safeBytes);
    textContent = `[Image Invoice / Receipt: ${params.fileName}, format=${ext.toUpperCase()}, size=${safeBytes.byteLength} bytes]`;
  } else if (ext === 'pdf') {
    textContent = await extractTextFromPdfBytes(safeBytes);
    if (textContent.trim().length < 60) {
      isScannedOrImage = true;
      base64ForAi = uint8ArrayToBase64(safeBytes);
    } else if (safeBytes.byteLength <= 2.5 * 1024 * 1024) {
      // Send base64 too for compact PDFs so AI Vision can verify tables alongside text
      base64ForAi = uint8ArrayToBase64(safeBytes);
    }
  } else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    try {
      const wb = XLSX.read(safeBytes, { type: 'array' });
      const parts: string[] = [];
      for (const sheetName of wb.SheetNames.slice(0, 5)) {
        const ws = wb.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
        if (csv.trim()) parts.push(`--- Sheet: ${sheetName} ---\n${csv}`);
      }
      textContent = parts.join('\n\n');
    } catch {
      textContent = decodeSafeText(safeBytes);
    }
  } else if (ext === 'docx') {
    try {
      const ab = safeBytes.buffer.slice(safeBytes.byteOffset, safeBytes.byteOffset + safeBytes.byteLength) as ArrayBuffer;
      const res = await mammoth.extractRawText({ arrayBuffer: ab });
      textContent = String(res.value || '').trim();
    } catch {
      textContent = extractReadableStringsFromLegacyDoc(safeBytes);
    }
  } else if (ext === 'doc') {
    textContent = extractReadableStringsFromLegacyDoc(safeBytes);
  } else {
    // xml, json, txt or raw text
    textContent = decodeSafeText(safeBytes);
  }

  return {
    originalFileName: params.fileName,
    fileFormat: ext ? ext.toUpperCase() : 'UNKNOWN',
    mimeType: mime,
    sizeBytes: safeBytes.byteLength,
    bytes: safeBytes,
    sha256Hash,
    textContent: textContent.slice(0, 60000),
    base64ForAi,
    isScannedOrImage,
    archivedFromZip: params.archivedFromZip,
  };
}

export async function unpackInvoiceFilesForBatch(files: File[]): Promise<{
  items: UnpackedInvoiceInput[];
  skipped: Array<{ fileName: string; reason: string }>;
}> {
  const items: UnpackedInvoiceInput[] = [];
  const skipped: Array<{ fileName: string; reason: string }> = [];

  for (const file of files) {
    const ext = getFileExtension(file.name);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0) {
      skipped.push({ fileName: file.name, reason: 'Empty file (0 bytes).' });
      continue;
    }

    if (ext === 'zip') {
      try {
        const zip = await JSZip.loadAsync(bytes);
        const entryNames = Object.keys(zip.files).filter((n) => !zip.files[n].dir && !n.startsWith('__MACOSX'));
        if (entryNames.length === 0) {
          skipped.push({ fileName: file.name, reason: 'ZIP archive contains no readable invoice files.' });
          continue;
        }
        for (const entryPath of entryNames) {
          const baseName = entryPath.split('/').pop() || entryPath;
          const innerExt = getFileExtension(baseName);
          if (!SUPPORTED_EXTENSIONS.has(innerExt)) {
            skipped.push({ fileName: baseName, reason: `Unsupported format inside ZIP (${innerExt || 'unknown'}).` });
            continue;
          }
          const innerBytes = await zip.files[entryPath].async('uint8array');
          if (innerBytes.byteLength === 0) {
            skipped.push({ fileName: baseName, reason: `Empty file inside ${file.name}.` });
            continue;
          }
          const extracted = await extractSingleFilePayload({
            fileName: baseName,
            bytes: innerBytes,
            archivedFromZip: file.name,
          });
          items.push(extracted);
        }
      } catch (err: any) {
        skipped.push({ fileName: file.name, reason: err?.message || 'Failed reading ZIP archive.' });
      }
      continue;
    }

    if (!SUPPORTED_EXTENSIONS.has(ext) && ext !== '') {
      skipped.push({
        fileName: file.name,
        reason: `Unsupported file extension ".${ext}". Supported: PDF, JPG/PNG/TIFF, XLS/XLSX/CSV, DOC/DOCX, XML, JSON, ZIP.`,
      });
      continue;
    }

    const extracted = await extractSingleFilePayload({
      fileName: file.name,
      mimeType: file.type || inferMimeFromExtension(ext),
      bytes,
    });
    items.push(extracted);
  }

  return { items, skipped };
}

/**
 * Deterministic local structured parser used for JSON/XML/CSV/text invoices
 * when offline or when server AI service is unavailable / in unit testing.
 * Strictly preserves factual ambiguity without fabricating TDS sections or rates.
 */
export function buildDeterministicFallbackExtraction(params: {
  fileName: string;
  textContent: string;
  isScannedOrImage: boolean;
  clientName?: string;
  deductorTan?: string;
  deductorPan?: string;
  aiUnavailableReason?: string;
}): TdsInvoiceAiExtraction {
  const txt = params.textContent || '';

  // Structured JSON support
  if (params.fileName.toLowerCase().endsWith('.json') || txt.trim().startsWith('{')) {
    try {
      const j = JSON.parse(txt);
      const pan = String(j.payeePan || j.vendorPan || j.pan || '').trim().toUpperCase();
      const panValid = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan);
      const taxable = Number(j.grossTaxableValue ?? j.taxableValue ?? j.baseAmount ?? 0) || 0;
      const cgst = Number(j.cgstAmount ?? j.cgst ?? 0) || 0;
      const sgst = Number(j.sgstAmount ?? j.sgst ?? 0) || 0;
      const igst = Number(j.igstAmount ?? j.igst ?? 0) || 0;
      const gst = Number(j.totalGstAmount ?? j.gstAmount ?? cgst + sgst + igst) || 0;
      const total = Number(j.grossInvoiceTotal ?? j.totalAmount ?? taxable + gst) || 0;
      const nature = (j.semanticNatureKey as TdsInvoiceSemanticNatureKey) || inferSemanticNatureFromText(j.narration || j.description || '');
      const ambiguous = nature === 'ambiguous_insufficient' || taxable === 0;
      return {
        payeeName: String(j.payeeName || j.vendorName || '').trim(),
        payeePan: pan,
        payeePanFormatValid: panValid,
        payeeGstin: String(j.payeeGstin || j.vendorGstin || '').trim().toUpperCase(),
        payeeCategory: j.payeeCategory || 'Unknown',
        payeeResidentialStatus: j.payeeResidentialStatus || 'Resident',
        payeeCountry: j.payeeCountry || 'India',
        trcAvailable: Boolean(j.trcAvailable),
        form10FAvailable: Boolean(j.form10FAvailable),
        lowerDeductionCertNo: String(j.lowerDeductionCertNo || '').trim(),
        lowerDeductionCertRate: Number(j.lowerDeductionCertRate || 0),
        lowerDeductionCertSection: String(j.lowerDeductionCertSection || '').trim(),
        lowerDeductionCertValidFrom: String(j.lowerDeductionCertValidFrom || '').trim(),
        lowerDeductionCertValidTo: String(j.lowerDeductionCertValidTo || '').trim(),
        deductorName: String(j.deductorName || params.clientName || '').trim(),
        deductorPan: String(j.deductorPan || params.deductorPan || '').trim().toUpperCase(),
        deductorTan: String(j.deductorTan || params.deductorTan || '').trim().toUpperCase(),
        deductorAuditTurnoverAboveLimit: j.deductorAuditTurnoverAboveLimit ?? true,
        deductorTurnoverAbove10Cr: Boolean(j.deductorTurnoverAbove10Cr),
        documentType: j.documentType || 'Tax Invoice',
        invoiceNumber: String(j.invoiceNumber || '').trim(),
        invoiceDate: String(j.invoiceDate || '').trim(),
        accountingCreditDate: String(j.accountingCreditDate || '').trim(),
        paymentDate: String(j.paymentDate || '').trim(),
        currency: String(j.currency || 'INR').toUpperCase(),
        exchangeRate: Number(j.exchangeRate || 1),
        contractOrPoNumber: String(j.contractOrPoNumber || '').trim(),
        narration: String(j.narration || j.description || '').trim(),
        lineItems: Array.isArray(j.lineItems) ? j.lineItems : [],
        grossTaxableValue: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        utgstAmount: Number(j.utgstAmount || 0),
        totalGstAmount: gst,
        cessAmount: Number(j.cessAmount || 0),
        discountAmount: Number(j.discountAmount || 0),
        freightPackingAmount: Number(j.freightPackingAmount || 0),
        reimbursementAmount: Number(j.reimbursementAmount || 0),
        pureAgentReimbursement: Boolean(j.pureAgentReimbursement),
        advanceAdjusted: Number(j.advanceAdjusted || 0),
        previousPaymentsSameInvoice: Number(j.previousPaymentsSameInvoice || 0),
        grossInvoiceTotal: total,
        netPayableBalance: Number(j.netPayableBalance ?? total),
        semanticNatureKey: nature,
        semanticSummary: String(j.semanticSummary || j.narration || 'Structured JSON invoice parsed locally.'),
        candidateCategories: [],
        rejectedAlternatives: [],
        missingInformation: pan ? [] : ['Payee PAN not supplied in JSON'],
        conflictingIndicators: [],
        ambiguityFlag: ambiguous,
        ambiguityReason: ambiguous ? 'Insufficient line description or taxable value in JSON payload.' : '',
        confidenceScore: ambiguous ? 42 : 88,
        extractionMethod: 'Local Structured + Regex',
        extractedRawSnippet: txt.slice(0, 1200),
      };
    } catch {
      // Fall through to text regex extraction
    }
  }

  const panMatches = txt.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g) || [];
  const gstMatches = txt.match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g) || [];
  const invMatch = /(?:invoice\s*(?:no|number|#)|bill\s*no\.?)\s*[:\-]?\s*([A-Z0-9\/\-_]{3,30})/i.exec(txt);
  const dateMatch = /(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})/.exec(txt);

  let isoDate = '';
  if (dateMatch) {
    const rawD = dateMatch[1];
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawD)) {
      isoDate = rawD;
    } else {
      const parts = rawD.split(/[./-]/);
      if (parts.length === 3) {
        isoDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
  }

  const vendorPan = panMatches.find((p) => p !== params.deductorPan) || '';
  const taxableMatch = /(?:taxable\s*(?:value|amount)|sub\s*total|basic\s*amount)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(txt);
  const totalMatch = /(?:grand\s*total|total\s*(?:amount|payable)|invoice\s*total)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(txt);
  const gstMatch = /(?:total\s*gst|igst|cgst\s*\+\s*sgst|gst\s*@\s*\d+%?)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(txt);

  const parseNum = (m: RegExpExecArray | null) =>
    m ? Number(String(m[1]).replace(/,/g, '')) || 0 : 0;

  const taxable = parseNum(taxableMatch);
  const gst = parseNum(gstMatch);
  const total = parseNum(totalMatch) || taxable + gst;
  const semanticNatureKey = inferSemanticNatureFromText(txt);
  const missing: string[] = [];
  if (!vendorPan) missing.push('Vendor / Payee PAN not detected cleanly');
  if (!invMatch) missing.push('Invoice number not confidently detected');
  if (!isoDate) missing.push('Invoice / Credit / Payment date not detected');
  if (taxable <= 0 && total <= 0) missing.push('Taxable base amount not detected');
  if (params.aiUnavailableReason) missing.push(`AI OCR note: ${params.aiUnavailableReason}`);

  const isAmbiguous =
    params.isScannedOrImage ||
    semanticNatureKey === 'ambiguous_insufficient' ||
    (taxable <= 0 && total <= 0);

  return {
    payeeName: '',
    payeePan: vendorPan,
    payeePanFormatValid: /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(vendorPan),
    payeeGstin: gstMatches[0] || '',
    payeeCategory: vendorPan && vendorPan[3] === 'C' ? 'Company' : vendorPan && vendorPan[3] === 'P' ? 'Individual' : vendorPan && vendorPan[3] === 'F' ? 'Partnership' : 'Unknown',
    payeeResidentialStatus: /\b(USD|EUR|GBP|SINGAPORE|USA|UK|NON[\s\-]*RESIDENT)\b/i.test(txt) ? 'Non-Resident' : 'Resident',
    payeeCountry: /\b(USD|EUR|GBP|SINGAPORE|USA|UK)\b/i.test(txt) ? 'Foreign' : 'India',
    deductorName: params.clientName || '',
    deductorPan: params.deductorPan || '',
    deductorTan: params.deductorTan || '',
    deductorAuditTurnoverAboveLimit: true,
    documentType: /credit\s*note/i.test(txt) ? 'Credit Note' : /proforma/i.test(txt) ? 'Proforma Invoice' : 'Tax Invoice',
    invoiceNumber: invMatch ? invMatch[1] : '',
    invoiceDate: isoDate,
    accountingCreditDate: '',
    paymentDate: '',
    currency: /\bUSD\b/i.test(txt) ? 'USD' : 'INR',
    exchangeRate: 1,
    narration: txt.slice(0, 280).trim(),
    lineItems:
      taxable > 0
        ? [
            {
              lineNo: 1,
              description: txt.slice(0, 140).trim() || params.fileName,
              hsnOrSac: '',
              taxableValue: taxable,
              gstAmount: gst,
              totalAmount: total,
            },
          ]
        : [],
    grossTaxableValue: taxable,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: gst,
    utgstAmount: 0,
    totalGstAmount: gst,
    cessAmount: 0,
    discountAmount: 0,
    freightPackingAmount: 0,
    reimbursementAmount: 0,
    pureAgentReimbursement: false,
    advanceAdjusted: 0,
    previousPaymentsSameInvoice: 0,
    grossInvoiceTotal: total,
    netPayableBalance: total,
    semanticNatureKey,
    semanticSummary:
      isAmbiguous
        ? 'TDS Classification Requires Professional Review — Additional Information Required.'
        : 'Extracted locally from document text for statutory verification.',
    candidateCategories: [],
    rejectedAlternatives: [],
    missingInformation: missing,
    conflictingIndicators: params.isScannedOrImage ? ['Scanned/image document fell back to local regex because AI OCR could not complete.'] : [],
    ambiguityFlag: isAmbiguous,
    ambiguityReason: isAmbiguous
      ? 'TDS Classification Requires Professional Review — Additional Information Required.'
      : '',
    confidenceScore: params.isScannedOrImage ? 25 : taxable > 0 ? 58 : 30,
    extractionMethod: 'Local Structured + Regex',
    extractedRawSnippet: txt.slice(0, 1200),
  };
}

function inferSemanticNatureFromText(rawText: string): TdsInvoiceSemanticNatureKey {
  const s = String(rawText || '').toLowerCase();
  if (!s || s.trim().length < 8) return 'ambiguous_insufficient';
  if (/audit\s+fee|legal\s+fee|advocate|chartered\s+accountant|retainer.*consult|architectural|medical\s+consult/.test(s)) {
    return 'professional_services';
  }
  if (/technical\s+consult|engineering\s+design|it\s+consult|software\s+architect|system\s+integration|fts/.test(s)) {
    return 'technical_fts';
  }
  if (/annual\s+maintenance|amc\s+charges|preventive\s+maintenance|servicing\s+contract/.test(s)) {
    return 'maintenance_amc';
  }
  if (/manpower|housekeeping|security\s+guard|contract\s+labour|staffing\s+supply/.test(s)) {
    return 'labour_manpower';
  }
  if (/without\s+operator|equipment\s+lease|machinery\s+rent|crane\s+rental\s+without|generator\s+hire\s+only/.test(s)) {
    return 'rent_plant_machinery';
  }
  if (/with\s+operator|with\s+crew|earthmoving\s+job|excavation\s+work/.test(s)) {
    return 'equipment_hire_with_crew';
  }
  if (/office\s+rent|premises\s+rent|godown\s+rent|warehouse\s+lease|monthly\s+rent/.test(s)) {
    return 'rent_land_building';
  }
  if (/brokerage/.test(s)) return 'brokerage';
  if (/commission|agency\s+fee/.test(s)) return 'commission';
  if (/freight|lorry|gta|road\s+transport|consignment\s+note/.test(s)) return 'transportation_gta';
  if (/packaged\s+software|off-the-shelf|commercial\s+license|microsoft\s+365\s+license/.test(s)) {
    return 'software_license_commercial';
  }
  if (/custom\s+software|bespoke\s+development/.test(s)) return 'software_custom_development';
  if (/pure\s+reimbursement|actual\s+out[\s\-]*of[\s\-]*pocket.*bills\s+enclosed/.test(s)) {
    return 'pure_reimbursement';
  }
  if (/supply\s+of\s+goods|sale\s+of\s+material|raw\s+material|hardware\s+goods/.test(s)) {
    return 'sale_of_goods';
  }
  if (/works\s+contract|civil\s+work|fabrication|printing\s+and\s+packaging|catering|event\s+management/.test(s)) {
    return 'contractor_work';
  }
  return 'ambiguous_insufficient';
}

export function detectDuplicateTdsInvoice(
  candidate: { sha256Hash: string; clientCode: string; invoiceNumber: string; payeePan: string; payeeGstin?: string; grossInvoiceTotal: number },
  existing: TdsInvoiceRecord[]
): { duplicateOfId?: string; duplicateWarning?: string } {
  for (const rec of existing) {
    if (rec.status === 'Rejected') continue;
    if (candidate.sha256Hash && rec.sha256Hash === candidate.sha256Hash && rec.clientCode === candidate.clientCode) {
      return {
        duplicateOfId: rec.id,
        duplicateWarning: `Exact file hash duplicate of ${rec.docId} (${rec.originalFileName}).`,
      };
    }
    const normInvA = candidate.invoiceNumber.trim().toUpperCase();
    const normInvB = rec.effectiveExtraction.invoiceNumber.trim().toUpperCase();
    const partyMatch =
      (candidate.payeePan && rec.effectiveExtraction.payeePan === candidate.payeePan) ||
      (candidate.payeeGstin && rec.effectiveExtraction.payeeGstin === candidate.payeeGstin);
    const amtDiff = Math.abs((candidate.grossInvoiceTotal || 0) - (rec.effectiveExtraction.grossInvoiceTotal || 0));
    if (normInvA && normInvB && normInvA === normInvB && partyMatch && amtDiff <= 5 && rec.clientCode === candidate.clientCode) {
      return {
        duplicateOfId: rec.id,
        duplicateWarning: `Potential duplicate invoice #${rec.effectiveExtraction.invoiceNumber} from same vendor already recorded under ${rec.docId}.`,
      };
    }
  }
  return {};
}
