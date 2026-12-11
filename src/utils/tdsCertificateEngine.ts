import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  AppState,
  Deductor,
  QuarterKey,
  TdsCertificateRecord,
  TdsCertificateType,
} from '../types';
import { ayOf, fmtD, okPan, okTan, todayISO, uid } from './tds';
import { isPeriodGovernedByAct2025 } from './tdsStatutoryMaster';
import { extractPdfViaPdfjs } from './documentSemanticMapper';
import { extractZipArchiveSecurely } from './zipCryptoReader';

export const ACT_2025_CERTIFICATE_TYPES: TdsCertificateType[] = [
  'Form 130',
  'Form 131',
  'Form 132',
  'Form 133',
];

export const ACT_1961_CERTIFICATE_TYPES: TdsCertificateType[] = [
  'Form 16',
  'Form 16A',
  'Form 27D',
  'Form 16B',
  'Form 16C',
  'Form 16D',
  'Form 16E',
  'Form 15G',
  'Form 15H',
  'Form 27A',
];

export interface CertificateFormMeta {
  certType: TdsCertificateType;
  title: string;
  governingAct: 'ACT_1961' | 'ACT_2025';
  defaultLinkedReturn: string;
  allowedReturnForms: string[];
  category: 'Salary TDS' | 'Non-Salary TDS' | 'Special Challan-cum TDS' | 'TCS Collection' | 'Declaration / Receipt';
}

export const CERTIFICATE_FORM_META: Record<TdsCertificateType, CertificateFormMeta> = {
  'Form 130': {
    certType: 'Form 130',
    title: 'Form 130 – Salary TDS Certificate (Act 2025)',
    governingAct: 'ACT_2025',
    defaultLinkedReturn: '138',
    allowedReturnForms: ['138'],
    category: 'Salary TDS',
  },
  'Form 131': {
    certType: 'Form 131',
    title: 'Form 131 – Other / Non-Salary TDS Certificate (Act 2025)',
    governingAct: 'ACT_2025',
    defaultLinkedReturn: '140',
    allowedReturnForms: ['140', '144', '142'],
    category: 'Non-Salary TDS',
  },
  'Form 132': {
    certType: 'Form 132',
    title: 'Form 132 – Special TDS Certificate (Challan-cum-Statement)',
    governingAct: 'ACT_2025',
    defaultLinkedReturn: '141',
    allowedReturnForms: ['141'],
    category: 'Special Challan-cum TDS',
  },
  'Form 133': {
    certType: 'Form 133',
    title: 'Form 133 – TCS Collection Certificate (Act 2025)',
    governingAct: 'ACT_2025',
    defaultLinkedReturn: '143',
    allowedReturnForms: ['143'],
    category: 'TCS Collection',
  },
  'Form 16': {
    certType: 'Form 16',
    title: 'Form 16 – Legacy Salary TDS Certificate (Act 1961)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '24Q',
    allowedReturnForms: ['24Q'],
    category: 'Salary TDS',
  },
  'Form 16A': {
    certType: 'Form 16A',
    title: 'Form 16A – Legacy Non-Salary TDS Certificate (Act 1961)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26Q',
    allowedReturnForms: ['26Q', '27Q'],
    category: 'Non-Salary TDS',
  },
  'Form 27D': {
    certType: 'Form 27D',
    title: 'Form 27D – Legacy TCS Certificate (Act 1961)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '27EQ',
    allowedReturnForms: ['27EQ'],
    category: 'TCS Collection',
  },
  'Form 16B': {
    certType: 'Form 16B',
    title: 'Form 16B – Property TDS Certificate (26QB Legacy)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26QB',
    allowedReturnForms: ['26QB'],
    category: 'Special Challan-cum TDS',
  },
  'Form 16C': {
    certType: 'Form 16C',
    title: 'Form 16C – Rent TDS Certificate (26QC Legacy)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26QC',
    allowedReturnForms: ['26QC'],
    category: 'Special Challan-cum TDS',
  },
  'Form 16D': {
    certType: 'Form 16D',
    title: 'Form 16D – Contract/Prof TDS Certificate (26QD Legacy)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26QD',
    allowedReturnForms: ['26QD'],
    category: 'Special Challan-cum TDS',
  },
  'Form 16E': {
    certType: 'Form 16E',
    title: 'Form 16E – VDA TDS Certificate (26QE Legacy)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26QE',
    allowedReturnForms: ['26QE'],
    category: 'Special Challan-cum TDS',
  },
  'Form 15G': {
    certType: 'Form 15G',
    title: 'Form 15G – Self Declaration (Non-Senior)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26Q',
    allowedReturnForms: ['26Q', '140'],
    category: 'Declaration / Receipt',
  },
  'Form 15H': {
    certType: 'Form 15H',
    title: 'Form 15H – Self Declaration (Senior Citizen)',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26Q',
    allowedReturnForms: ['26Q', '140'],
    category: 'Declaration / Receipt',
  },
  'Form 27A': {
    certType: 'Form 27A',
    title: 'Form 27A – Quarterly Return Control Verification',
    governingAct: 'ACT_1961',
    defaultLinkedReturn: '26Q',
    allowedReturnForms: ['24Q', '26Q', '27Q', '27EQ'],
    category: 'Declaration / Receipt',
  },
};

export function validateCertificatePeriodLock(
  certType: TdsCertificateType,
  fy: string,
  linkedReturnForm?: string
): { valid: boolean; reason?: string } {
  const meta = CERTIFICATE_FORM_META[certType];
  if (!meta) return { valid: true };
  const isPeriod2025 = isPeriodGovernedByAct2025(fy, 'fy');

  if (certType !== 'Form 15G' && certType !== 'Form 15H') {
    if (meta.governingAct === 'ACT_2025' && !isPeriod2025) {
      return {
        valid: false,
        reason: `${certType} belongs to Income-tax Act, 2025 (Tax Year 2026-27+). For legacy period FY ${fy}, use Act 1961 certificates (Form 16 / 16A / 27D / 16B–E).`,
      };
    }
    if (meta.governingAct === 'ACT_1961' && isPeriod2025 && certType !== 'Form 27A') {
      return {
        valid: false,
        reason: `${certType} is a legacy Act 1961 certificate (valid up to FY 2025-26). For Tax Year ${fy}, issue Act 2025 Form 130 / 131 / 132 / 133.`,
      };
    }
  }

  if (certType === 'Form 132' && linkedReturnForm && linkedReturnForm !== '141') {
    return {
      valid: false,
      reason: 'Form 132 Special TDS Certificate must link exclusively to Form 141 Challan-cum-Statement (cannot link to Form 140/131).',
    };
  }
  if (certType === 'Form 133' && linkedReturnForm && linkedReturnForm !== '143') {
    return {
      valid: false,
      reason: 'Form 133 TCS Certificate must link exclusively to Form 143 TCS Return.',
    };
  }
  return { valid: true };
}

export function reconcileCertificateAgainstSystem(
  cert: TdsCertificateRecord,
  state: AppState
): {
  status: 'Matched' | 'Partial Match' | 'Discrepancy' | 'Unreconciled';
  note: string;
} {
  const panUpper = (cert.deducteePan || '').toUpperCase().trim();
  const isSpecial132 = cert.certType === 'Form 132';

  if (isSpecial132) {
    const match141 = (state.form141Schedules || []).find(
      (e) =>
        e.deducteePan.toUpperCase() === panUpper &&
        e.taxYear === cert.fy &&
        (!cert.linkedForm141Ref || e.challanCumStatementRef === cert.linkedForm141Ref)
    );
    if (!match141) {
      return { status: 'Unreconciled', note: 'No matching Form 141 schedule found for this PAN & Tax Year.' };
    }
    const diffAmt = Math.abs((match141.tdsAmount || 0) - (cert.tdsAmount || 0));
    if (diffAmt <= 1) {
      return { status: 'Matched', note: `Matched cleanly with Form 141 ${match141.challanCumStatementRef} (₹${match141.tdsAmount.toLocaleString('en-IN')}).` };
    }
    return {
      status: 'Discrepancy',
      note: `Form 132 TDS ₹${cert.tdsAmount} vs Form 141 TDS ₹${match141.tdsAmount} (diff ₹${diffAmt}).`,
    };
  }

  // Match against FVU deductee lines for client + fy + quarter
  let fvuPaidSum = 0;
  let fvuTdsSum = 0;
  let matchedRows = 0;
  for (const batch of state.fvuRecords || []) {
    if (batch.fy !== cert.fy) continue;
    if (cert.code && batch.code && batch.code !== cert.code) continue;
    const bq = batch.targetQuarter || batch.quarter;
    if (cert.q !== 'Annual' && bq !== cert.q) continue;
    for (const d of batch.parsedDeductees || []) {
      if ((d.pan || '').toUpperCase() !== panUpper) continue;
      matchedRows++;
      fvuPaidSum += Number(d.exactAmountPaid ?? d.amountPaid ?? 0);
      fvuTdsSum += Number(d.exactTdsAmount ?? d.tdsAmount ?? 0);
    }
  }

  if (matchedRows === 0) {
    // Check 26AS / Document Intelligence
    const docMatch = (state.documentIntelligenceRecords || []).some(
      (rec) => rec.pan?.toUpperCase() === panUpper && rec.fy === cert.fy
    );
    return {
      status: docMatch ? 'Partial Match' : 'Unreconciled',
      note: docMatch
        ? 'PAN present in Document Intelligence archive; awaiting quarterly FVU/Conso row linkage.'
        : 'No matching FVU or Form 141 return line found for this period & PAN.',
    };
  }

  const tdsDiff = Math.abs(fvuTdsSum - (cert.tdsAmount || 0));
  if (tdsDiff <= 5) {
    return {
      status: 'Matched',
      note: `Matched with ${matchedRows} FVU deductee row(s) (Paid ₹${Math.round(fvuPaidSum).toLocaleString('en-IN')}, TDS ₹${Math.round(fvuTdsSum).toLocaleString('en-IN')}).`,
    };
  }
  return {
    status: 'Discrepancy',
    note: `Certificate TDS ₹${Math.round(cert.tdsAmount).toLocaleString('en-IN')} vs FVU TDS ₹${Math.round(fvuTdsSum).toLocaleString('en-IN')} (diff ₹${Math.round(tdsDiff).toLocaleString('en-IN')}).`,
  };
}

function detectCertTypeFromText(text: string, fileName: string, fy: string): TdsCertificateType {
  const combined = `${fileName}\n${text.slice(0, 2000)}`.toUpperCase();
  if (/FORM\s*NO\.?\s*130|\b130\b.*SALARY/.test(combined)) return 'Form 130';
  if (/FORM\s*NO\.?\s*131|\b131\b.*TDS/.test(combined)) return 'Form 131';
  if (/FORM\s*NO\.?\s*132|\b132\b.*SPECIAL|141/.test(combined)) return 'Form 132';
  if (/FORM\s*NO\.?\s*133|\b133\b.*TCS/.test(combined)) return 'Form 133';
  if (/FORM\s*NO\.?\s*16A|\b16A\b/.test(combined)) return 'Form 16A';
  if (/FORM\s*NO\.?\s*27D|\b27D\b/.test(combined)) return 'Form 27D';
  if (/FORM\s*NO\.?\s*16B|\b16B\b/.test(combined)) return 'Form 16B';
  if (/FORM\s*NO\.?\s*16C|\b16C\b/.test(combined)) return 'Form 16C';
  if (/FORM\s*NO\.?\s*16D|\b16D\b/.test(combined)) return 'Form 16D';
  if (/FORM\s*NO\.?\s*16E|\b16E\b/.test(combined)) return 'Form 16E';
  if (/FORM\s*NO\.?\s*16\b/.test(combined)) return 'Form 16';
  return isPeriodGovernedByAct2025(fy, 'fy') ? 'Form 131' : 'Form 16A';
}

function parseNum(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[₹,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function extractCertificateFromRawText(params: {
  text: string;
  fileName: string;
  defaultClientCode: string;
  defaultFy: string;
  sourceUploadType: TdsCertificateRecord['sourceUploadType'];
  vaultFileId?: string;
}): TdsCertificateRecord {
  const { text, fileName, defaultClientCode, defaultFy, sourceUploadType, vaultFileId } = params;

  const fyMatch = /(?:FY|FINANCIAL\s*YEAR|TAX\s*YEAR)\s*[:\-]?\s*(\d{4}-\d{2,4})/i.exec(text);
  const fy = fyMatch ? `${fyMatch[1].slice(0, 4)}-${fyMatch[1].slice(-2)}` : defaultFy;
  const certType = detectCertTypeFromText(text, fileName, fy);
  const meta = CERTIFICATE_FORM_META[certType];

  const certNoMatch = /(?:CERTIFICATE\s*(?:NO\.?|NUMBER)|CERT\.?\s*NO\.?)\s*[:\-]?\s*([A-Z0-9]{6,16})/i.exec(text);
  const tanMatch = /\b([A-Z]{4}\d{5}[A-Z])\b/.exec(text.toUpperCase());
  const panMatches = text.toUpperCase().match(/\b([A-Z]{5}\d{4}[A-Z])\b/g) || [];
  const deducteePan = panMatches.find((p) => okPan(p)) || '';
  const secMatch = /(?:SECTION|U\/S|SEC\.?)\s*[:\-]?\s*([0-9]{3}[A-Z\-]{0,4})/i.exec(text);
  const qMatch = /\b(Q[1-4])\b/i.exec(text);
  const paidMatch = /(?:AMOUNT\s*PAID(?:\/CREDITED)?|GROSS\s*(?:SALARY|PAYMENT|VALUE)|PAYMENT\s*AMOUNT)\s*[:\-]?\s*(?:RS\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const tdsMatch = /(?:TAX\s*DEDUCTED|TDS\s*(?:DEDUCTED|AMOUNT)|TCS\s*COLLECTED)\s*[:\-]?\s*(?:RS\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const depMatch = /(?:TAX\s*DEPOSITED|TDS\s*DEPOSITED|TCS\s*DEPOSITED)\s*[:\-]?\s*(?:RS\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  const cinMatch = /(?:CIN|CHALLAN\s*ID(?:ENTIFICATION)?\s*NO\.?)\s*[:\-]?\s*([A-Z0-9]{10,25})/i.exec(text);
  const nameMatch = /(?:NAME\s*(?:AND\s*ADDRESS\s*)?OF\s*(?:THE\s*)?(?:EMPLOYEE|DEDUCTEE|COLLECTEE))\s*[:\-]?\s*([^\n]{3,60})/i.exec(text);
  const deductorNameMatch = /(?:NAME\s*(?:AND\s*ADDRESS\s*)?OF\s*(?:THE\s*)?(?:EMPLOYER|DEDUCTOR|COLLECTOR))\s*[:\-]?\s*([^\n]{3,60})/i.exec(text);

  const amtPaid = parseNum(paidMatch?.[1]);
  const tdsAmt = parseNum(tdsMatch?.[1]);
  const depAmt = parseNum(depMatch?.[1]) || tdsAmt;

  return {
    id: `cert-${uid()}`,
    code: defaultClientCode || 'GENERAL',
    fy,
    taxYear: isPeriodGovernedByAct2025(fy, 'fy') ? fy : 'N/A',
    q: qMatch ? (qMatch[1].toUpperCase() as QuarterKey) : certType === 'Form 16' || certType === 'Form 130' ? 'Annual' : 'Q1',
    certType,
    governingAct: meta.governingAct,
    deductorTan: tanMatch && okTan(tanMatch[1]) ? tanMatch[1] : '',
    deductorName: deductorNameMatch?.[1]?.trim() || '',
    deducteePan: deducteePan || '',
    deducteeName: nameMatch?.[1]?.trim() || deducteePan || fileName.replace(/\.[^.]+$/, ''),
    sectionCode: secMatch?.[1]?.toUpperCase() || (meta.governingAct === 'ACT_2025' ? '393' : '194C'),
    amountPaid: amtPaid,
    tdsRate: amtPaid > 0 ? Math.round((tdsAmt / amtPaid) * 10000) / 100 : 0,
    tdsAmount: tdsAmt,
    taxDeposited: depAmt,
    certificateNo: certNoMatch?.[1]?.toUpperCase() || `TRACES-${uid().slice(0, 7).toUpperCase()}`,
    tracesCertNo: certNoMatch?.[1]?.toUpperCase(),
    linkedReturnForm: meta.defaultLinkedReturn,
    linkedChallanCin: cinMatch?.[1]?.toUpperCase(),
    issueDate: todayISO(),
    status: 'Generated',
    verificationStatus: deducteePan ? 'Verified' : 'Pending Verification',
    reconciliationStatus: 'Unreconciled',
    partAStatus: 'Available',
    partBStatus: certType === 'Form 16' || certType === 'Form 130' ? 'Available' : 'N/A',
    sourceUploadType,
    fileName,
    vaultFileId,
    remarks: `Imported from ${fileName}`,
  };
}

export async function parseCertificateUploadFile(params: {
  bytes: Uint8Array;
  fileName: string;
  defaultClientCode: string;
  defaultFy: string;
  volatilePassword?: string;
  vaultFileId?: string;
}): Promise<{
  ok: boolean;
  needsPassword?: boolean;
  wrongPassword?: boolean;
  records: TdsCertificateRecord[];
  error?: string;
}> {
  const { bytes, fileName, defaultClientCode, defaultFy, volatilePassword, vaultFileId } = params;
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.zip')) {
    const res = await extractZipArchiveSecurely(bytes, volatilePassword);
    if (!res.ok) {
      return {
        ok: false,
        needsPassword: res.needsPassword,
        wrongPassword: res.wrongPassword,
        records: [],
        error: res.error,
      };
    }
    const records: TdsCertificateRecord[] = [];
    for (const entry of res.entries) {
      if (entry.fileName.toLowerCase().endsWith('.pdf')) {
        const pdfRes = await extractPdfViaPdfjs(new Uint8Array(entry.bytes).buffer, volatilePassword);
        if (pdfRes.passwordRequired) {
          return {
            ok: false,
            needsPassword: true,
            wrongPassword: pdfRes.incorrectPassword,
            records: [],
            error: 'PDF inside ZIP requires password.',
          };
        }
        records.push(
          extractCertificateFromRawText({
            text: pdfRes.text || '',
            fileName: entry.fileName,
            defaultClientCode,
            defaultFy,
            sourceUploadType: 'ZIP Upload',
            vaultFileId,
          })
        );
      } else if (entry.isTextLike) {
        records.push(
          extractCertificateFromRawText({
            text: entry.textContent,
            fileName: entry.fileName,
            defaultClientCode,
            defaultFy,
            sourceUploadType: 'ZIP Upload',
            vaultFileId,
          })
        );
      }
    }
    return { ok: true, records };
  }

  if (lower.endsWith('.pdf')) {
    const pdfRes = await extractPdfViaPdfjs(new Uint8Array(bytes).buffer, volatilePassword);
    if (pdfRes.passwordRequired) {
      return {
        ok: false,
        needsPassword: true,
        wrongPassword: pdfRes.incorrectPassword,
        records: [],
        error: pdfRes.errorMessage || 'Certificate PDF is password-protected.',
      };
    }
    return {
      ok: true,
      records: [
        extractCertificateFromRawText({
          text: pdfRes.text || '',
          fileName,
          defaultClientCode,
          defaultFy,
          sourceUploadType: 'PDF Upload',
          vaultFileId,
        }),
      ],
    };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  return {
    ok: true,
    records: [
      extractCertificateFromRawText({
        text,
        fileName,
        defaultClientCode,
        defaultFy,
        sourceUploadType: 'Departmental File',
        vaultFileId,
      }),
    ],
  };
}

export function generateStatutoryCertificatePdf(
  c: TdsCertificateRecord,
  deductor?: Deductor,
  firmName = 'TAXMASTER PRO'
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const meta = CERTIFICATE_FORM_META[c.certType];
  const isAct2025 = c.governingAct === 'ACT_2025' || meta?.governingAct === 'ACT_2025';

  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 28, 210, 1.4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(`${c.certType} — ${meta?.category || 'Statutory TDS/TCS Certificate'}`, 14, 12);
  doc.setFontSize(8.5);
  doc.text(
    `${firmName} · ${isAct2025 ? `Income-tax Act, 2025 · Tax Year ${c.taxYear || c.fy}` : `Income-tax Act, 1961 · FY ${c.fy} (AY ${ayOf(c.fy)})`}`,
    14,
    20
  );

  const rows: Array<[string, string]> = [
    ['Certificate No', c.certificateNo],
    ['Form & Governing Act', `${c.certType} (${isAct2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'})`],
    ['Linked Return Statement', `Form ${c.linkedReturnForm || meta?.defaultLinkedReturn || '—'}${c.linkedForm141Ref ? ` · Ref ${c.linkedForm141Ref}` : ''}`],
    ['Deductor / Collector Name', c.deductorName || deductor?.name || c.code],
    ['Deductor TAN / PAN', `${c.deductorTan || deductor?.tan || '—'} / ${deductor?.pan || '—'}`],
    ['Deductee / Employee / Collectee', c.deducteeName || '—'],
    ['Deductee PAN', c.deducteePan || '—'],
    ['Period / Quarter', `${c.q} · ${c.fy}`],
    ['Applicable Section & Rate', `${c.sectionCode} @ ${c.tdsRate !== undefined ? `${c.tdsRate}%` : 'As per statement'}`],
    ['Amount Paid / Collected Base', `Rs. ${(c.amountPaid || 0).toLocaleString('en-IN')}`],
    ['Tax Deducted / Collected', `Rs. ${(c.tdsAmount || 0).toLocaleString('en-IN')}`],
    ['Tax Deposited & CIN', `Rs. ${(c.taxDeposited ?? c.tdsAmount ?? 0).toLocaleString('en-IN')}${c.linkedChallanCin ? ` (CIN: ${c.linkedChallanCin})` : ''}`],
    ['Verification & Recon Status', `${c.verificationStatus || c.status} · Recon: ${c.reconciliationStatus || 'Unreconciled'}`],
    ['Issue Date', fmtD(c.issueDate) || c.issueDate],
  ];

  if (c.partASalaryBreakup) {
    rows.push(
      ['Salary Gross / Exemptions', `Rs. ${(c.partASalaryBreakup.grossSalary || 0).toLocaleString('en-IN')} / Rs. ${(c.partASalaryBreakup.exemptions || 0).toLocaleString('en-IN')}`],
      ['Deductions / Taxable Salary', `Rs. ${(c.partASalaryBreakup.deductions || 0).toLocaleString('en-IN')} / Rs. ${(c.partASalaryBreakup.taxableSalary || 0).toLocaleString('en-IN')}`]
    );
  }

  let y = 38;
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  rows.forEach(([k, v], i) => {
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y - 5, 182, 8.5, 'F');
    }
    doc.text(k, 16, y);
    doc.text(String(v).slice(0, 66), 86, y);
    y += 8.5;
  });

  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Prepared in TAXMASTER PRO PRACTICE HUB. Departmental digitally signed PDFs retain TRACES QR / DSC signatures.', 14, 278);
  doc.save(`${c.certType.replace(/\s+/g, '_')}_${c.deducteePan || c.code}_${c.fy}.pdf`);
}

export function exportCertificatesExcelReport(
  certs: TdsCertificateRecord[],
  mode: 'certificate_wise' | 'deductee_wise',
  meta: { clientName: string; period: string; preparedBy: string }
): void {
  const wb = XLSX.utils.book_new();
  const list =
    mode === 'deductee_wise'
      ? [...certs].sort((a, b) => a.deducteePan.localeCompare(b.deducteePan))
      : certs;

  const rows = list.map((c, idx) => ({
    'Sr.': idx + 1,
    Client: meta.clientName,
    Period: c.fy,
    Quarter: c.q,
    'Governing Act': c.governingAct || CERTIFICATE_FORM_META[c.certType]?.governingAct || 'ACT_1961',
    'Certificate Form': c.certType,
    'Linked Return': c.linkedReturnForm || CERTIFICATE_FORM_META[c.certType]?.defaultLinkedReturn || '—',
    'Certificate No': c.certificateNo,
    'Deductor TAN': c.deductorTan || '—',
    'Deductee PAN': c.deducteePan,
    'Deductee Name': c.deducteeName,
    Section: c.sectionCode,
    'Amount Base (INR)': c.amountPaid,
    'Rate (%)': c.tdsRate ?? '',
    'Tax Deducted/Collected (INR)': c.tdsAmount,
    'Tax Deposited (INR)': c.taxDeposited ?? c.tdsAmount,
    'Challan CIN': c.linkedChallanCin || '—',
    'Issue Date': c.issueDate,
    'Verification Status': c.verificationStatus || c.status,
    'Recon Status': c.reconciliationStatus || 'Unreconciled',
    'Prepared By': meta.preparedBy,
    'Generated On': todayISO(),
  }));

  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: 'No certificates available.' }]);
  XLSX.utils.book_append_sheet(wb, ws, mode === 'deductee_wise' ? 'Deductee_Wise_Certs' : 'Certificate_Register');
  XLSX.writeFile(wb, `TDS_Certificates_${mode}_${todayISO()}.xlsx`);
}

export function exportCertificatesPdfReport(
  certs: TdsCertificateRecord[],
  mode: 'certificate_wise' | 'deductee_wise',
  meta: { clientName: string; period: string; preparedBy: string }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 69);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 22, 297, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text(`TAXMASTER PRO · TDS/TCS CERTIFICATES (${mode === 'deductee_wise' ? 'DEDUCTEE-WISE' : 'CERTIFICATE-WISE'})`, 10, 10);
  doc.setFontSize(8);
  doc.text(`Client: ${meta.clientName} | Period: ${meta.period} | Prepared By: ${meta.preparedBy} | Date: ${todayISO()}`, 10, 17);

  const list =
    mode === 'deductee_wise'
      ? [...certs].sort((a, b) => a.deducteePan.localeCompare(b.deducteePan))
      : certs;

  let y = 30;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(7.5);
  if (list.length === 0) {
    doc.text('No certificates matched current filters.', 12, y);
  } else {
    list.forEach((c, idx) => {
      if (y > 192) {
        doc.addPage();
        y = 18;
      }
      doc.text(
        `${idx + 1}. [${c.certType} -> ${c.linkedReturnForm || '—'}] ${c.certificateNo} | ${c.deducteePan} (${c.deducteeName.slice(0, 20)}) | ${c.fy} ${c.q} | Sec ${c.sectionCode} | Base Rs.${(c.amountPaid || 0).toLocaleString('en-IN')} | Tax Rs.${(c.tdsAmount || 0).toLocaleString('en-IN')} | ${c.verificationStatus || c.status} | Recon: ${c.reconciliationStatus || 'Unreconciled'}`,
        10,
        y
      );
      y += 5.5;
    });
  }
  doc.save(`TDS_Certificates_${mode}_${todayISO()}.pdf`);
}
